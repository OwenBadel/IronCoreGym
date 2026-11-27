import { Router } from 'express';
import { getDb, runInTransaction } from '../db/connection.js';
import {
  checkScheduleRestriction,
  daysBetweenISO,
  nowLocalSQLite,
  safeJsonParse,
  todayISO,
  type ScheduleWindow,
} from '../lib/helpers.js';
import { requireAuth, requireGymContext, logAudit } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth, requireGymContext);

router.get('/today', (req, res) => {
  const db = getDb();
  const today = todayISO();
  const logs = db
    .prepare(
      `SELECT a.*, m.member_code, m.photo_url, m.phone
       FROM attendance_logs a
       LEFT JOIN members m ON m.id = a.member_id
       WHERE a.gym_id = ? AND substr(a.checked_in_at, 1, 10) = ?
       ORDER BY a.checked_in_at DESC
       LIMIT 80`
    )
    .all(req.gymId!, today) as Record<string, unknown>[];

  const grantedCount = logs.filter((l) => Boolean(l.access_granted)).length;
  const deniedCount = logs.length - grantedCount;
  const dayPassCount = logs.filter((l) => l.check_in_method === 'DAY_PASS').length;
  const gym = db.prepare('SELECT day_pass_price FROM gyms WHERE id = ?').get(req.gymId!) as { day_pass_price: number };

  res.json({
    today,
    stats: {
      total: logs.length,
      grantedCount,
      deniedCount,
      dayPassCount,
    },
    dayPassPrice: gym?.day_pass_price ?? 15000,
    logs,
  });
});

/**
 * Real-time Kiosk / Reception Access Validation:
 * Looks up member by memberCode, qrToken, documentId, or numeric memberId.
 * Checks active plan, expiration, frozen status, sessions remaining,
 * weekday/hour schedule restrictions, and debt warnings.
 */
