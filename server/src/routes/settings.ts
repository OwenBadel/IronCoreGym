import { Router } from 'express';
import { getDb, runInTransaction } from '../db/connection.js';
import { verifySignedLicenseKey } from '../lib/crypto.js';
import { computeTierDefaults, safeJsonParse, slugify } from '../lib/helpers.js';
import {
  requireAuth,
  requireGymContext,
  requirePermission,
  logAudit,
} from '../middleware/auth.js';
import { saveBase64Image } from '../middleware/uploads.js';
import { formatGymRow } from './auth.js';

const router = Router();
router.use(requireAuth, requireGymContext);

router.get('/', (req, res) => {
  const db = getDb();
  const g = db.prepare('SELECT * FROM gyms WHERE id = ?').get(req.gymId!) as Record<string, unknown>;
  const membersCount = (db.prepare('SELECT COUNT(*) as c FROM members WHERE gym_id = ?').get(req.gymId!) as { c: number }).c;
  const staffCount = (db.prepare('SELECT COUNT(*) as c FROM users WHERE gym_id = ?').get(req.gymId!) as { c: number }).c;
  const auditLogs = db
    .prepare('SELECT * FROM audit_logs WHERE gym_id = ? ORDER BY created_at DESC LIMIT 40')
    .all(req.gymId!);

  res.json({
    gym: formatGymRow(g),
    usage: {
      membersCount,
      maxMembers: Number(g.max_members || 500),
      staffCount,
      maxStaff: Number(g.max_staff || 10),
    },
    auditLogs,
  });
});

