import { Router } from 'express';
import { getDb } from '../db/connection.js';
import { todayISO } from '../lib/helpers.js';
import { requireAuth, requireGymContext, requirePermission } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth, requireGymContext);

router.get('/', (req, res) => {
  const db = getDb();
  const memberId = req.query.memberId ? Number(req.query.memberId) : null;
  const rows = memberId
    ? db
        .prepare(
          `SELECT pa.*, m.first_name, m.last_name, m.member_code, u.full_name as assessor_name
           FROM physical_assessments pa
           JOIN members m ON m.id = pa.member_id
           LEFT JOIN users u ON u.id = pa.assessed_by
           WHERE pa.gym_id = ? AND pa.member_id = ?
           ORDER BY pa.assessed_at ASC`
        )
        .all(req.gymId!, memberId)
    : db
        .prepare(
          `SELECT pa.*, m.first_name, m.last_name, m.member_code, u.full_name as assessor_name
           FROM physical_assessments pa
           JOIN members m ON m.id = pa.member_id
           LEFT JOIN users u ON u.id = pa.assessed_by
           WHERE pa.gym_id = ?
           ORDER BY pa.assessed_at DESC
           LIMIT 50`
        )
        .all(req.gymId!);
  res.json({ assessments: rows });
});

router.post('/', requirePermission({ module: 'assessments' }), (req, res) => {
  const b = req.body as Record<string, unknown>;
  const memberId = Number(b.memberId);
  const weightKg = Number(b.weightKg);
  const heightCm = Number(b.heightCm);
  if (!memberId || !weightKg || !heightCm) {
    res.status(400).json({ error: 'Socio, peso (kg) y estatura (cm) son obligatorios.' });
    return;
  }

  const db = getDb();
  const member = db
    .prepare('SELECT gender, birth_date FROM members WHERE id = ? AND gym_id = ?')
    .get(memberId, req.gymId!) as { gender: string; birth_date: string | null } | undefined;
  if (!member) {
    res.status(404).json({ error: 'Socio no encontrado.' });
    return;
  }

  const heightM = heightCm / 100;
  const bmi = Number((weightKg / (heightM * heightM)).toFixed(1));
  const age = member.birth_date
    ? Math.max(15, new Date().getFullYear() - Number(member.birth_date.slice(0, 4)))
    : 28;
  // Mifflin-St Jeor BMR
  const bmr = Math.round(
    10 * weightKg + 6.25 * heightCm - 5 * age + (member.gender === 'F' ? -161 : 5)
  );
  const waist = b.waistCm ? Number(b.waistCm) : null;
  const hip = b.hipCm ? Number(b.hipCm) : null;
  const whr = waist && hip ? Number((waist / hip).toFixed(2)) : null;

  const ins = db
    .prepare(
      `INSERT INTO physical_assessments (
        gym_id, member_id, assessed_by, assessed_at, weight_kg, height_cm, bmi,
        body_fat_pct, muscle_mass_kg, chest_cm, waist_cm, hip_cm, arm_cm, thigh_cm, bmr, whr, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      req.gymId!,
      memberId,
      req.user!.id,
      String(b.assessedAt || todayISO()),
      weightKg,
      heightCm,
      bmi,
      b.bodyFatPct ? Number(b.bodyFatPct) : null,
      b.muscleMassKg ? Number(b.muscleMassKg) : null,
      b.chestCm ? Number(b.chestCm) : null,
      waist,
      hip,
      b.armCm ? Number(b.armCm) : null,
      b.thighCm ? Number(b.thighCm) : null,
      bmr,
      whr,
      String(b.notes || '')
    );

  res.status(201).json({ id: Number(ins.lastInsertRowid), bmi, bmr, whr });
});

export default router;