router.post('/verify', (req, res) => {
  const { identifier, method = 'CODE' } = req.body as {
    identifier?: string;
    method?: string;
  };
  const query = String(identifier || '').trim();
  if (!query) {
    res.status(400).json({ error: 'Ingresa código de socio, documento o escanea el QR.' });
    return;
  }

  const db = getDb();
  const gymId = req.gymId!;
  const today = todayISO();

  const member = db
    .prepare(
      `SELECT * FROM members
       WHERE gym_id = ?
         AND (lower(member_code) = lower(?)
           OR lower(qr_token) = lower(?)
           OR lower(document_id) = lower(?)
           OR CAST(id AS TEXT) = ?)
       LIMIT 1`
    )
    .get(gymId, query, query, query, query) as Record<string, unknown> | undefined;

  if (!member) {
    res.status(404).json({
      granted: false,
      status: 'NOT_FOUND',
      reason: `No se encontró ningún socio con el identificador "${query}".`,
    });
    return;
  }

  const fullName = `${member.first_name} ${member.last_name}`.trim();
  const memberId = Number(member.id);

  // Latest subscription
  const sub = db
    .prepare(
      `SELECT ms.*, p.schedule_restrictions_json
       FROM member_subscriptions ms
       LEFT JOIN membership_plans p ON p.id = ms.plan_id
       WHERE ms.member_id = ? AND ms.gym_id = ?
       ORDER BY CASE WHEN ms.status = 'ACTIVE' THEN 0 ELSE 1 END, ms.end_date DESC, ms.id DESC
       LIMIT 1`
    )
    .get(memberId, gymId) as Record<string, unknown> | undefined;

  let granted = true;
  let denialReason = '';
  let statusCode: 'GRANTED' | 'GRANTED_WARNING' | 'DENIED' = 'GRANTED';
  let warningMessage = '';
  let hadDebtWarning = 0;

  if (member.status === 'SUSPENDED') {
    granted = false;
    statusCode = 'DENIED';
    denialReason = 'Socio suspendido administrativamente.';
  } else if (!sub) {
    granted = false;
    statusCode = 'DENIED';
    denialReason = 'El socio no tiene ninguna membresía activa asignada.';
  } else if (sub.status === 'FROZEN') {
    granted = false;
    statusCode = 'DENIED';
    denialReason = `Membresía congelada hasta ${sub.freeze_until || 'nuevo aviso'}.`;
  } else if (String(sub.end_date) < today || sub.status === 'EXPIRED' || sub.status === 'CANCELLED') {
    granted = false;
    statusCode = 'DENIED';
    denialReason = `Membresía vencida el ${sub.end_date}. Renueva en recepción.`;
  } else if (
    sub.sessions_total !== null &&
    sub.sessions_total !== undefined &&
    Number(sub.sessions_used || 0) >= Number(sub.sessions_total)
  ) {
    granted = false;
    statusCode = 'DENIED';
    denialReason = `Se agotaron las ${sub.sessions_total} sesiones de tu paquete.`;
  } else {
    // Check plan weekday/hour schedule restrictions!
    const restrictions = safeJsonParse<ScheduleWindow[]>(sub.schedule_restrictions_json as string, []);
    const schedCheck = checkScheduleRestriction(restrictions, new Date());
    if (!schedCheck.allowed) {
      granted = false;
      statusCode = 'DENIED';
      denialReason = schedCheck.reason || 'Fuera de horario permitido por tu plan.';
    }
  }

  const daysLeft = sub?.end_date ? daysBetweenISO(today, String(sub.end_date)) : null;
  const balanceDue = Number(sub?.balance_due || 0);

  if (granted) {
    if (balanceDue > 0) {
      statusCode = 'GRANTED_WARNING';
      hadDebtWarning = 1;
      warningMessage = `Adeudo pendiente de $${balanceDue.toLocaleString('es-CO')}`;
    } else if (daysLeft !== null && daysLeft <= 3) {
      statusCode = 'GRANTED_WARNING';
      warningMessage =
        daysLeft === 0 ? 'Tu plan vence HOY' : `Tu plan vence en ${daysLeft} día(s)`;
    }
  }

  const checkedInAt = nowLocalSQLite();
  runInTransaction(db, () => {
    db.prepare(
      `INSERT INTO attendance_logs (gym_id, member_id, subscription_id, visitor_name, check_in_method, access_granted, denial_reason, had_debt_warning, checked_in_at, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      gymId,
      memberId,
      sub ? Number(sub.id) : null,
      fullName,
      method,
      granted ? 1 : 0,
      denialReason,
      hadDebtWarning,
      checkedInAt,
      req.user!.id
    );

    if (granted && sub && sub.sessions_total !== null && sub.sessions_total !== undefined) {
      db.prepare('UPDATE member_subscriptions SET sessions_used = sessions_used + 1 WHERE id = ?').run(
        Number(sub.id)
      );
    }
  });

  // Active routine preview for the kiosk screen (inspired by Gym Hdeleon!)
  const activeRoutine = db
    .prepare(
      `SELECT r.name, r.goal, r.blocks_json
       FROM member_routines mr
       JOIN routines r ON r.id = mr.routine_id
       WHERE mr.member_id = ? AND mr.is_active = 1
       ORDER BY mr.id DESC LIMIT 1`
    )
    .get(memberId) as Record<string, unknown> | undefined;

  const isBirthday =
    Boolean(member.birth_date) && String(member.birth_date).slice(5, 10) === today.slice(5, 10);

  res.json({
    granted,
    status: statusCode,
    reason: denialReason,
    warning: warningMessage,
    isBirthday,
    checkedInAt,
    member: {
      id: memberId,
      memberCode: member.member_code,
      fullName,
      photoUrl: member.photo_url,
      phone: member.phone,
      goal: member.goal,
    },
    subscription: sub
      ? {
          id: sub.id,
          planName: sub.plan_name_snapshot,
          startDate: sub.start_date,
          endDate: sub.end_date,
          daysLeft,
          balanceDue,
          sessionsTotal: sub.sessions_total,
          sessionsUsed: granted && sub.sessions_total ? Number(sub.sessions_used || 0) + 1 : sub.sessions_used,
          status: sub.status,
        }
      : null,
    activeRoutine: activeRoutine
      ? {
          name: activeRoutine.name,
          goal: activeRoutine.goal,
          blocks: safeJsonParse(activeRoutine.blocks_json as string, []),
        }
      : null,
  });
});

/** Anonymous Day-Pass / Drop-in visit in 1 click (like Gym Hdeleon code 1000!) */
router.post('/day-pass', (req, res) => {
  const { visitorName, paymentMethod, priceOverride } = req.body as {
    visitorName?: string;
    paymentMethod?: string;
    priceOverride?: number;
  };
  const db = getDb();
  const gymId = req.gymId!;
  const gym = db.prepare('SELECT day_pass_price FROM gyms WHERE id = ?').get(gymId) as { day_pass_price: number };
  const amount = priceOverride !== undefined ? Number(priceOverride) : Number(gym.day_pass_price || 15000);
  const name = String(visitorName || 'Visitante Pase Diario').trim();
  const method = String(paymentMethod || 'Efectivo');
  const now = nowLocalSQLite();

  const openShift = db
    .prepare(`SELECT id FROM cash_shifts WHERE gym_id = ? AND status = 'OPEN' ORDER BY id DESC LIMIT 1`)
    .get(gymId) as { id: number } | undefined;

  const saleId = runInTransaction(db, () => {
    const count = (db.prepare('SELECT COUNT(*) as c FROM sales WHERE gym_id = ?').get(gymId) as { c: number }).c;
    const receiptNumber = `VIS-${gymId}-${String(count + 1001)}`;

    const sRes = db
      .prepare(
        `INSERT INTO sales (gym_id, receipt_number, customer_name, sale_type, subtotal, total, amount_paid, balance_due, payment_methods_json, status, notes, cash_shift_id, created_by, created_at)
         VALUES (?, ?, ?, 'DAY_PASS', ?, ?, ?, 0, ?, 'PAID', 'Pase Diario / Visita', ?, ?, ?)`
      )
      .run(
        gymId,
        receiptNumber,
        name,
        amount,
        amount,
        amount,
        JSON.stringify([{ method, amount }]),
        openShift?.id ?? null,
        req.user!.id,
        now
      );
    const sid = Number(sRes.lastInsertRowid);

    db.prepare(
      `INSERT INTO sale_items (sale_id, item_type, description, quantity, unit_price, total_price)
       VALUES (?, 'DAY_PASS', 'Pase Diario / Visita Libre', 1, ?, ?)`
    ).run(sid, amount, amount);

    db.prepare(
      `INSERT INTO cash_movements (gym_id, cash_shift_id, concept_name, type, payment_method, amount, reference_type, reference_id, notes, created_by, created_at)
       VALUES (?, ?, 'Visita Diaria / Pase Libre', 'INCOME', ?, ?, 'SALE', ?, ?, ?, ?)`
    ).run(gymId, openShift?.id ?? null, method, amount, sid, name, req.user!.id, now);

    db.prepare(
      `INSERT INTO attendance_logs (gym_id, visitor_name, check_in_method, access_granted, checked_in_at, created_by)
       VALUES (?, ?, 'DAY_PASS', 1, ?, ?)`
    ).run(gymId, name, now, req.user!.id);

    return sid;
  });

  const sale = db.prepare('SELECT * FROM sales WHERE id = ?').get(saleId);
  const items = db.prepare('SELECT * FROM sale_items WHERE sale_id = ?').all(saleId);
  logAudit(gymId, req.user, 'DAY_PASS_SALE', 'sale', saleId, { name, amount });
  res.status(201).json({
    ok: true,
    receipt: { ...(sale as Record<string, unknown>), items, paymentMethods: [{ method, amount }] },
  });
});

export default router;
