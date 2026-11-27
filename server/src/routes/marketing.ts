import { Router } from 'express';
import { getDb } from '../db/connection.js';
import { DEFAULT_WHATSAPP_TEMPLATES } from '../db/schema.js';
import { addDaysISO, daysBetweenISO, safeJsonParse, todayISO } from '../lib/helpers.js';
import { requireAuth, requireGymContext, requirePermission } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth, requireGymContext);

function interpolate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, key) => vars[key] ?? '');
}

router.get('/audiences', (req, res) => {
  const db = getDb();
  const gymId = req.gymId!;
  const today = todayISO();
  const in5Days = addDaysISO(today, 5);
  const last14 = addDaysISO(today, -14);

  const gym = db
    .prepare('SELECT name, currency_symbol, whatsapp_templates_json FROM gyms WHERE id = ?')
    .get(gymId) as { name: string; currency_symbol: string; whatsapp_templates_json: string };

  const templates = {
    ...DEFAULT_WHATSAPP_TEMPLATES,
    ...safeJsonParse<Record<string, string>>(gym.whatsapp_templates_json, {}),
  };

  const members = db
    .prepare(
      `SELECT m.id, m.member_code, m.first_name, m.last_name, m.phone, m.birth_date,
        (SELECT ms.plan_name_snapshot FROM member_subscriptions ms WHERE ms.member_id = m.id ORDER BY ms.end_date DESC LIMIT 1) as plan_name,
        (SELECT ms.end_date FROM member_subscriptions ms WHERE ms.member_id = m.id ORDER BY ms.end_date DESC LIMIT 1) as end_date,
        (SELECT ms.balance_due FROM member_subscriptions ms WHERE ms.member_id = m.id ORDER BY ms.end_date DESC LIMIT 1) as balance_due,
        (SELECT MAX(substr(a.checked_in_at,1,10)) FROM attendance_logs a WHERE a.member_id = m.id AND a.access_granted = 1) as last_checkin
       FROM members m WHERE m.gym_id = ?`
    )
    .all(gymId) as Record<string, unknown>[];

  const expiring: Array<Record<string, unknown>> = [];
  const expired: Array<Record<string, unknown>> = [];
  const withDebt: Array<Record<string, unknown>> = [];
  const birthdays: Array<Record<string, unknown>> = [];
  const inactive: Array<Record<string, unknown>> = [];

  const todayDateObj = new Date(`${today}T00:00:00`);

  for (const m of members) {
    const fullName = `${m.first_name} ${m.last_name}`.trim();
    const phone = String(m.phone || '').replace(/[^\d]/g, '');
    const endDate = m.end_date ? String(m.end_date) : '';
    const planName = String(m.plan_name || 'tu plan');
    const balanceDue = Number(m.balance_due || 0);
    const vars = {
      nombre: String(m.first_name),
      gimnasio: gym.name,
      plan: planName,
      vencimiento: endDate || 'pronto',
      codigo: String(m.member_code),
      saldo: `${gym.currency_symbol}${balanceDue.toLocaleString('es-CO')}`,
    };

    if (endDate && endDate >= today && endDate <= in5Days) {
      expiring.push({
        id: m.id,
        fullName,
        phone,
        planName,
        endDate,
        daysLeft: daysBetweenISO(today, endDate),
        message: interpolate(templates.expiring, vars),
      });
    } else if (endDate && endDate < today) {
      expired.push({
        id: m.id,
        fullName,
        phone,
        planName,
        endDate,
        message: interpolate(templates.expired, vars),
      });
    }

    if (balanceDue > 0) {
      withDebt.push({
        id: m.id,
        fullName,
        phone,
        planName,
        balanceDue,
        message: interpolate(templates.debt, vars),
      });
    }

    if (m.birth_date && String(m.birth_date).length >= 10) {
      const md = String(m.birth_date).slice(5, 10);
      let nextB = new Date(`${todayDateObj.getFullYear()}-${md}T00:00:00`);
      if (nextB.getTime() < todayDateObj.getTime()) {
        nextB = new Date(`${todayDateObj.getFullYear() + 1}-${md}T00:00:00`);
      }
      const diff = Math.round((nextB.getTime() - todayDateObj.getTime()) / 86_400_000);
      if (diff >= 0 && diff <= 15) {
        birthdays.push({
          id: m.id,
          fullName,
          phone,
          birthDate: m.birth_date,
          daysUntil: diff,
          isToday: diff === 0,
          message: interpolate(templates.birthday, vars),
        });
      }
    }

    const lastCheckin = m.last_checkin ? String(m.last_checkin) : null;
    if (endDate >= today && (!lastCheckin || lastCheckin < last14)) {
      inactive.push({
        id: m.id,
        fullName,
        phone,
        planName,
        lastCheckin,
        message: `¡Hola ${m.first_name}! En ${gym.name} te extrañamos 💪. Hace días no entrenas, te esperamos hoy para retomar tu rutina.`,
      });
    }
  }

  const logs = db
    .prepare('SELECT * FROM marketing_logs WHERE gym_id = ? ORDER BY created_at DESC LIMIT 20')
    .all(gymId);

  const npsRows = db
    .prepare(
      `SELECT n.*, m.first_name, m.last_name
       FROM nps_surveys n LEFT JOIN members m ON m.id = n.member_id
       WHERE n.gym_id = ? ORDER BY n.created_at DESC LIMIT 30`
    )
    .all(gymId) as Record<string, unknown>[];

  const promoters = npsRows.filter((r) => Number(r.score) >= 9).length;
  const passives = npsRows.filter((r) => Number(r.score) >= 7 && Number(r.score) <= 8).length;
  const detractors = npsRows.filter((r) => Number(r.score) <= 6).length;
  const npsScore =
    npsRows.length > 0 ? Math.round(((promoters - detractors) / npsRows.length) * 100) : null;

  res.json({
    templates,
    segments: { expiring, expired, withDebt, birthdays, inactive },
    logs,
    nps: { score: npsScore, total: npsRows.length, promoters, passives, detractors, responses: npsRows },
  });
});

router.post('/campaigns/log', requirePermission({ module: 'marketing' }), (req, res) => {
  const { campaignType, recipientCount = 1, messageTemplate } = req.body as {
    campaignType?: string;
    recipientCount?: number;
    messageTemplate?: string;
  };
  const db = getDb();
  const ins = db
    .prepare(
      `INSERT INTO marketing_logs (gym_id, channel, campaign_type, recipient_count, message_template, created_by)
       VALUES (?, 'WHATSAPP', ?, ?, ?, ?)`
    )
    .run(req.gymId!, String(campaignType || 'CUSTOM'), Number(recipientCount), String(messageTemplate || ''), req.user!.id);
  res.status(201).json({ id: Number(ins.lastInsertRowid) });
});

router.post('/nps', (req, res) => {
  const { memberId, score, comment = '' } = req.body as {
    memberId?: number;
    score?: number;
    comment?: string;
  };
  const numScore = Number(score);
  if (Number.isNaN(numScore) || numScore < 0 || numScore > 10) {
    res.status(400).json({ error: 'La calificación NPS debe estar entre 0 y 10.' });
    return;
  }
  const db = getDb();
  const ins = db
    .prepare(`INSERT INTO nps_surveys (gym_id, member_id, score, comment) VALUES (?, ?, ?, ?)`)
    .run(req.gymId!, memberId ?? null, numScore, String(comment));
  res.status(201).json({ id: Number(ins.lastInsertRowid) });
});

export default router;
