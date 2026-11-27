import { Router } from 'express';
import { getDb } from '../db/connection.js';
import { safeJsonParse } from '../lib/helpers.js';
import {
  requireAuth,
  requireGymContext,
  requirePermission,
  logAudit,
} from '../middleware/auth.js';

const router = Router();
router.use(requireAuth, requireGymContext);

function formatPlan(p: Record<string, unknown>) {
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    durationType: p.duration_type,
    durationValue: p.duration_value,
    price: p.price,
    enrollmentFee: p.enrollment_fee,
    sessionsLimit: p.sessions_limit,
    scheduleRestrictions: safeJsonParse(p.schedule_restrictions_json as string, []),
    color: p.color,
    isFeatured: Boolean(p.is_featured),
    isActive: Boolean(p.is_active),
    activeSubscribers: Number(p.active_subscribers || 0),
  };
}

router.get('/', (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT p.*,
        (SELECT COUNT(*) FROM member_subscriptions ms WHERE ms.plan_id = p.id AND ms.status = 'ACTIVE' AND ms.end_date >= date('now')) as active_subscribers
       FROM membership_plans p
       WHERE p.gym_id = ?
       ORDER BY p.is_active DESC, p.price ASC`
    )
    .all(req.gymId!) as Record<string, unknown>[];
  const gym = db.prepare('SELECT day_pass_price FROM gyms WHERE id = ?').get(req.gymId!) as { day_pass_price: number };
  res.json({
    plans: rows.map(formatPlan),
    dayPassPrice: gym?.day_pass_price ?? 15000,
  });
});

router.post('/', requirePermission({ module: 'plans' }), (req, res) => {
  const b = req.body as Record<string, unknown>;
  const name = String(b.name || '').trim();
  if (!name) {
    res.status(400).json({ error: 'El nombre del plan es obligatorio.' });
    return;
  }
  const db = getDb();
  const ins = db
    .prepare(
      `INSERT INTO membership_plans (gym_id, name, description, duration_type, duration_value, price, enrollment_fee, sessions_limit, schedule_restrictions_json, color, is_featured)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      req.gymId!,
      name,
      String(b.description || ''),
      String(b.durationType || 'MONTHS'),
      Number(b.durationValue || 1),
      Number(b.price || 0),
      Number(b.enrollmentFee || 0),
      b.sessionsLimit ? Number(b.sessionsLimit) : null,
      JSON.stringify(Array.isArray(b.scheduleRestrictions) ? b.scheduleRestrictions : []),
      String(b.color || '#a3e635'),
      b.isFeatured ? 1 : 0
    );
  const row = db.prepare('SELECT * FROM membership_plans WHERE id = ?').get(Number(ins.lastInsertRowid)) as Record<string, unknown>;
  logAudit(req.gymId!, req.user, 'CREATE_PLAN', 'membership_plan', String(ins.lastInsertRowid), { name });
  res.status(201).json({ plan: formatPlan(row) });
});

router.put('/:id', requirePermission({ module: 'plans' }), (req, res) => {
  const id = Number(req.params.id);
  const b = req.body as Record<string, unknown>;
  const db = getDb();
  const existing = db.prepare('SELECT id FROM membership_plans WHERE id = ? AND gym_id = ?').get(id, req.gymId!);
  if (!existing) {
    res.status(404).json({ error: 'Plan no encontrado.' });
    return;
  }
  db.prepare(
    `UPDATE membership_plans SET
       name = COALESCE(?, name),
       description = COALESCE(?, description),
       duration_type = COALESCE(?, duration_type),
       duration_value = COALESCE(?, duration_value),
       price = COALESCE(?, price),
       enrollment_fee = COALESCE(?, enrollment_fee),
       sessions_limit = ?,
       schedule_restrictions_json = COALESCE(?, schedule_restrictions_json),
       color = COALESCE(?, color),
       is_featured = COALESCE(?, is_featured),
       is_active = COALESCE(?, is_active)
     WHERE id = ? AND gym_id = ?`
  ).run(
    b.name ? String(b.name) : null,
    b.description !== undefined ? String(b.description) : null,
    b.durationType ? String(b.durationType) : null,
    b.durationValue !== undefined ? Number(b.durationValue) : null,
    b.price !== undefined ? Number(b.price) : null,
    b.enrollmentFee !== undefined ? Number(b.enrollmentFee) : null,
    b.sessionsLimit !== undefined ? (b.sessionsLimit ? Number(b.sessionsLimit) : null) : null,
    Array.isArray(b.scheduleRestrictions) ? JSON.stringify(b.scheduleRestrictions) : null,
    b.color ? String(b.color) : null,
    b.isFeatured !== undefined ? (b.isFeatured ? 1 : 0) : null,
    b.isActive !== undefined ? (b.isActive ? 1 : 0) : null,
    id,
    req.gymId!
  );
  const row = db.prepare('SELECT * FROM membership_plans WHERE id = ?').get(id) as Record<string, unknown>;
  res.json({ plan: formatPlan(row) });
});

router.delete('/:id', requirePermission('can_delete'), (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  db.prepare('DELETE FROM membership_plans WHERE id = ? AND gym_id = ?').run(id, req.gymId!);
  logAudit(req.gymId!, req.user, 'DELETE_PLAN', 'membership_plan', id);
  res.json({ ok: true });
});

export default router;