router.put('/', requirePermission('can_manage_settings'), (req, res) => {
  const body = req.body as Record<string, unknown>;
  const db = getDb();
  const current = db.prepare('SELECT * FROM gyms WHERE id = ?').get(req.gymId!) as Record<string, unknown>;

  let logoUrl = current.logo_url as string;
  if (typeof body.logoUrl === 'string') {
    logoUrl = body.logoUrl.startsWith('data:image/')
      ? saveBase64Image(body.logoUrl, `logo_gym_${req.gymId}`)
      : body.logoUrl;
  }

  let coverUrl = current.cover_url as string;
  if (typeof body.coverUrl === 'string') {
    coverUrl = body.coverUrl.startsWith('data:image/')
      ? saveBase64Image(body.coverUrl, `cover_gym_${req.gymId}`)
      : body.coverUrl;
  }

  let slug = current.slug as string;
  if (typeof body.slug === 'string' && body.slug.trim()) {
    const candidate = slugify(body.slug);
    const conflict = db
      .prepare('SELECT id FROM gyms WHERE slug = ? AND id != ?')
      .get(candidate, req.gymId!);
    if (conflict) {
      res.status(409).json({ error: `El enlace público "${candidate}" ya está en uso.` });
      return;
    }
    slug = candidate;
  }

  db.prepare(
    `UPDATE gyms SET
       slug = ?,
       name = COALESCE(?, name),
       slogan = COALESCE(?, slogan),
       nit_tax_id = COALESCE(?, nit_tax_id),
       phone = COALESCE(?, phone),
       whatsapp = COALESCE(?, whatsapp),
       email = COALESCE(?, email),
       address = COALESCE(?, address),
       city = COALESCE(?, city),
       country = COALESCE(?, country),
       instagram = COALESCE(?, instagram),
       logo_url = ?,
       cover_url = ?,
       primary_color = COALESCE(?, primary_color),
       secondary_color = COALESCE(?, secondary_color),
       theme_mode = COALESCE(?, theme_mode),
       currency_code = COALESCE(?, currency_code),
       currency_symbol = COALESCE(?, currency_symbol),
       locale = COALESCE(?, locale),
       tax_rate = COALESCE(?, tax_rate),
       day_pass_price = COALESCE(?, day_pass_price),
       opening_hours_json = COALESCE(?, opening_hours_json),
       payment_methods_json = COALESCE(?, payment_methods_json),
       receipt_header = COALESCE(?, receipt_header),
       receipt_footer = COALESCE(?, receipt_footer),
       contract_terms = COALESCE(?, contract_terms),
       whatsapp_templates_json = COALESCE(?, whatsapp_templates_json)
     WHERE id = ?`
  ).run(
    slug,
    body.name ? String(body.name) : null,
    body.slogan !== undefined ? String(body.slogan) : null,
    body.nitTaxId !== undefined ? String(body.nitTaxId) : null,
    body.phone !== undefined ? String(body.phone) : null,
    body.whatsapp !== undefined ? String(body.whatsapp) : null,
    body.email !== undefined ? String(body.email) : null,
    body.address !== undefined ? String(body.address) : null,
    body.city !== undefined ? String(body.city) : null,
    body.country !== undefined ? String(body.country) : null,
    body.instagram !== undefined ? String(body.instagram) : null,
    logoUrl,
    coverUrl,
    body.primaryColor ? String(body.primaryColor) : null,
    body.secondaryColor ? String(body.secondaryColor) : null,
    body.themeMode === 'light' || body.themeMode === 'dark' ? String(body.themeMode) : null,
    body.currencyCode ? String(body.currencyCode) : null,
    body.currencySymbol ? String(body.currencySymbol) : null,
    body.locale ? String(body.locale) : null,
    body.taxRate !== undefined ? Number(body.taxRate) : null,
    body.dayPassPrice !== undefined ? Number(body.dayPassPrice) : null,
    Array.isArray(body.openingHours) ? JSON.stringify(body.openingHours) : null,
    Array.isArray(body.paymentMethods) ? JSON.stringify(body.paymentMethods) : null,
    body.receiptHeader !== undefined ? String(body.receiptHeader) : null,
    body.receiptFooter !== undefined ? String(body.receiptFooter) : null,
    body.contractTerms !== undefined ? String(body.contractTerms) : null,
    body.whatsappTemplates && typeof body.whatsappTemplates === 'object'
      ? JSON.stringify(body.whatsappTemplates)
      : null,
    req.gymId!
  );

  logAudit(req.gymId!, req.user, 'UPDATE_GYM_SETTINGS', 'gym', req.gymId!);
  const updated = db.prepare('SELECT * FROM gyms WHERE id = ?').get(req.gymId!) as Record<string, unknown>;
  res.json({ gym: formatGymRow(updated) });
});

/**
 * Activate a signed license key directly from inside any gym!
 * Works both for SaaS keys issued in the Super Admin console AND offline-generated keys!
 */
