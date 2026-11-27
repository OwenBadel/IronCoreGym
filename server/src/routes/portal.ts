import { Router } from 'express';
import { getDb } from '../db/connection.js';
import { daysBetweenISO, safeJsonParse, todayISO } from '../lib/helpers.js';

const router = Router();

/**
 * Public White-Label Mini-Website for each licensed gym (no login required!):
 * Displays gym branding, logo, colors, plans, weekly class schedule & WhatsApp CTA.
 */
router.get('/gym/:slug', (req, res) => {
  const db = getDb();
  const gym = db
    .prepare('SELECT * FROM gyms WHERE lower(slug) = lower(?) AND is_active = 1')
    .get(req.params.slug) as Record<string, unknown> | undefined;

  if (!gym) {
    res.status(404).json({ error: 'Gimnasio no encontrado.' });
    return;
  }

  const gymId = Number(gym.id);
  const plans = db
    .prepare(
      `SELECT id, name, description, duration_type, duration_value, price, enrollment_fee, sessions_limit, schedule_restrictions_json, color, is_featured
       FROM membership_plans WHERE gym_id = ? AND is_active = 1 ORDER BY is_featured DESC, price ASC`
    )
    .all(gymId) as Record<string, unknown>[];

  const classes = db
    .prepare(
      `SELECT id, name, category, trainer_name, day_of_week, start_time, end_time, room, capacity, color
       FROM group_classes WHERE gym_id = ? AND is_active = 1 ORDER BY day_of_week ASC, start_time ASC`
    )
    .all(gymId);

  res.json({
    gym: {
      slug: gym.slug,
      name: gym.name,
      slogan: gym.slogan,
      phone: gym.phone,
      whatsapp: gym.whatsapp,
      email: gym.email,
      address: gym.address,
      city: gym.city,
      country: gym.country,
      instagram: gym.instagram,
      logoUrl: gym.logo_url,
      coverUrl: gym.cover_url,
      primaryColor: gym.primary_color,
      secondaryColor: gym.secondary_color,
      themeMode: gym.theme_mode,
      currencyCode: gym.currency_code,
      currencySymbol: gym.currency_symbol,
      dayPassPrice: gym.day_pass_price,
      openingHours: safeJsonParse(gym.opening_hours_json as string, []),
      paymentMethods: safeJsonParse(gym.payment_methods_json as string, []),
    },
    plans: plans.map((p) => ({
      ...p,
      scheduleRestrictions: safeJsonParse(p.schedule_restrictions_json as string, []),
    })),
    classes,
  });
});

/**
 * Public Member Digital QR Pass (Carnet Digital del Socio):
 * Member opens on their phone -> shows scannable QR + membership status + assigned workout routine!
 */
router.get('/pass/:qrToken', (req, res) => {
  const db = getDb();
  const today = todayISO();
  const m = db
    .prepare('SELECT * FROM members WHERE lower(qr_token) = lower(?)')
    .get(req.params.qrToken) as Record<string, unknown> | undefined;

  if (!m) {
    res.status(404).json({ error: 'Carnet digital no encontrado.' });
    return;
  }

  const gym = db.prepare('SELECT * FROM gyms WHERE id = ?').get(Number(m.gym_id)) as Record<string, unknown>;
  const sub = db
    .prepare(
      `SELECT * FROM member_subscriptions WHERE member_id = ? ORDER BY end_date DESC, id DESC LIMIT 1`
    )
    .get(Number(m.id)) as Record<string, unknown> | undefined;

  const activeRoutine = db
    .prepare(
      `SELECT r.name, r.goal, r.level, r.blocks_json
       FROM member_routines mr JOIN routines r ON r.id = mr.routine_id
       WHERE mr.member_id = ? AND mr.is_active = 1
       ORDER BY mr.id DESC LIMIT 1`
    )
    .get(Number(m.id)) as Record<string, unknown> | undefined;

  const recentCheckins = db
    .prepare(
      `SELECT checked_in_at FROM attendance_logs WHERE member_id = ? AND access_granted = 1 ORDER BY checked_in_at DESC LIMIT 8`
    )
    .all(Number(m.id));

  const daysLeft = sub?.end_date ? daysBetweenISO(today, String(sub.end_date)) : null;

  res.json({
    gym: {
      name: gym.name,
      slug: gym.slug,
      logoUrl: gym.logo_url,
      primaryColor: gym.primary_color,
      secondaryColor: gym.secondary_color,
      whatsapp: gym.whatsapp,
      address: gym.address,
      currencySymbol: gym.currency_symbol,
    },
    member: {
      memberCode: m.member_code,
      qrToken: m.qr_token,
      fullName: `${m.first_name} ${m.last_name}`.trim(),
      photoUrl: m.photo_url,
      goal: m.goal,
    },
    subscription: sub
      ? {
          planName: sub.plan_name_snapshot,
          startDate: sub.start_date,
          endDate: sub.end_date,
          daysLeft,
          isActive: String(sub.end_date) >= today && sub.status === 'ACTIVE',
          status: sub.status,
          balanceDue: Number(sub.balance_due || 0),
        }
      : null,
    routine: activeRoutine
      ? {
          name: activeRoutine.name,
          goal: activeRoutine.goal,
          level: activeRoutine.level,
          blocks: safeJsonParse(activeRoutine.blocks_json as string, []),
        }
      : null,
    recentCheckins,
  });
});

export default router;
