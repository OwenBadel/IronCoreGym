import { Router } from 'express';
import { getDb } from '../db/connection.js';
import { safeJsonParse, todayISO } from '../lib/helpers.js';
import {
  requireAuth,
  requireGymContext,
  requirePermission,
  logAudit,
} from '../middleware/auth.js';

const router = Router();
router.use(requireAuth, requireGymContext);

router.get('/exercises', (req, res) => {
  const db = getDb();
  const muscle = String(req.query.muscle || '').trim();
  const q = String(req.query.q || '').trim().toLowerCase();

  const rows = db
    .prepare(
      `SELECT * FROM exercises
       WHERE gym_id IS NULL OR gym_id = ?
       ORDER BY muscle_group ASC, name ASC`
    )
    .all(req.gymId!) as Record<string, unknown>[];

  const filtered = rows.filter((e) => {
    if (muscle && muscle !== 'TODOS' && String(e.muscle_group) !== muscle) return false;
    if (q && !`${e.name} ${e.muscle_group} ${e.equipment}`.toLowerCase().includes(q)) return false;
    return true;
  });

  res.json({ exercises: filtered });
});

router.post('/exercises', requirePermission({ module: 'training' }), (req, res) => {
  const b = req.body as Record<string, unknown>;
  const name = String(b.name || '').trim();
  if (!name) {
    res.status(400).json({ error: 'El nombre del ejercicio es obligatorio.' });
    return;
  }
  const db = getDb();
  const ins = db
    .prepare(
      `INSERT INTO exercises (gym_id, name, muscle_group, equipment, difficulty, instructions, video_url)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      req.gymId!,
      name,
      String(b.muscleGroup || 'Pecho'),
      String(b.equipment || 'Peso libre'),
      String(b.difficulty || 'Intermedio'),
      String(b.instructions || ''),
      String(b.videoUrl || '')
    );
  res.status(201).json({ id: Number(ins.lastInsertRowid) });
});

router.get('/routines', (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT r.*, u.full_name as creator_name,
        (SELECT COUNT(*) FROM member_routines mr WHERE mr.routine_id = r.id AND mr.is_active = 1) as assigned_count
       FROM routines r
       LEFT JOIN users u ON u.id = r.created_by
       WHERE r.gym_id = ?
       ORDER BY r.created_at DESC`
    )
    .all(req.gymId!) as Record<string, unknown>[];

  res.json({
    routines: rows.map((r) => ({
      id: r.id,
      name: r.name,
      goal: r.goal,
      level: r.level,
      daysPerWeek: r.days_per_week,
      description: r.description,
      blocks: safeJsonParse(r.blocks_json as string, []),
      creatorName: r.creator_name,
      assignedCount: Number(r.assigned_count || 0),
      createdAt: r.created_at,
    })),
  });
});

router.post('/routines', requirePermission({ module: 'training' }), (req, res) => {
  const b = req.body as Record<string, unknown>;
  const name = String(b.name || '').trim();
  if (!name) {
    res.status(400).json({ error: 'El nombre de la rutina es obligatorio.' });
    return;
  }
  const db = getDb();
  const ins = db
    .prepare(
      `INSERT INTO routines (gym_id, name, goal, level, days_per_week, description, blocks_json, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      req.gymId!,
      name,
      String(b.goal || 'Hipertrofia'),
      String(b.level || 'Intermedio'),
      Number(b.daysPerWeek || 3),
      String(b.description || ''),
      JSON.stringify(Array.isArray(b.blocks) ? b.blocks : []),
      req.user!.id
    );
  logAudit(req.gymId!, req.user, 'CREATE_ROUTINE', 'routine', String(ins.lastInsertRowid), { name });
  res.status(201).json({ id: Number(ins.lastInsertRowid) });
});

router.put('/routines/:id', requirePermission({ module: 'training' }), (req, res) => {
  const id = Number(req.params.id);
  const b = req.body as Record<string, unknown>;
  const db = getDb();
  db.prepare(
    `UPDATE routines SET
       name = COALESCE(?, name),
       goal = COALESCE(?, goal),
       level = COALESCE(?, level),
       days_per_week = COALESCE(?, days_per_week),
       description = COALESCE(?, description),
       blocks_json = COALESCE(?, blocks_json)
     WHERE id = ? AND gym_id = ?`
  ).run(
    b.name ? String(b.name) : null,
    b.goal ? String(b.goal) : null,
    b.level ? String(b.level) : null,
    b.daysPerWeek !== undefined ? Number(b.daysPerWeek) : null,
    b.description !== undefined ? String(b.description) : null,
    Array.isArray(b.blocks) ? JSON.stringify(b.blocks) : null,
    id,
    req.gymId!
  );
  res.json({ ok: true });
});

router.post('/assign', requirePermission({ module: 'training' }), (req, res) => {
  const { memberId, routineId, notes = '' } = req.body as {
    memberId?: number;
    routineId?: number;
    notes?: string;
  };
  if (!memberId || !routineId) {
    res.status(400).json({ error: 'Selecciona socio y rutina.' });
    return;
  }
  const db = getDb();
  db.prepare('UPDATE member_routines SET is_active = 0 WHERE member_id = ? AND gym_id = ?').run(
    memberId,
    req.gymId!
  );
  const ins = db
    .prepare(
      `INSERT INTO member_routines (gym_id, member_id, routine_id, assigned_by, start_date, notes, is_active)
       VALUES (?, ?, ?, ?, ?, ?, 1)`
    )
    .run(req.gymId!, memberId, routineId, req.user!.id, todayISO(), String(notes));
  res.status(201).json({ ok: true, id: Number(ins.lastInsertRowid) });
});

router.delete('/routines/:id', requirePermission('can_delete'), (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM routines WHERE id = ? AND gym_id = ?').run(Number(req.params.id), req.gymId!);
  res.json({ ok: true });
});

export default router;
