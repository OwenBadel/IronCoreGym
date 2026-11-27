import { Router } from 'express';
import { getDb } from '../db/connection.js';
import { nowLocalSQLite, safeJsonParse } from '../lib/helpers.js';
import {
  requireAuth,
  requireGymContext,
  requirePermission,
  logAudit,
} from '../middleware/auth.js';

const router = Router();
router.use(requireAuth, requireGymContext);

function computeShiftSummary(db: ReturnType<typeof getDb>, gymId: number, shiftId: number, openingCash: number) {
  const movs = db
    .prepare(
      `SELECT type, payment_method, amount FROM cash_movements WHERE gym_id = ? AND cash_shift_id = ?`
    )
    .all(gymId, shiftId) as Array<{ type: string; payment_method: string; amount: number }>;

  let totalIncome = 0;
  let totalExpense = 0;
  let cashIncome = 0;
  let cashExpense = 0;
  const byMethod: Record<string, { income: number; expense: number; net: number }> = {};

  for (const m of movs) {
    const amt = Number(m.amount || 0);
    const method = m.payment_method || 'Efectivo';
    if (!byMethod[method]) byMethod[method] = { income: 0, expense: 0, net: 0 };

    if (m.type === 'INCOME') {
      totalIncome += amt;
      byMethod[method].income += amt;
      byMethod[method].net += amt;
      if (method.toLowerCase() === 'efectivo') cashIncome += amt;
    } else {
      totalExpense += amt;
      byMethod[method].expense += amt;
      byMethod[method].net -= amt;
      if (method.toLowerCase() === 'efectivo') cashExpense += amt;
    }
  }

  // Only cash affects physical cash drawer (just like Gym Hdeleon!)
  const expectedCash = openingCash + cashIncome - cashExpense;

  return {
    totalIncome,
    totalExpense,
    netTotal: totalIncome - totalExpense,
    cashIncome,
    cashExpense,
    expectedCash,
    byMethod,
  };
}

router.get('/overview', (req, res) => {
  const db = getDb();
  const gymId = req.gymId!;

  const openShift = db
    .prepare(
      `SELECT cs.*, u.full_name as opened_by_name
       FROM cash_shifts cs LEFT JOIN users u ON u.id = cs.opened_by
       WHERE cs.gym_id = ? AND cs.status = 'OPEN'
       ORDER BY cs.id DESC LIMIT 1`
    )
    .get(gymId) as Record<string, unknown> | undefined;

  let currentShift = null;
  if (openShift) {
    const summary = computeShiftSummary(db, gymId, Number(openShift.id), Number(openShift.opening_cash));
    currentShift = {
      ...openShift,
      summary,
    };
  }

  const shiftsHistory = db
    .prepare(
      `SELECT cs.*, u1.full_name as opened_by_name, u2.full_name as closed_by_name
       FROM cash_shifts cs
       LEFT JOIN users u1 ON u1.id = cs.opened_by
       LEFT JOIN users u2 ON u2.id = cs.closed_by
       WHERE cs.gym_id = ? AND cs.status = 'CLOSED'
       ORDER BY cs.closed_at DESC
       LIMIT 20`
    )
    .all(gymId) as Record<string, unknown>[];

  const movements = db
    .prepare(
      `SELECT cm.*, u.full_name as user_name
       FROM cash_movements cm LEFT JOIN users u ON u.id = cm.created_by
       WHERE cm.gym_id = ?
       ORDER BY cm.created_at DESC
       LIMIT 80`
    )
    .all(gymId);

  const concepts = db
    .prepare('SELECT * FROM cash_concepts WHERE gym_id = ? ORDER BY is_system DESC, type ASC, name ASC')
    .all(gymId);

  res.json({
    currentShift,
    shiftsHistory: shiftsHistory.map((s) => ({
      ...s,
      totalsByMethod: safeJsonParse(s.totals_by_method_json as string, {}),
    })),
    movements,
    concepts,
  });
});

router.post('/shifts/open', requirePermission({ module: 'cash' }), (req, res) => {
  const { openingCash = 0, notes = '' } = req.body as { openingCash?: number; notes?: string };
  const db = getDb();
  const gymId = req.gymId!;

  const existingOpen = db
    .prepare(`SELECT id FROM cash_shifts WHERE gym_id = ? AND status = 'OPEN'`)
    .get(gymId);
  if (existingOpen) {
    res.status(400).json({ error: 'Ya existe una caja abierta. Realiza el corte antes de abrir una nueva.' });
    return;
  }

  const base = Math.max(0, Number(openingCash));
  const ins = db
    .prepare(
      `INSERT INTO cash_shifts (gym_id, opened_by, opened_at, opening_cash, expected_cash, status, notes)
       VALUES (?, ?, ?, ?, ?, 'OPEN', ?)`
    )
    .run(gymId, req.user!.id, nowLocalSQLite(), base, base, String(notes));

  logAudit(gymId, req.user, 'OPEN_CASH_SHIFT', 'cash_shift', String(ins.lastInsertRowid), { openingCash: base });
  res.status(201).json({ id: Number(ins.lastInsertRowid), openingCash: base });
});