router.post('/license/activate', requirePermission('can_manage_settings'), (req, res) => {
  const { licenseKey } = req.body as { licenseKey?: string };
  if (!licenseKey || !licenseKey.trim()) {
    res.status(400).json({ error: 'Ingresa una clave de licencia válida.' });
    return;
  }

  const cleanKey = licenseKey.trim().toUpperCase();
  const verification = verifySignedLicenseKey(cleanKey);
  if (!verification.valid || !verification.tier) {
    res.status(400).json({ error: 'Clave de licencia inválida o firma criptográfica alterada.' });
    return;
  }
  if (verification.expired) {
    res.status(400).json({ error: `Esta clave expiró el ${verification.expiresAt}. Solicita una renovación.` });
    return;
  }

  const db = getDb();
  const licRow = db
    .prepare('SELECT * FROM licenses WHERE license_key = ?')
    .get(cleanKey) as Record<string, unknown> | undefined;

  if (licRow) {
    if (licRow.status === 'REVOKED') {
      res.status(403).json({ error: 'Esta licencia fue revocada por el proveedor.' });
      return;
    }
    if (licRow.gym_id && Number(licRow.gym_id) !== req.gymId!) {
      res.status(409).json({ error: 'Esta clave ya fue activada en otro gimnasio.' });
      return;
    }
  }

  const tierDefaults = computeTierDefaults(verification.tier);
  const maxMembers = licRow ? Number(licRow.max_members) : tierDefaults.maxMembers;
  const maxStaff = licRow ? Number(licRow.max_staff) : tierDefaults.maxStaff;
  const modules = licRow
    ? safeJsonParse<string[]>(licRow.enabled_modules_json as string, tierDefaults.modules)
    : tierDefaults.modules;
  const expiresAt = licRow ? (licRow.expires_at as string | null) : verification.expiresAt ?? null;
  const licStatus = verification.cycle === 'TRIAL_14D' ? 'TRIAL' : 'ACTIVE';

  runInTransaction(db, () => {
    if (licRow) {
      db.prepare(
        `UPDATE licenses SET gym_id = ?, activated_at = datetime('now'), status = 'ACTIVE' WHERE id = ?`
      ).run(req.gymId!, licRow.id as number);
    } else {
      // Offline / external signed key — register it automatically
      db.prepare(
        `INSERT INTO licenses (license_key, gym_id, plan_tier, billing_cycle, max_members, max_staff, enabled_modules_json, expires_at, activated_at, status, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), 'ACTIVE', 'Activada mediante clave offline firmada')`
      ).run(
        cleanKey,
        req.gymId!,
        verification.tier!,
        verification.cycle || 'MENSUAL',
        maxMembers,
        maxStaff,
        JSON.stringify(modules),
        expiresAt
      );
    }

    db.prepare(
      `UPDATE gyms SET license_plan = ?, license_status = ?, license_key = ?, license_expires_at = ?,
         max_members = ?, max_staff = ?, enabled_modules_json = ?, is_active = 1
       WHERE id = ?`
    ).run(
      verification.tier!,
      licStatus,
      cleanKey,
      expiresAt,
      maxMembers,
      maxStaff,
      JSON.stringify(modules),
      req.gymId!
    );
  });

  logAudit(req.gymId!, req.user, 'ACTIVATE_LICENSE', 'license', cleanKey, {
    tier: verification.tier,
    expiresAt,
  });

  const updated = db.prepare('SELECT * FROM gyms WHERE id = ?').get(req.gymId!) as Record<string, unknown>;
  res.json({
    ok: true,
    message: `Licencia ${verification.tier} activada con éxito.`,
    gym: formatGymRow(updated),
  });
});

/** Export a complete portable JSON backup of this gym (like Gym Hdeleon backup to Drive/USB!) */
router.get('/backup', requirePermission('can_manage_settings'), (req, res) => {
  const db = getDb();
  const gymId = req.gymId!;
  const backup = {
    exportedAt: new Date().toISOString(),
    version: '1.0',
    gym: db.prepare('SELECT * FROM gyms WHERE id = ?').get(gymId),
    plans: db.prepare('SELECT * FROM membership_plans WHERE gym_id = ?').all(gymId),
    members: db.prepare('SELECT * FROM members WHERE gym_id = ?').all(gymId),
    subscriptions: db.prepare('SELECT * FROM member_subscriptions WHERE gym_id = ?').all(gymId),
    products: db.prepare('SELECT * FROM products WHERE gym_id = ?').all(gymId),
    sales: db.prepare('SELECT * FROM sales WHERE gym_id = ?').all(gymId),
    cashMovements: db.prepare('SELECT * FROM cash_movements WHERE gym_id = ?').all(gymId),
    routines: db.prepare('SELECT * FROM routines WHERE gym_id = ?').all(gymId),
    classes: db.prepare('SELECT * FROM group_classes WHERE gym_id = ?').all(gymId),
    assessments: db.prepare('SELECT * FROM physical_assessments WHERE gym_id = ?').all(gymId),
  };
  logAudit(gymId, req.user, 'EXPORT_BACKUP', 'gym', gymId);
  res.json(backup);
});

export default router;
