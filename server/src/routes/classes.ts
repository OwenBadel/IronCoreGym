import { Router } from 'express';
import { getDb } from '../db/connection.js';
import { todayISO } from '../lib/helpers.js';
import {
  requireAuth,
  requireGymContext,
  requirePermission,
  logAudit,
} from '../middleware/auth.js';

const router = Router();
router.use(requireAuth, requireGymContext);

router.get('/', (req, res) => {
  const db = getDb();
  const date = String(req.query.date || todayISO());

  const classes = db
    .prepare(
      `SELECT gc.*,
        (SELECT COUNT(*) FROM class_bookings cb WHERE cb.class_id = gc.id AND cb.class_date = ? AND cb.status != 'CANCELLED') as booked_count
       FROM group_classes gc
       WHERE gc.gym_id = ? AND gc.is_active = 1
       ORDER BY gc.day_of_week ASC, gc.start_time ASC`
    )
    .all(date, req.gymId!) as Record<string, unknown>[];

  const bookings = db
    .prepare(
      `SELECT cb.*, m.first_name, m.last_name, m.member_code, gc.name as class_name
       FROM class_bookings cb
       JOIN members m ON m.id = cb.member_id
       JOIN group_classes gc ON gc.id = cb.class_id
       WHERE cb.gym_id = ? AND cb.class_date = ? AND cb.status != 'CANCELLED'
       ORDER BY cb.created_at DESC`
    )
    .all(req.gymId!, date);

  res.json({ date, classes, bookings });
});

router.post('/', requirePermission({ module: 'classes' }), (req, res) => {
  const b = req.body as Record<string, unknown>;
  const name = String(b.name || '').trim();
  if (!name) {
    res.status(400).json({ error: 'El nombre de la clase es obligatorio.' });
    return;
  }
  const db = getDb();
  let trainerName = String(b.trainerName || '');
  if (b.trainerId && !trainerName) {
    const t = db.prepare('SELECT full_name FROM users WHERE id = ?').get(Number(b.trainerId)) as { full_name: string } | undefined;
    if (t) trainerName = t.full_name;
  }
  const ins = db
    .prepare(
      `INSERT INTO group_classes (gym_id, name, category, trainer_id, trainer_name, day_of_week, start_time, end_time, room, capacity, color)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      req.gymId!,
      name,
      String(b.category || 'Funcional'),
      b.trainerId ? Number(b.trainerId) : null,
      trainerName,
      Number(b.dayOfWeek ?? 1),
      String(b.startTime || '07:00'),
      String(b.endTime || '08:00'),
      String(b.room || 'Salón Principal'),
      Number(b.capacity || 20),
      String(b.color || '#10b981')
    );
  logAudit(req.gymId!, req.user, 'CREATE_CLASS', 'group_class', String(ins.lastInsertRowid), { name });
  res.status(201).json({ id: Number(ins.lastInsertRowid) });
});

router.post('/:id/book', requirePermission({ module: 'classes' }), (req, res) => {
  const classId = Number(req.params.id);
  const { memberId, classDate } = req.body as { memberId?: number; classDate?: string };
  if (!memberId) {
    res.status(400).json({ error: 'Selecciona un socio para reservar cupo.' });
    return;
  }
  const date = classDate || todayISO();
  const db = getDb();
  const cls = db
    .prepare('SELECT * FROM group_classes WHERE id = ? AND gym_id = ?')
    .get(classId, req.gymId!) as Record<string, unknown> | undefined;
  if (!cls) {
    res.status(404).json({ error: 'Clase no encontrada.' });
    return;
  }

  const booked = (
    db
      .prepare(`SELECT COUNT(*) as c FROM class_bookings WHERE class_id = ? AND class_date = ? AND status != 'CANCELLED'`)
      .get(classId, date) as { c: number }
  ).c;

  if (booked >= Number(cls.capacity)) {
    res.status(409).json({ error: `Cupo completo (${cls.capacity}/${cls.capacity}) para esta clase.` });
    return;
  }

  try {
    const ins = db
      .prepare(
        `INSERT INTO class_bookings (gym_id, class_id, member_id, class_date, status)
         VALUES (?, ?, ?, ?, 'BOOKED')`
      )
      .run(req.gymId!, classId, memberId, date);
    res.status(201).json({ ok: true, id: Number(ins.lastInsertRowid) });
  } catch {
    res.status(409).json({ error: 'Este socio ya tiene una reserva para esa clase en esa fecha.' });
  }
});

router.delete('/bookings/:bookingId', requirePermission({ module: 'classes' }), (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM class_bookings WHERE id = ? AND gym_id = ?').run(
    Number(req.params.bookingId),
    req.gymId!
  );
  res.json({ ok: true });
});

router.delete('/:id', requirePermission('can_delete'), (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM group_classes WHERE id = ? AND gym_id = ?').run(Number(req.params.id), req.gymId!);
  res.json({ ok: true });
});

export default router;