router.post('/shifts/:id/close', requirePermission('can_manage_cash_close'), (req, res) => {
  const shiftId = Number(req.params.id);
  const { countedCash, notes = '' } = req.body as { countedCash?: number; notes?: string };
  const db = getDb();
  const gymId = req.gymId!;

  const shift = db
    .prepare(`SELECT * FROM cash_shifts WHERE id = ? AND gym_id = ? AND status = 'OPEN'`)
    .get(shiftId, gymId) as Record<string, unknown> | undefined;
  if (!shift) {
    res.status(404).json({ error: 'Turno de caja abierto no encontrado.' });
    return;
  }

  const summary = computeShiftSummary(db, gymId, shiftId, Number(shift.opening_cash));
  const counted = countedCash !== undefined ? Number(countedCash) : summary.expectedCash;
  const difference = counted - summary.expectedCash;
  const closedAt = nowLocalSQLite();

  db.prepare(
    `UPDATE cash_shifts SET
       closed_by = ?,
       closed_at = ?,
       expected_cash = ?,
       counted_cash = ?,
       difference = ?,
       totals_by_method_json = ?,
       total_income = ?,
       total_expense = ?,
       notes = ?,
       status = 'CLOSED'
     WHERE id = ?`
  ).run(
    req.user!.id,
    closedAt,
    summary.expectedCash,
    counted,
    difference,
    JSON.stringify(summary.byMethod),
    summary.totalIncome,
    summary.totalExpense,
    String(notes || shift.notes || ''),
    shiftId
  );

  logAudit(gymId, req.user, 'CLOSE_CASH_SHIFT', 'cash_shift', shiftId, {
    expectedCash: summary.expectedCash,
    countedCash: counted,
    difference,
  });

  res.json({
    ok: true,
    report: {
      shiftId,
      openedAt: shift.opened_at,
      closedAt,
      openingCash: Number(shift.opening_cash),
      expectedCash: summary.expectedCash,
      countedCash: counted,
      difference,
      totalIncome: summary.totalIncome,
      totalExpense: summary.totalExpense,
      byMethod: summary.byMethod,
    },
  });
});

router.post('/movements', requirePermission({ module: 'cash' }), (req, res) => {
  const { type, conceptId, conceptName, paymentMethod, amount, notes } = req.body as {
    type?: 'INCOME' | 'EXPENSE';
    conceptId?: number;
    conceptName?: string;
    paymentMethod?: string;
    amount?: number;
    notes?: string;
  };
  const amt = Number(amount || 0);
  if (amt <= 0) {
    res.status(400).json({ error: 'El monto debe ser mayor a cero.' });
    return;
  }

  const db = getDb();
  const gymId = req.gymId!;
  let resolvedConceptName = String(conceptName || '').trim();
  let resolvedType = type === 'EXPENSE' ? 'EXPENSE' : 'INCOME';

  if (conceptId) {
    const c = db
      .prepare('SELECT name, type FROM cash_concepts WHERE id = ? AND gym_id = ?')
      .get(conceptId, gymId) as { name: string; type: string } | undefined;
    if (c) {
      resolvedConceptName = c.name;
      resolvedType = c.type === 'EXPENSE' ? 'EXPENSE' : 'INCOME';
    }
  }
  if (!resolvedConceptName) {
    resolvedConceptName = resolvedType === 'INCOME' ? 'Ingreso Varios' : 'Gasto Varios';
  }

  const openShift = db
    .prepare(`SELECT id FROM cash_shifts WHERE gym_id = ? AND status = 'OPEN' ORDER BY id DESC LIMIT 1`)
    .get(gymId) as { id: number } | undefined;

  const ins = db
    .prepare(
      `INSERT INTO cash_movements (gym_id, cash_shift_id, concept_id, concept_name, type, payment_method, amount, reference_type, notes, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'MANUAL', ?, ?, ?)`
    )
    .run(
      gymId,
      openShift?.id ?? null,
      conceptId ?? null,
      resolvedConceptName,
      resolvedType,
      String(paymentMethod || 'Efectivo'),
      amt,
      String(notes || ''),
      req.user!.id,
      nowLocalSQLite()
    );

  logAudit(gymId, req.user, 'MANUAL_CASH_MOVEMENT', 'cash_movement', String(ins.lastInsertRowid), {
    type: resolvedType,
    amount: amt,
    concept: resolvedConceptName,
  });
  res.status(201).json({ ok: true, id: Number(ins.lastInsertRowid) });
});

router.post('/concepts', requirePermission({ module: 'cash' }), (req, res) => {
  const { name, type } = req.body as { name?: string; type?: 'INCOME' | 'EXPENSE' };
  if (!name || !name.trim()) {
    res.status(400).json({ error: 'Ingresa el nombre del concepto.' });
    return;
  }
  const db = getDb();
  try {
    const ins = db
      .prepare(`INSERT INTO cash_concepts (gym_id, name, type, is_system) VALUES (?, ?, ?, 0)`)
      .run(req.gymId!, name.trim(), type === 'EXPENSE' ? 'EXPENSE' : 'INCOME');
    res.status(201).json({ id: Number(ins.lastInsertRowid), name: name.trim(), type: type === 'EXPENSE' ? 'EXPENSE' : 'INCOME' });
  } catch {
    res.status(409).json({ error: 'Ya existe un concepto con ese nombre.' });
  }
});

router.delete('/concepts/:id', requirePermission('can_delete'), (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const c = db.prepare('SELECT is_system FROM cash_concepts WHERE id = ? AND gym_id = ?').get(id, req.gymId!) as { is_system: number } | undefined;
  if (!c) {
    res.status(404).json({ error: 'Concepto no encontrado.' });
    return;
  }
  if (c.is_system) {
    res.status(400).json({ error: 'Los conceptos fijos del sistema no se pueden eliminar.' });
    return;
  }
  db.prepare('DELETE FROM cash_concepts WHERE id = ? AND gym_id = ?').run(id, req.gymId!);
  res.json({ ok: true });
});

export default router;
