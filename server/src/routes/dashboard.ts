import { Router } from 'express';
import { getDb } from '../db/connection.js';
import {
  addDaysISO,
  calculateChurnRisk,
  daysBetweenISO,
  todayISO,
} from '../lib/helpers.js';
import { requireAuth, requireGymContext } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth, requireGymContext);

router.get('/summary', (req, res) => {
  const db = getDb();
  const gymId = req.gymId!;
  const today = todayISO();
  const yesterday = addDaysISO(today, -1);
  const in5Days = addDaysISO(today, 5);
  const last30 = addDaysISO(today, -30);
  const currentMonth = today.slice(0, 7);
  const prevMonthDate = addDaysISO(`${currentMonth}-01`, -2);
  const prevMonth = prevMonthDate.slice(0, 7);

  // Members with latest subscription and recent check-ins
  const membersRaw = db
    .prepare(
      `SELECT m.id, m.member_code, m.first_name, m.last_name, m.phone, m.birth_date, m.photo_url, m.created_at,
        (SELECT ms.id FROM member_subscriptions ms WHERE ms.member_id = m.id ORDER BY ms.end_date DESC, ms.id DESC LIMIT 1) as sub_id,
        (SELECT ms.plan_name_snapshot FROM member_subscriptions ms WHERE ms.member_id = m.id ORDER BY ms.end_date DESC, ms.id DESC LIMIT 1) as plan_name,
        (SELECT ms.end_date FROM member_subscriptions ms WHERE ms.member_id = m.id ORDER BY ms.end_date DESC, ms.id DESC LIMIT 1) as end_date,
        (SELECT ms.balance_due FROM member_subscriptions ms WHERE ms.member_id = m.id ORDER BY ms.end_date DESC, ms.id DESC LIMIT 1) as balance_due,
        (SELECT ms.status FROM member_subscriptions ms WHERE ms.member_id = m.id ORDER BY ms.end_date DESC, ms.id DESC LIMIT 1) as sub_status,
        (SELECT MAX(substr(a.checked_in_at, 1, 10)) FROM attendance_logs a WHERE a.member_id = m.id AND a.access_granted = 1) as last_checkin,
        (SELECT COUNT(*) FROM attendance_logs a WHERE a.member_id = m.id AND a.access_granted = 1 AND substr(a.checked_in_at, 1, 10) >= ?) as checkins_30d
       FROM members m
       WHERE m.gym_id = ?`
    )
    .all(last30, gymId) as Record<string, unknown>[];

  let activeMembers = 0;
  let expiringCount = 0;
  let expiredCount = 0;
  let totalDebt = 0;
  const attentionMembers: Array<Record<string, unknown>> = [];
  const upcomingBirthdays: Array<Record<string, unknown>> = [];

  const todayDateObj = new Date(`${today}T00:00:00`);

  for (const m of membersRaw) {
    const endDate = m.end_date ? String(m.end_date) : null;
    const balanceDue = Number(m.balance_due || 0);
    const lastCheckin = m.last_checkin ? String(m.last_checkin) : null;
    const checkins30d = Number(m.checkins_30d || 0);
    const fullName = `${m.first_name} ${m.last_name}`.trim();

    totalDebt += balanceDue;
    const isExpired = !endDate || endDate < today || m.sub_status === 'EXPIRED';
    const daysLeft = endDate ? daysBetweenISO(today, endDate) : null;
    const daysSinceLast = lastCheckin ? daysBetweenISO(lastCheckin, today) : null;

    if (!isExpired && m.sub_status !== 'CANCELLED') {
      activeMembers++;
      if (daysLeft !== null && daysLeft >= 0 && daysLeft <= 5) {
        expiringCount++;
      }
    } else {
      expiredCount++;
    }

    const churn = calculateChurnRisk(daysSinceLast, checkins30d, daysLeft);

    if (balanceDue > 0) {
      attentionMembers.push({
        id: m.id,
        memberCode: m.member_code,
        fullName,
        phone: m.phone,
        photoUrl: m.photo_url,
        planName: m.plan_name || 'Sin plan',
        reason: 'CON DEUDA',
        severity: 'danger',
        detail: `Debe $${balanceDue.toLocaleString('es-CO')}`,
        balanceDue,
        endDate,
        lastCheckin,
      });
    } else if (isExpired) {
      attentionMembers.push({
        id: m.id,
        memberCode: m.member_code,
        fullName,
        phone: m.phone,
        photoUrl: m.photo_url,
        planName: m.plan_name || 'Sin plan',
        reason: 'VENCIDA',
        severity: 'danger',
        detail: endDate ? `Venció ${endDate}` : 'Sin membresía',
        balanceDue: 0,
        endDate,
        lastCheckin,
      });
    } else if (daysLeft !== null && daysLeft <= 5) {
      attentionMembers.push({
        id: m.id,
        memberCode: m.member_code,
        fullName,
        phone: m.phone,
        photoUrl: m.photo_url,
        planName: m.plan_name,
        reason: 'POR VENCER',
        severity: 'warning',
        detail: daysLeft === 0 ? 'Vence hoy' : `Vence en ${daysLeft} días`,
        balanceDue: 0,
        endDate,
        lastCheckin,
      });
    } else if (churn.level === 'HIGH') {
      attentionMembers.push({
        id: m.id,
        memberCode: m.member_code,
        fullName,
        phone: m.phone,
        photoUrl: m.photo_url,
        planName: m.plan_name,
        reason: 'INACTIVO',
        severity: 'info',
        detail: daysSinceLast ? `Sin venir hace ${daysSinceLast}d` : 'Sin asistencias',
        balanceDue: 0,
        endDate,
        lastCheckin,
      });
    }

    // Upcoming birthdays (next 15 days)
    if (m.birth_date && String(m.birth_date).length >= 10) {
      const md = String(m.birth_date).slice(5, 10);
      let nextBday = new Date(`${todayDateObj.getFullYear()}-${md}T00:00:00`);
      if (nextBday.getTime() < todayDateObj.getTime()) {
        nextBday = new Date(`${todayDateObj.getFullYear() + 1}-${md}T00:00:00`);
      }
      const diffDays = Math.round((nextBday.getTime() - todayDateObj.getTime()) / 86_400_000);
      if (diffDays >= 0 && diffDays <= 15) {
        upcomingBirthdays.push({
          id: m.id,
          fullName,
          phone: m.phone,
          birthDate: m.birth_date,
          dayMonth: `${md.slice(3, 5)}/${md.slice(0, 2)}`,
          daysUntil: diffDays,
          isToday: diffDays === 0,
        });
      }
    }
  }
  upcomingBirthdays.sort((a, b) => Number(a.daysUntil) - Number(b.daysUntil));

  // Attendance today vs yesterday
  const checkinsToday = (
    db
      .prepare(`SELECT COUNT(*) as c FROM attendance_logs WHERE gym_id = ? AND access_granted = 1 AND substr(checked_in_at,1,10) = ?`)
      .get(gymId, today) as { c: number }
  ).c;
  const checkinsYesterday = (
    db
      .prepare(`SELECT COUNT(*) as c FROM attendance_logs WHERE gym_id = ? AND access_granted = 1 AND substr(checked_in_at,1,10) = ?`)
      .get(gymId, yesterday) as { c: number }
  ).c;

  // Financials
  const revTodayRow = db
    .prepare(`SELECT COALESCE(SUM(amount), 0) as total, COUNT(*) as cnt FROM cash_movements WHERE gym_id = ? AND type = 'INCOME' AND substr(created_at,1,10) = ?`)
    .get(gymId, today) as { total: number; cnt: number };

  const revMonthRow = db
    .prepare(`SELECT COALESCE(SUM(amount), 0) as total FROM cash_movements WHERE gym_id = ? AND type = 'INCOME' AND substr(created_at,1,7) = ?`)
    .get(gymId, currentMonth) as { total: number };
  const expMonthRow = db
    .prepare(`SELECT COALESCE(SUM(amount), 0) as total FROM cash_movements WHERE gym_id = ? AND type = 'EXPENSE' AND substr(created_at,1,7) = ?`)
    .get(gymId, currentMonth) as { total: number };
  const revPrevMonthRow = db
    .prepare(`SELECT COALESCE(SUM(amount), 0) as total FROM cash_movements WHERE gym_id = ? AND type = 'INCOME' AND substr(created_at,1,7) = ?`)
    .get(gymId, prevMonth) as { total: number };

  const revenueThisMonth = Number(revMonthRow.total || 0);
  const expenseThisMonth = Number(expMonthRow.total || 0);
  const revenueLastMonth = Number(revPrevMonthRow.total || 0);
  const revenueGrowthPct =
    revenueLastMonth > 0
      ? Number((((revenueThisMonth - revenueLastMonth) / revenueLastMonth) * 100).toFixed(1))
      : 0;
  const netMarginPct =
    revenueThisMonth > 0
      ? Number((((revenueThisMonth - expenseThisMonth) / revenueThisMonth) * 100).toFixed(1))
      : 100;

  // Revenue by source (this month)
  const sourceRows = db
    .prepare(
      `SELECT concept_name, COALESCE(SUM(amount), 0) as total
       FROM cash_movements
       WHERE gym_id = ? AND type = 'INCOME' AND substr(created_at,1,7) = ?
       GROUP BY concept_name`
    )
    .all(gymId, currentMonth) as Array<{ concept_name: string; total: number }>;

  let cuotasTotal = 0;
  let productosTotal = 0;
  let otrosTotal = 0;
  for (const r of sourceRows) {
    const n = r.concept_name.toLowerCase();
    if (n.includes('membresía') || n.includes('abono')) cuotasTotal += Number(r.total);
    else if (n.includes('producto') || n.includes('pos')) productosTotal += Number(r.total);
    else otrosTotal += Number(r.total);
  }

  // Last 6 months revenue vs expense chart
  const monthlyRows = db
    .prepare(
      `SELECT substr(created_at, 1, 7) as ym,
         COALESCE(SUM(CASE WHEN type = 'INCOME' THEN amount ELSE 0 END), 0) as income,
         COALESCE(SUM(CASE WHEN type = 'EXPENSE' THEN amount ELSE 0 END), 0) as expense
       FROM cash_movements
       WHERE gym_id = ?
       GROUP BY ym
       ORDER BY ym DESC
       LIMIT 6`
    )
    .all(gymId) as Array<{ ym: string; income: number; expense: number }>;
  monthlyRows.reverse();

  // Peak hours attendance (last 30 days)
  const hourlyRows = db
    .prepare(
      `SELECT substr(checked_in_at, 12, 2) as hour, COUNT(*) as count
       FROM attendance_logs
       WHERE gym_id = ? AND access_granted = 1 AND substr(checked_in_at,1,10) >= ?
       GROUP BY hour
       ORDER BY hour ASC`
    )
    .all(gymId, last30) as Array<{ hour: string; count: number }>;

  // NPS score
  const npsRows = db.prepare('SELECT score FROM nps_surveys WHERE gym_id = ?').all(gymId) as Array<{ score: number }>;
  let npsScore: number | null = null;
  if (npsRows.length > 0) {
    const promoters = npsRows.filter((n) => n.score >= 9).length;
    const detractors = npsRows.filter((n) => n.score <= 6).length;
    npsScore = Math.round(((promoters - detractors) / npsRows.length) * 100);
  }

  // Low stock products count
  const lowStockCount = (
    db
      .prepare('SELECT COUNT(*) as c FROM products WHERE gym_id = ? AND is_active = 1 AND stock <= min_stock')
      .get(gymId) as { c: number }
  ).c;

  // Open cash shift check
  const openShift = db
    .prepare(`SELECT id, opened_at, opening_cash FROM cash_shifts WHERE gym_id = ? AND status = 'OPEN' ORDER BY id DESC LIMIT 1`)
    .get(gymId);

  // Recent lists
  const recentPayments = db
    .prepare(
      `SELECT id, receipt_number, customer_name, sale_type, total, amount_paid, balance_due, payment_methods_json, created_at
       FROM sales WHERE gym_id = ? AND status != 'VOIDED' ORDER BY created_at DESC LIMIT 6`
    )
    .all(gymId);
  const recentCheckins = db
    .prepare(
      `SELECT a.id, a.visitor_name, a.check_in_method, a.access_granted, a.denial_reason, a.had_debt_warning, a.checked_in_at, m.member_code
       FROM attendance_logs a
       LEFT JOIN members m ON m.id = a.member_id
       WHERE a.gym_id = ? ORDER BY a.checked_in_at DESC LIMIT 8`
    )
    .all(gymId);

  // Gym General Health Score (0-100) inspired by Gestión Gym!
  const totalMembers = membersRaw.length;
  const activeRatio = totalMembers > 0 ? activeMembers / totalMembers : 1;
  const debtRatio = revenueThisMonth > 0 ? Math.min(1, totalDebt / (revenueThisMonth + totalDebt)) : 0;
  const healthScore = Math.round(
    Math.min(
      100,
      Math.max(
        20,
        activeRatio * 55 + (1 - debtRatio) * 25 + (checkinsToday > 0 ? 12 : 4) + (npsScore !== null && npsScore >= 50 ? 8 : 4)
      )
    )
  );

  const birthdaysToday = upcomingBirthdays.filter((b) => b.isToday).length;

  res.json({
    healthScore,
    dailySummary: {
      checkinsToday,
      checkinsYesterday,
      paymentsCountToday: Number(revTodayRow.cnt || 0),
      revenueToday: Number(revTodayRow.total || 0),
      expiringNext5Days: expiringCount,
      expiredCount,
      birthdaysToday,
      lowStockCount,
      hasOpenCashShift: Boolean(openShift),
    },
    kpis: {
      totalMembers,
      activeMembers,
      expiringCount,
      expiredCount,
      checkinsToday,
      totalDebt,
      revenueToday: Number(revTodayRow.total || 0),
      revenueThisMonth,
      expenseThisMonth,
      revenueGrowthPct,
      netMarginPct,
      npsScore,
      churnRatePct: totalMembers > 0 ? Number(((expiredCount / totalMembers) * 100).toFixed(1)) : 0,
      avgTicket: activeMembers > 0 ? Math.round(revenueThisMonth / activeMembers) : 0,
    },
    revenueBySource: [
      { name: 'Cuotas y Planes', value: cuotasTotal },
      { name: 'Productos POS', value: productosTotal },
      { name: 'Visitas y Otros', value: otrosTotal },
    ],
    monthlyRevenue: monthlyRows,
    hourlyAttendance: hourlyRows,
    attentionMembers: attentionMembers.slice(0, 10),
    upcomingBirthdays: upcomingBirthdays.slice(0, 6),
    recentPayments,
    recentCheckins,
    in5Days,
  });
});

export default router;
