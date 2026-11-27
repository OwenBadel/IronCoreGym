import { Router } from 'express';
import { getDb, runInTransaction } from '../db/connection.js';
import { randomToken } from '../lib/crypto.js';
import {
  addDaysISO,
  addDurationISO,
  calculateChurnRisk,
  daysBetweenISO,
  nowLocalSQLite,
  safeJsonParse,
  todayISO,
} from '../lib/helpers.js';
import {
  requireAuth,
  requireGymContext,
  requirePermission,
  logAudit,
} from '../middleware/auth.js';
import { saveBase64Image } from '../middleware/uploads.js';

const router = Router();
router.use(requireAuth, requireGymContext);

function nextReceiptNumber(db: ReturnType<typeof getDb>, gymId: number): string {
  const count = (db.prepare('SELECT COUNT(*) as c FROM sales WHERE gym_id = ?').get(gymId) as { c: number }).c;
  return `REC-${gymId}-${String(count + 1001)}`;
}

router.get('/', (req, res) => {
  const db = getDb();
  const gymId = req.gymId!;
  const q = String(req.query.q || '').trim().toLowerCase();
  const filter = String(req.query.filter || 'ALL').toUpperCase();
  const today = todayISO();
  const last30 = addDaysISO(today, -30);

  const rows = db
    .prepare(
      `SELECT m.*,
        u.full_name as trainer_name,
        (SELECT ms.id FROM member_subscriptions ms WHERE ms.member_id = m.id ORDER BY ms.end_date DESC, ms.id DESC LIMIT 1) as sub_id,
        (SELECT ms.plan_name_snapshot FROM member_subscriptions ms WHERE ms.member_id = m.id ORDER BY ms.end_date DESC, ms.id DESC LIMIT 1) as plan_name,
        (SELECT ms.start_date FROM member_subscriptions ms WHERE ms.member_id = m.id ORDER BY ms.end_date DESC, ms.id DESC LIMIT 1) as start_date,
        (SELECT ms.end_date FROM member_subscriptions ms WHERE ms.member_id = m.id ORDER BY ms.end_date DESC, ms.id DESC LIMIT 1) as end_date,
        (SELECT ms.balance_due FROM member_subscriptions ms WHERE ms.member_id = m.id ORDER BY ms.end_date DESC, ms.id DESC LIMIT 1) as balance_due,
        (SELECT ms.status FROM member_subscriptions ms WHERE ms.member_id = m.id ORDER BY ms.end_date DESC, ms.id DESC LIMIT 1) as sub_status,
        (SELECT MAX(substr(a.checked_in_at,1,10)) FROM attendance_logs a WHERE a.member_id = m.id AND a.access_granted = 1) as last_checkin,
        (SELECT COUNT(*) FROM attendance_logs a WHERE a.member_id = m.id AND a.access_granted = 1 AND substr(a.checked_in_at,1,10) >= ?) as checkins_30d
       FROM members m
       LEFT JOIN users u ON u.id = m.assigned_trainer_id
       WHERE m.gym_id = ?
       ORDER BY m.created_at DESC`
    )
    .all(last30, gymId) as Record<string, unknown>[];

  const enriched = rows
    .map((m) => {
      const endDate = m.end_date ? String(m.end_date) : null;
      const balanceDue = Number(m.balance_due || 0);
      const daysLeft = endDate ? daysBetweenISO(today, endDate) : null;
      const lastCheckin = m.last_checkin ? String(m.last_checkin) : null;
      const daysSinceLast = lastCheckin ? daysBetweenISO(lastCheckin, today) : null;
      const checkins30d = Number(m.checkins_30d || 0);

      let membershipState: 'ACTIVE' | 'EXPIRING' | 'EXPIRED' | 'FROZEN' | 'NONE' = 'NONE';
      if (m.sub_status === 'FROZEN') membershipState = 'FROZEN';
      else if (!endDate) membershipState = 'NONE';
      else if (endDate < today || m.sub_status === 'EXPIRED') membershipState = 'EXPIRED';
      else if (daysLeft !== null && daysLeft <= 5) membershipState = 'EXPIRING';
      else membershipState = 'ACTIVE';

      const churn = calculateChurnRisk(daysSinceLast, checkins30d, daysLeft);

      return {
        id: m.id,
        memberCode: m.member_code,
        qrToken: m.qr_token,
        documentId: m.document_id,
        firstName: m.first_name,
        lastName: m.last_name,
        fullName: `${m.first_name} ${m.last_name}`.trim(),
        email: m.email,
        phone: m.phone,
        birthDate: m.birth_date,
        gender: m.gender,
        address: m.address,
        photoUrl: m.photo_url,
        goal: m.goal,
        trainerName: m.trainer_name || null,
        assignedTrainerId: m.assigned_trainer_id,
        status: m.status,
        planName: m.plan_name || null,
        startDate: m.start_date || null,
        endDate,
        daysLeft,
        balanceDue,
        membershipState,
        lastCheckin,
        checkins30d,
        churn,
        createdAt: m.created_at,
      };
    })
    .filter((m) => {
      if (q) {
        const hay = `${m.fullName} ${m.memberCode} ${m.documentId} ${m.phone} ${m.email}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (filter === 'ACTIVE') return m.membershipState === 'ACTIVE' || m.membershipState === 'EXPIRING';
      if (filter === 'EXPIRING') return m.membershipState === 'EXPIRING';
      if (filter === 'EXPIRED') return m.membershipState === 'EXPIRED' || m.membershipState === 'NONE';
      if (filter === 'DEBT') return m.balanceDue > 0;
      if (filter === 'CHURN') return m.churn.level === 'HIGH';
      return true;
    });

  res.json({ members: enriched });
});

router.get('/:id', (req, res) => {
  const db = getDb();
  const gymId = req.gymId!;
  const id = Number(req.params.id);
  const today = todayISO();

  const m = db
    .prepare(
      `SELECT m.*, u.full_name as trainer_name
       FROM members m LEFT JOIN users u ON u.id = m.assigned_trainer_id
       WHERE m.id = ? AND m.gym_id = ?`
    )
    .get(id, gymId) as Record<string, unknown> | undefined;

  if (!m) {
    res.status(404).json({ error: 'Socio no encontrado.' });
    return;
  }

  const subscriptions = db
    .prepare(
      `SELECT * FROM member_subscriptions WHERE member_id = ? AND gym_id = ? ORDER BY end_date DESC, id DESC`
    )
    .all(id, gymId) as Record<string, unknown>[];

  const attendance = db
    .prepare(
      `SELECT * FROM attendance_logs WHERE member_id = ? AND gym_id = ? ORDER BY checked_in_at DESC LIMIT 40`
    )
    .all(id, gymId) as Record<string, unknown>[];

  const sales = db
    .prepare(
      `SELECT * FROM sales WHERE member_id = ? AND gym_id = ? ORDER BY created_at DESC LIMIT 30`
    )
    .all(id, gymId) as Record<string, unknown>[];

  const routines = db
    .prepare(
      `SELECT mr.id as assignment_id, mr.start_date, mr.notes as assignment_notes, mr.is_active,
              r.id as routine_id, r.name, r.goal, r.level, r.days_per_week, r.blocks_json
       FROM member_routines mr
       JOIN routines r ON r.id = mr.routine_id
       WHERE mr.member_id = ? AND mr.gym_id = ?
       ORDER BY mr.is_active DESC, mr.created_at DESC`
    )
    .all(id, gymId) as Record<string, unknown>[];

  const assessments = db
    .prepare(
      `SELECT * FROM physical_assessments WHERE member_id = ? AND gym_id = ? ORDER BY assessed_at DESC`
    )
    .all(id, gymId);

  const checkins30d = attendance.filter(
    (a) => a.access_granted && String(a.checked_in_at).slice(0, 10) >= addDaysISO(today, -30)
  ).length;
  // Attendance effectiveness (assuming target 16 sessions/month = 100%)
  const attendanceEffectiveness = Math.min(100, Math.round((checkins30d / 16) * 100));
  const lastCheckin = attendance.find((a) => a.access_granted)?.checked_in_at
    ? String(attendance.find((a) => a.access_granted)!.checked_in_at).slice(0, 10)
    : null;
  const activeSub = subscriptions[0];
  const daysLeft = activeSub?.end_date ? daysBetweenISO(today, String(activeSub.end_date)) : null;
  const churn = calculateChurnRisk(
    lastCheckin ? daysBetweenISO(lastCheckin, today) : null,
    checkins30d,
    daysLeft
  );

  const membershipSpend = sales
    .filter((s) => s.status !== 'VOIDED' && (s.sale_type === 'MEMBERSHIP' || s.sale_type === 'ABONO'))
    .reduce((acc, s) => acc + Number(s.amount_paid || 0), 0);
  const productsSpend = sales
    .filter((s) => s.status !== 'VOIDED' && s.sale_type === 'POS')
    .reduce((acc, s) => acc + Number(s.amount_paid || 0), 0);
  const totalBalanceDue = subscriptions.reduce((acc, s) => acc + Number(s.balance_due || 0), 0);

  res.json({
    member: {
      id: m.id,
      memberCode: m.member_code,
      qrToken: m.qr_token,
      documentId: m.document_id,
      firstName: m.first_name,
      lastName: m.last_name,
      fullName: `${m.first_name} ${m.last_name}`.trim(),
      email: m.email,
      phone: m.phone,
      birthDate: m.birth_date,
      gender: m.gender,
      address: m.address,
      photoUrl: m.photo_url,
      emergencyContactName: m.emergency_contact_name,
      emergencyContactPhone: m.emergency_contact_phone,
      medicalNotes: m.medical_notes,
      goal: m.goal,
      assignedTrainerId: m.assigned_trainer_id,
      trainerName: m.trainer_name,
      status: m.status,
      notes: m.notes,
      createdAt: m.created_at,
    },
    metrics: {
      checkins30d,
      attendanceEffectiveness,
      membershipSpend,
      productsSpend,
      totalBalanceDue,
      churn,
    },
    subscriptions,
    attendance,
    sales: sales.map((s) => ({
      ...s,
      paymentMethods: safeJsonParse(s.payment_methods_json as string, []),
    })),
    routines: routines.map((r) => ({
      ...r,
      blocks: safeJsonParse(r.blocks_json as string, []),
    })),
    assessments,
  });
});

router.post('/', requirePermission({ module: 'members' }), (req, res) => {
  const b = req.body as Record<string, unknown>;
  const firstName = String(b.firstName || '').trim();
  const lastName = String(b.lastName || '').trim();
  if (!firstName) {
    res.status(400).json({ error: 'El nombre del socio es obligatorio.' });
    return;
  }

  const db = getDb();
  const gymId = req.gymId!;

  // License max_members guard
  const gym = db.prepare('SELECT max_members, slug FROM gyms WHERE id = ?').get(gymId) as { max_members: number; slug: string };
  const currentCount = (db.prepare('SELECT COUNT(*) as c FROM members WHERE gym_id = ?').get(gymId) as { c: number }).c;
  if (currentCount >= gym.max_members) {
    res.status(403).json({
      error: `Alcanzaste el límite de ${gym.max_members} socios de tu licencia. Actualiza tu plan en Configuración → Licencia.`,
    });
    return;
  }

  let memberCode = String(b.memberCode || '').trim();
  if (!memberCode) {
    memberCode = String(1001 + currentCount + Math.floor(Math.random() * 50));
  }
  while (db.prepare('SELECT id FROM members WHERE gym_id = ? AND member_code = ?').get(gymId, memberCode)) {
    memberCode = String(Number(memberCode) + 1 || `${memberCode}1`);
  }

  const photoUrl = b.photoUrl ? saveBase64Image(String(b.photoUrl), `member_${gymId}`) : '';
  const qrToken = `${gym.slug.slice(0, 3).toUpperCase()}-${memberCode}-${randomToken(4).toUpperCase()}`;

  const ins = db
    .prepare(
      `INSERT INTO members (
        gym_id, member_code, qr_token, document_id, first_name, last_name, email, phone,
        birth_date, gender, address, photo_url, emergency_contact_name, emergency_contact_phone,
        medical_notes, goal, assigned_trainer_id, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      gymId,
      memberCode,
      qrToken,
      String(b.documentId || ''),
      firstName,
      lastName,
      String(b.email || ''),
      String(b.phone || ''),
      b.birthDate ? String(b.birthDate) : null,
      String(b.gender || 'NO_ESPECIFICA'),
      String(b.address || ''),
      photoUrl,
      String(b.emergencyContactName || ''),
      String(b.emergencyContactPhone || ''),
      String(b.medicalNotes || ''),
      String(b.goal || 'Acondicionamiento general'),
      b.assignedTrainerId ? Number(b.assignedTrainerId) : null,
      String(b.notes || '')
    );

  const memberId = Number(ins.lastInsertRowid);
  logAudit(gymId, req.user, 'CREATE_MEMBER', 'member', memberId, { firstName, lastName, memberCode });
  const created = db.prepare('SELECT * FROM members WHERE id = ?').get(memberId);
  res.status(201).json({ member: created, id: memberId });
});

router.put('/:id', requirePermission({ module: 'members' }), (req, res) => {
  const id = Number(req.params.id);
  const b = req.body as Record<string, unknown>;
  const db = getDb();
  const current = db.prepare('SELECT * FROM members WHERE id = ? AND gym_id = ?').get(id, req.gymId!) as Record<string, unknown> | undefined;
  if (!current) {
    res.status(404).json({ error: 'Socio no encontrado.' });
    return;
  }

  let photoUrl = String(current.photo_url || '');
  if (typeof b.photoUrl === 'string') {
    photoUrl = b.photoUrl.startsWith('data:image/')
      ? saveBase64Image(b.photoUrl, `member_${req.gymId}`)
      : b.photoUrl;
  }

  db.prepare(
    `UPDATE members SET
       member_code = COALESCE(?, member_code),
       document_id = COALESCE(?, document_id),
       first_name = COALESCE(?, first_name),
       last_name = COALESCE(?, last_name),
       email = COALESCE(?, email),
       phone = COALESCE(?, phone),
       birth_date = ?,
       gender = COALESCE(?, gender),
       address = COALESCE(?, address),
       photo_url = ?,
       emergency_contact_name = COALESCE(?, emergency_contact_name),
       emergency_contact_phone = COALESCE(?, emergency_contact_phone),
       medical_notes = COALESCE(?, medical_notes),
       goal = COALESCE(?, goal),
       assigned_trainer_id = ?,
       status = COALESCE(?, status),
       notes = COALESCE(?, notes)
     WHERE id = ? AND gym_id = ?`
  ).run(
    b.memberCode ? String(b.memberCode) : null,
    b.documentId !== undefined ? String(b.documentId) : null,
    b.firstName ? String(b.firstName) : null,
    b.lastName !== undefined ? String(b.lastName) : null,
    b.email !== undefined ? String(b.email) : null,
    b.phone !== undefined ? String(b.phone) : null,
    b.birthDate !== undefined ? (b.birthDate ? String(b.birthDate) : null) : (current.birth_date as string | null),
    b.gender ? String(b.gender) : null,
    b.address !== undefined ? String(b.address) : null,
    photoUrl,
    b.emergencyContactName !== undefined ? String(b.emergencyContactName) : null,
    b.emergencyContactPhone !== undefined ? String(b.emergencyContactPhone) : null,
    b.medicalNotes !== undefined ? String(b.medicalNotes) : null,
    b.goal !== undefined ? String(b.goal) : null,
    b.assignedTrainerId !== undefined ? (b.assignedTrainerId ? Number(b.assignedTrainerId) : null) : (current.assigned_trainer_id as number | null),
    b.status ? String(b.status) : null,
    b.notes !== undefined ? String(b.notes) : null,
    id,
    req.gymId!
  );

  logAudit(req.gymId!, req.user, 'UPDATE_MEMBER', 'member', id);
  res.json({ ok: true });
});

/**
 * Assign or renew a membership plan (auto-chains end_date to avoid overlapping plans,
 * supports discounts, partial payments/abonos, and mixed payment methods!).
 */
router.post('/:id/subscriptions', requirePermission({ module: 'members' }), (req, res) => {
  const memberId = Number(req.params.id);
  const b = req.body as Record<string, unknown>;
  const planId = Number(b.planId);
  const db = getDb();
  const gymId = req.gymId!;

  const member = db.prepare('SELECT * FROM members WHERE id = ? AND gym_id = ?').get(memberId, gymId) as Record<string, unknown> | undefined;
  const plan = db.prepare('SELECT * FROM membership_plans WHERE id = ? AND gym_id = ?').get(planId, gymId) as Record<string, unknown> | undefined;
  if (!member || !plan) {
    res.status(404).json({ error: 'Socio o plan no encontrado.' });
    return;
  }

  const discountAmount = Math.max(0, Number(b.discountAmount || 0));
  if (discountAmount > 0 && !req.user!.permissions.can_apply_discounts && !req.user!.isSuperadmin) {
    res.status(403).json({ error: 'Tu rol no tiene permiso para aplicar descuentos.' });
    return;
  }

  // Prevent overlapping: default startDate to max(today, last active subscription end_date)
  const lastSub = db
    .prepare(`SELECT end_date FROM member_subscriptions WHERE member_id = ? AND status = 'ACTIVE' ORDER BY end_date DESC LIMIT 1`)
    .get(memberId) as { end_date: string } | undefined;
  const today = todayISO();
  const suggestedStart = lastSub && lastSub.end_date >= today ? lastSub.end_date : today;
  const startDate = b.startDate ? String(b.startDate) : suggestedStart;
  const endDate = b.endDate
    ? String(b.endDate)
    : addDurationISO(startDate, String(plan.duration_type), Number(plan.duration_value));

  const subtotal = Number(plan.price) + (b.includeEnrollment ? Number(plan.enrollment_fee || 0) : 0);
  const totalPrice = Math.max(0, subtotal - discountAmount);

  const paymentMethods = Array.isArray(b.paymentMethods) && b.paymentMethods.length > 0
    ? (b.paymentMethods as Array<{ method: string; amount: number }>)
    : [{ method: String(b.paymentMethod || 'Efectivo'), amount: b.amountPaid !== undefined ? Number(b.amountPaid) : totalPrice }];

  const amountPaid = paymentMethods.reduce((acc, pm) => acc + Math.max(0, Number(pm.amount || 0)), 0);
  const balanceDue = Math.max(0, totalPrice - amountPaid);
  const customerName = `${member.first_name} ${member.last_name}`.trim();

  const openShift = db
    .prepare(`SELECT id FROM cash_shifts WHERE gym_id = ? AND status = 'OPEN' ORDER BY id DESC LIMIT 1`)
    .get(gymId) as { id: number } | undefined;

  const result = runInTransaction(db, () => {
    const subRes = db
      .prepare(
        `INSERT INTO member_subscriptions (
          gym_id, member_id, plan_id, plan_name_snapshot, start_date, end_date,
          sessions_total, sessions_used, total_price, discount_amount, amount_paid, balance_due, status, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, 'ACTIVE', ?)`
      )
      .run(
        gymId,
        memberId,
        planId,
        String(plan.name),
        startDate,
        endDate,
        plan.sessions_limit ? Number(plan.sessions_limit) : null,
        totalPrice,
        discountAmount,
        amountPaid,
        balanceDue,
        req.user!.id
      );
    const subId = Number(subRes.lastInsertRowid);

    const receiptNumber = nextReceiptNumber(db, gymId);
    const saleRes = db
      .prepare(
        `INSERT INTO sales (
          gym_id, receipt_number, member_id, customer_name, sale_type, subtotal, discount_type, discount_value,
          discount_amount, total, amount_paid, balance_due, payment_methods_json, status, notes, cash_shift_id, created_by, created_at
        ) VALUES (?, ?, ?, ?, 'MEMBERSHIP', ?, 'AMOUNT', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        gymId,
        receiptNumber,
        memberId,
        customerName,
        subtotal,
        discountAmount,
        discountAmount,
        totalPrice,
        amountPaid,
        balanceDue,
        JSON.stringify(paymentMethods),
        balanceDue > 0 ? 'PARTIAL' : 'PAID',
        String(b.notes || `Plan ${plan.name} (${startDate} a ${endDate})`),
        openShift?.id ?? null,
        req.user!.id,
        nowLocalSQLite()
      );
    const saleId = Number(saleRes.lastInsertRowid);

    db.prepare(
      `INSERT INTO sale_items (sale_id, item_type, item_ref_id, description, quantity, unit_price, total_price)
       VALUES (?, 'PLAN', ?, ?, 1, ?, ?)`
    ).run(saleId, planId, `${plan.name} (${startDate} → ${endDate})`, subtotal, totalPrice);

    for (const pm of paymentMethods) {
      if (Number(pm.amount) > 0) {
        db.prepare(
          `INSERT INTO cash_movements (gym_id, cash_shift_id, concept_name, type, payment_method, amount, reference_type, reference_id, notes, created_by, created_at)
           VALUES (?, ?, 'Pago de Membresía', 'INCOME', ?, ?, 'SALE', ?, ?, ?, ?)`
        ).run(
          gymId,
          openShift?.id ?? null,
          pm.method,
          Number(pm.amount),
          saleId,
          `${customerName} — ${plan.name}`,
          req.user!.id,
          nowLocalSQLite()
        );
      }
    }

    return { subId, saleId, receiptNumber };
  });

  const sale = db.prepare('SELECT * FROM sales WHERE id = ?').get(result.saleId);
  const items = db.prepare('SELECT * FROM sale_items WHERE sale_id = ?').all(result.saleId);
  logAudit(gymId, req.user, 'ASSIGN_SUBSCRIPTION', 'member_subscription', result.subId, {
    memberId,
    planName: plan.name,
    amountPaid,
    balanceDue,
  });

  res.status(201).json({
    subscriptionId: result.subId,
    receipt: { ...(sale as Record<string, unknown>), items, paymentMethods },
  });
});

/** Pay remaining debt (Abono a saldo pendiente) */
router.post('/:id/abono', requirePermission({ module: 'members' }), (req, res) => {
  const memberId = Number(req.params.id);
  const { subscriptionId, amount, paymentMethod, notes } = req.body as {
    subscriptionId?: number;
    amount?: number;
    paymentMethod?: string;
    notes?: string;
  };
  const payAmount = Number(amount || 0);
  if (payAmount <= 0) {
    res.status(400).json({ error: 'Ingresa un monto de abono válido mayor a cero.' });
    return;
  }

  const db = getDb();
  const gymId = req.gymId!;
  const member = db.prepare('SELECT * FROM members WHERE id = ? AND gym_id = ?').get(memberId, gymId) as Record<string, unknown> | undefined;
  const sub = subscriptionId
    ? (db.prepare('SELECT * FROM member_subscriptions WHERE id = ? AND member_id = ? AND gym_id = ?').get(subscriptionId, memberId, gymId) as Record<string, unknown> | undefined)
    : (db.prepare('SELECT * FROM member_subscriptions WHERE member_id = ? AND gym_id = ? AND balance_due > 0 ORDER BY id DESC LIMIT 1').get(memberId, gymId) as Record<string, unknown> | undefined);

  if (!member || !sub) {
    res.status(404).json({ error: 'No se encontró una membresía con saldo pendiente.' });
    return;
  }

  const applied = Math.min(payAmount, Number(sub.balance_due));
  const newPaid = Number(sub.amount_paid) + applied;
  const newBalance = Math.max(0, Number(sub.balance_due) - applied);
  const method = paymentMethod || 'Efectivo';
  const customerName = `${member.first_name} ${member.last_name}`.trim();
  const openShift = db
    .prepare(`SELECT id FROM cash_shifts WHERE gym_id = ? AND status = 'OPEN' ORDER BY id DESC LIMIT 1`)
    .get(gymId) as { id: number } | undefined;

  const saleId = runInTransaction(db, () => {
    db.prepare('UPDATE member_subscriptions SET amount_paid = ?, balance_due = ? WHERE id = ?').run(
      newPaid,
      newBalance,
      sub.id as number
    );

    const receiptNumber = nextReceiptNumber(db, gymId);
    const sRes = db
      .prepare(
        `INSERT INTO sales (
          gym_id, receipt_number, member_id, customer_name, sale_type, subtotal, total, amount_paid, balance_due,
          payment_methods_json, status, notes, cash_shift_id, created_by, created_at
        ) VALUES (?, ?, ?, ?, 'ABONO', ?, ?, ?, ?, ?, 'PAID', ?, ?, ?, ?)`
      )
      .run(
        gymId,
        receiptNumber,
        memberId,
        customerName,
        applied,
        applied,
        applied,
        newBalance,
        JSON.stringify([{ method, amount: applied }]),
        notes || `Abono a ${sub.plan_name_snapshot}`,
        openShift?.id ?? null,
        req.user!.id,
        nowLocalSQLite()
      );
    const sid = Number(sRes.lastInsertRowid);
    db.prepare(
      `INSERT INTO sale_items (sale_id, item_type, item_ref_id, description, quantity, unit_price, total_price)
       VALUES (?, 'ABONO', ?, ?, 1, ?, ?)`
    ).run(sid, sub.id as number, `Abono saldo — ${sub.plan_name_snapshot}`, applied, applied);

    db.prepare(
      `INSERT INTO cash_movements (gym_id, cash_shift_id, concept_name, type, payment_method, amount, reference_type, reference_id, notes, created_by, created_at)
       VALUES (?, ?, 'Abono a Saldo Pendiente', 'INCOME', ?, ?, 'SALE', ?, ?, ?, ?)`
    ).run(gymId, openShift?.id ?? null, method, applied, sid, `${customerName} — abono`, req.user!.id, nowLocalSQLite());
    return sid;
  });

  const sale = db.prepare('SELECT * FROM sales WHERE id = ?').get(saleId);
  const items = db.prepare('SELECT * FROM sale_items WHERE sale_id = ?').all(saleId);
  logAudit(gymId, req.user, 'PAYMENT_ABONO', 'member_subscription', String(sub.id), { applied, newBalance });
  res.json({
    ok: true,
    applied,
    newBalance,
    receipt: { ...(sale as Record<string, unknown>), items, paymentMethods: [{ method, amount: applied }] },
  });
});

/** Freeze / Unfreeze membership (e.g., travel/medical pause) */
router.post('/subscriptions/:subId/freeze', requirePermission({ module: 'members' }), (req, res) => {
  const subId = Number(req.params.subId);
  const { days } = req.body as { days?: number };
  const db = getDb();
  const sub = db
    .prepare('SELECT * FROM member_subscriptions WHERE id = ? AND gym_id = ?')
    .get(subId, req.gymId!) as Record<string, unknown> | undefined;
  if (!sub) {
    res.status(404).json({ error: 'Membresía no encontrada.' });
    return;
  }

  if (sub.status === 'FROZEN') {
    db.prepare(`UPDATE member_subscriptions SET status = 'ACTIVE', freeze_until = NULL WHERE id = ?`).run(subId);
    res.json({ ok: true, status: 'ACTIVE' });
    return;
  }

  const freezeDays = Math.max(1, Math.min(90, Number(days || 7)));
  const newEnd = addDaysISO(String(sub.end_date), freezeDays);
  const freezeUntil = addDaysISO(todayISO(), freezeDays);
  db.prepare(`UPDATE member_subscriptions SET status = 'FROZEN', end_date = ?, freeze_until = ? WHERE id = ?`).run(
    newEnd,
    freezeUntil,
    subId
  );
  logAudit(req.gymId!, req.user, 'FREEZE_SUBSCRIPTION', 'member_subscription', subId, { freezeDays, newEnd });
  res.json({ ok: true, status: 'FROZEN', newEnd, freezeUntil });
});

router.delete('/:id', requirePermission('can_delete'), (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  db.prepare('DELETE FROM members WHERE id = ? AND gym_id = ?').run(id, req.gymId!);
  logAudit(req.gymId!, req.user, 'DELETE_MEMBER', 'member', id);
  res.json({ ok: true });
});

export default router;
