import { Router } from 'express';
import { getDb } from '../db/connection.js';
import { addDaysISO, todayISO } from '../lib/helpers.js';
import { requireAuth, requireGymContext, requirePermission } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth, requireGymContext);

router.get('/overview', requirePermission({ module: 'reports' }), (req, res) => {
  const db = getDb();
  const gymId = req.gymId!;
  const today = todayISO();
  const from = String(req.query.from || addDaysISO(today, -30));
  const to = String(req.query.to || today);

  const movements = db
    .prepare(
      `SELECT * FROM cash_movements
       WHERE gym_id = ? AND substr(created_at,1,10) >= ? AND substr(created_at,1,10) <= ?
       ORDER BY created_at DESC`
    )
    .all(gymId, from, to) as Record<string, unknown>[];

  let totalIncome = 0;
  let totalExpense = 0;
  const byMethod: Record<string, number> = {};
  const byConcept: Record<string, { type: string; total: number; count: number }> = {};

  for (const m of movements) {
    const amt = Number(m.amount || 0);
    const method = String(m.payment_method || 'Efectivo');
    const concept = String(m.concept_name || 'Otros');
    if (m.type === 'INCOME') {
      totalIncome += amt;
      byMethod[method] = (byMethod[method] || 0) + amt;
    } else {
      totalExpense += amt;
    }
    if (!byConcept[concept]) byConcept[concept] = { type: String(m.type), total: 0, count: 0 };
    byConcept[concept].total += amt;
    byConcept[concept].count++;
  }

  const dailyAttendance = db
    .prepare(
      `SELECT substr(checked_in_at,1,10) as day, COUNT(*) as checkins
       FROM attendance_logs
       WHERE gym_id = ? AND access_granted = 1 AND substr(checked_in_at,1,10) >= ? AND substr(checked_in_at,1,10) <= ?
       GROUP BY day ORDER BY day ASC`
    )
    .all(gymId, from, to);

  const topProducts = db
    .prepare(
      `SELECT si.description as name, SUM(si.quantity) as units, SUM(si.total_price) as revenue
       FROM sale_items si
       JOIN sales s ON s.id = si.sale_id
       WHERE s.gym_id = ? AND s.status != 'VOIDED' AND si.item_type = 'PRODUCT'
         AND substr(s.created_at,1,10) >= ? AND substr(s.created_at,1,10) <= ?
       GROUP BY si.description
       ORDER BY revenue DESC
       LIMIT 10`
    )
    .all(gymId, from, to);

  const planDistribution = db
    .prepare(
      `SELECT plan_name_snapshot as plan, COUNT(*) as activeCount, SUM(total_price) as value
       FROM member_subscriptions
       WHERE gym_id = ? AND status = 'ACTIVE' AND end_date >= ?
       GROUP BY plan_name_snapshot
       ORDER BY activeCount DESC`
    )
    .all(gymId, today);

  const inventorySummary = db
    .prepare(
      `SELECT COUNT(*) as skuCount,
         COALESCE(SUM(stock), 0) as totalUnits,
         COALESCE(SUM(stock * cost_price), 0) as inventoryCostValue,
         COALESCE(SUM(stock * sale_price), 0) as inventoryRetailValue,
         SUM(CASE WHEN stock <= min_stock THEN 1 ELSE 0 END) as lowStockCount
       FROM products WHERE gym_id = ? AND is_active = 1`
    )
    .get(gymId);

  const debtList = db
    .prepare(
      `SELECT ms.id, ms.plan_name_snapshot, ms.total_price, ms.amount_paid, ms.balance_due, ms.end_date,
              m.id as member_id, m.member_code, m.first_name, m.last_name, m.phone
       FROM member_subscriptions ms
       JOIN members m ON m.id = ms.member_id
       WHERE ms.gym_id = ? AND ms.balance_due > 0
       ORDER BY ms.balance_due DESC`
    )
    .all(gymId);

  res.json({
    range: { from, to },
    financial: {
      totalIncome,
      totalExpense,
      netProfit: totalIncome - totalExpense,
      byMethod: Object.entries(byMethod).map(([method, amount]) => ({ method, amount })),
      byConcept: Object.entries(byConcept).map(([concept, v]) => ({ concept, ...v })),
    },
    dailyAttendance,
    topProducts,
    planDistribution,
    inventorySummary,
    debtList,
  });
});

router.get('/export.csv', requirePermission({ module: 'reports' }), (req, res) => {
  const db = getDb();
  const gymId = req.gymId!;
  const today = todayISO();
  const from = String(req.query.from || addDaysISO(today, -30));
  const to = String(req.query.to || today);

  const rows = db
    .prepare(
      `SELECT created_at, type, concept_name, payment_method, amount, notes
       FROM cash_movements
       WHERE gym_id = ? AND substr(created_at,1,10) >= ? AND substr(created_at,1,10) <= ?
       ORDER BY created_at DESC`
    )
    .all(gymId, from, to) as Record<string, unknown>[];

  const header = 'Fecha,Tipo,Concepto,MetodoPago,Monto,Notas\n';
  const body = rows
    .map((r) =>
      [
        r.created_at,
        r.type === 'INCOME' ? 'INGRESO' : 'EGRESO',
        `"${String(r.concept_name || '').replace(/"/g, '""')}"`,
        `"${String(r.payment_method || '').replace(/"/g, '""')}"`,
        r.amount,
        `"${String(r.notes || '').replace(/"/g, '""')}"`,
      ].join(',')
    )
    .join('\n');

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="reporte_caja_${from}_${to}.csv"`);
  res.send('\uFEFF' + header + body);
});

export default router;
