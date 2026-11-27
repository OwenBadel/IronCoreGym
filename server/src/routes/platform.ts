import { Router } from 'express';
import { getDb, runInTransaction } from '../db/connection.js';
import {
  DEFAULT_OPENING_HOURS,
  DEFAULT_PAYMENT_METHODS,
  DEFAULT_WHATSAPP_TEMPLATES,
} from '../db/schema.js';
import { createDefaultRolesAndConcepts } from '../db/seed.js';
import {
  generateSignedLicenseKey,
  hashPassword,
  verifySignedLicenseKey,
} from '../lib/crypto.js';
import {
  addDaysISO,
  computeTierDefaults,
  safeJsonParse,
  slugify,
  todayISO,
} from '../lib/helpers.js';
import { requireAuth, requireSuperadmin, logAudit } from '../middleware/auth.js';
import { saveBase64Image } from '../middleware/uploads.js';
import { formatGymRow } from './auth.js';

const router = Router();
router.use(requireAuth, requireSuperadmin);

router.get('/overview', (_req, res) => {
  const db = getDb();
  const today = todayISO();
  const soon = addDaysISO(today, 15);

  const gyms = db
    .prepare(
      `SELECT g.*,
        (SELECT COUNT(*) FROM members m WHERE m.gym_id = g.id) as members_count,
        (SELECT COUNT(*) FROM users u WHERE u.gym_id = g.id) as staff_count,
        (SELECT COALESCE(SUM(s.amount_paid), 0) FROM sales s WHERE s.gym_id = g.id AND s.status != 'VOIDED' AND substr(s.created_at,1,7) = substr(?,1,7)) as gym_month_revenue
       FROM gyms g
       ORDER BY g.created_at DESC`
    )
    .all(today) as Record<string, unknown>[];

  const licenses = db
    .prepare(
      `SELECT l.*, g.name as gym_name
       FROM licenses l
       LEFT JOIN gyms g ON g.id = l.gym_id
       ORDER BY l.issued_at DESC`
    )
    .all() as Record<string, unknown>[];

  const platform = db.prepare('SELECT * FROM platform_settings WHERE id = 1').get() as Record<string, unknown>;

  const activeGyms = gyms.filter((g) => g.is_active && g.license_status === 'ACTIVE').length;
  const trialGyms = gyms.filter((g) => g.license_status === 'TRIAL').length;
  const expiringGyms = gyms.filter(
    (g) => g.license_expires_at && String(g.license_expires_at) >= today && String(g.license_expires_at) <= soon
  ).length;
  const totalMembersAcrossNetwork = gyms.reduce((acc, g) => acc + Number(g.members_count || 0), 0);
  const mrrCop = gyms
    .filter((g) => g.is_active && (g.license_status === 'ACTIVE' || g.license_status === 'TRIAL'))
    .reduce((acc, g) => acc + Number(g.monthly_fee_cop || 0), 0);
  const totalLicenseSales = licenses.reduce((acc, l) => acc + Number(l.price_paid || 0), 0);

  res.json({
    platform: {
      platformName: platform?.platform_name,
      platformTagline: platform?.platform_tagline,
      ownerName: platform?.owner_name,
      ownerEmail: platform?.owner_email,
      supportWhatsapp: platform?.support_whatsapp,
      defaultTrialDays: platform?.default_trial_days,
      plansCatalog: safeJsonParse(platform?.plans_catalog_json as string, []),
    },
    kpis: {
      totalGyms: gyms.length,
      activeGyms,
      trialGyms,
      expiringGyms,
      totalMembersAcrossNetwork,
      mrrCop,
      totalLicenseSales,
      availableLicenses: licenses.filter((l) => l.status === 'ISSUED').length,
    },
    gyms: gyms.map((g) => ({
      ...formatGymRow(g),
      membersCount: Number(g.members_count || 0),
      staffCount: Number(g.staff_count || 0),
      gymMonthRevenue: Number(g.gym_month_revenue || 0),
    })),
    licenses: licenses.map((l) => ({
      id: l.id,
      licenseKey: l.license_key,
      gymId: l.gym_id,
      gymName: l.gym_name || null,
      planTier: l.plan_tier,
      billingCycle: l.billing_cycle,
      pricePaid: l.price_paid,
      maxMembers: l.max_members,
      maxStaff: l.max_staff,
      enabledModules: safeJsonParse<string[]>(l.enabled_modules_json as string, []),
      issuedAt: l.issued_at,
      expiresAt: l.expires_at,
      activatedAt: l.activated_at,
      status: l.status,
      notes: l.notes,
    })),
  });
});

router.put('/settings', (req, res) => {
  const {
    platformName,
    platformTagline,
    ownerName,
    ownerEmail,
    supportWhatsapp,
    defaultTrialDays,
    plansCatalog,
  } = req.body as Record<string, unknown>;

  const db = getDb();
  db.prepare(
    `UPDATE platform_settings
     SET platform_name = COALESCE(?, platform_name),
         platform_tagline = COALESCE(?, platform_tagline),
         owner_name = COALESCE(?, owner_name),
         owner_email = COALESCE(?, owner_email),
         support_whatsapp = COALESCE(?, support_whatsapp),
         default_trial_days = COALESCE(?, default_trial_days),
         plans_catalog_json = COALESCE(?, plans_catalog_json),
         updated_at = datetime('now')
     WHERE id = 1`
  ).run(
    platformName ? String(platformName) : null,
    platformTagline ? String(platformTagline) : null,
    ownerName ? String(ownerName) : null,
    ownerEmail ? String(ownerEmail) : null,
    supportWhatsapp !== undefined ? String(supportWhatsapp) : null,
    defaultTrialDays !== undefined ? Number(defaultTrialDays) : null,
    plansCatalog ? JSON.stringify(plansCatalog) : null
  );
  logAudit(null, req.user, 'UPDATE_PLATFORM_SETTINGS', 'platform_settings', '1');
  res.json({ ok: true });
});

router.post('/gyms', (req, res) => {
  const body = req.body as Record<string, unknown>;
  const name = String(body.name || '').trim();
  const adminUsername = String(body.adminUsername || '').trim();
  const adminPassword = String(body.adminPassword || 'Gym123*');
  const adminFullName = String(body.adminFullName || `Admin ${name}`).trim();
  const tier = (['BARRIO', 'PRO', 'ENTERPRISE'].includes(String(body.licensePlan))
    ? String(body.licensePlan)
    : 'PRO') as 'BARRIO' | 'PRO' | 'ENTERPRISE';
  const cycle = (['TRIAL_14D', 'MENSUAL', 'ANUAL', 'VITALICIA'].includes(String(body.billingCycle))
    ? String(body.billingCycle)
    : 'MENSUAL') as 'TRIAL_14D' | 'MENSUAL' | 'ANUAL' | 'VITALICIA';

  if (!name || !adminUsername) {
    res.status(400).json({ error: 'El nombre del gimnasio y el usuario administrador son obligatorios.' });
    return;
  }

  const db = getDb();
  const existingUser = db.prepare('SELECT id FROM users WHERE lower(username) = lower(?)').get(adminUsername);
  if (existingUser) {
    res.status(409).json({ error: `El usuario "${adminUsername}" ya existe. Elige otro nombre de usuario.` });
    return;
  }

  const baseSlug = slugify(String(body.slug || name));
  let slug = baseSlug;
  let suffix = 2;
  while (db.prepare('SELECT id FROM gyms WHERE slug = ?').get(slug)) {
    slug = `${baseSlug}-${suffix++}`;
  }

  const defaults = computeTierDefaults(tier);
  const today = todayISO();
  const expiresAt =
    cycle === 'VITALICIA'
      ? null
      : cycle === 'TRIAL_14D'
        ? addDaysISO(today, 14)
        : cycle === 'ANUAL'
          ? addDaysISO(today, 365)
          : addDaysISO(today, 30);

  const maxMembers = Number(body.maxMembers || defaults.maxMembers);
  const maxStaff = Number(body.maxStaff || defaults.maxStaff);
  const modules = Array.isArray(body.enabledModules) && body.enabledModules.length > 0
    ? (body.enabledModules as string[])
    : defaults.modules;
  const pricePaid = Number(body.pricePaid ?? (cycle === 'TRIAL_14D' ? 0 : defaults.monthlyFeeCop));
  const licenseKey = generateSignedLicenseKey({ tier, cycle, maxMembers, maxStaff, expiresAt });
  const logoUrl = body.logoUrl ? saveBase64Image(String(body.logoUrl), `gym_${slug}`) : '';

  const result = runInTransaction(db, () => {
    const gRes = db
      .prepare(
        `INSERT INTO gyms (
          slug, name, slogan, nit_tax_id, phone, whatsapp, email, address, city, country,
          logo_url, primary_color, secondary_color, theme_mode, currency_code, currency_symbol,
          locale, day_pass_price, opening_hours_json, payment_methods_json, whatsapp_templates_json,
          license_plan, license_status, license_key, license_expires_at, max_members, max_staff,
          enabled_modules_json, monthly_fee_cop
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        slug,
        name,
        String(body.slogan || 'Entrena sin límites'),
        String(body.nitTaxId || ''),
        String(body.phone || ''),
        String(body.whatsapp || body.phone || ''),
        String(body.email || ''),
        String(body.address || ''),
        String(body.city || 'Bogotá'),
        String(body.country || 'Colombia'),
        logoUrl,
        String(body.primaryColor || '#a3e635'),
        String(body.secondaryColor || '#10b981'),
        String(body.themeMode || 'dark'),
        String(body.currencyCode || 'COP'),
        String(body.currencySymbol || '$'),
        String(body.locale || 'es-CO'),
        Number(body.dayPassPrice || 12000),
        JSON.stringify(DEFAULT_OPENING_HOURS),
        JSON.stringify(DEFAULT_PAYMENT_METHODS),
        JSON.stringify(DEFAULT_WHATSAPP_TEMPLATES),
        tier,
        cycle === 'TRIAL_14D' ? 'TRIAL' : 'ACTIVE',
        licenseKey,
        expiresAt,
        maxMembers,
        maxStaff,
        JSON.stringify(modules),
        Number(body.monthlyFeeCop || defaults.monthlyFeeCop)
      );
    const gymId = Number(gRes.lastInsertRowid);

    db.prepare(
      `INSERT INTO licenses (license_key, gym_id, plan_tier, billing_cycle, price_paid, max_members, max_staff, enabled_modules_json, expires_at, activated_at, status, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), 'ACTIVE', ?)`
    ).run(licenseKey, gymId, tier, cycle, pricePaid, maxMembers, maxStaff, JSON.stringify(modules), expiresAt, `Alta inicial ${name}`);

    const roleIds = createDefaultRolesAndConcepts(db, gymId);

    db.prepare(
      `INSERT INTO users (gym_id, role_id, username, email, password_hash, full_name, phone)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(gymId, roleIds['Administrador'], adminUsername, String(body.email || ''), hashPassword(adminPassword), adminFullName, String(body.phone || ''));

    // Create 2 starter membership plans so the new gym is immediately ready to sell!
    db.prepare(
      `INSERT INTO membership_plans (gym_id, name, description, duration_type, duration_value, price, color, is_featured)
       VALUES (?, 'Mensualidad General', 'Acceso ilimitado por 1 mes.', 'MONTHS', 1, ?, ?, 1)`
    ).run(gymId, Number(body.defaultPlanPrice || 80000), String(body.primaryColor || '#a3e635'));
    db.prepare(
      `INSERT INTO membership_plans (gym_id, name, description, duration_type, duration_value, price, color, is_featured)
       VALUES (?, 'Plan Quincenal', 'Acceso por 2 semanas.', 'WEEKS', 2, ?, '#38bdf8', 0)`
    ).run(gymId, Math.round(Number(body.defaultPlanPrice || 80000) * 0.6));

    return { gymId, licenseKey };
  });

  const created = db.prepare('SELECT * FROM gyms WHERE id = ?').get(result.gymId) as Record<string, unknown>;
  logAudit(result.gymId, req.user, 'CREATE_GYM', 'gym', result.gymId, { name, tier, cycle });
  res.status(201).json({
    gym: formatGymRow(created),
    licenseKey: result.licenseKey,
    credentials: { username: adminUsername, password: adminPassword },
  });
});

router.put('/gyms/:id', (req, res) => {
  const gymId = Number(req.params.id);
  const body = req.body as Record<string, unknown>;
  const db = getDb();
  const existing = db.prepare('SELECT * FROM gyms WHERE id = ?').get(gymId);
  if (!existing) {
    res.status(404).json({ error: 'Gimnasio no encontrado.' });
    return;
  }

  db.prepare(
    `UPDATE gyms SET
       name = COALESCE(?, name),
       city = COALESCE(?, city),
       phone = COALESCE(?, phone),
       license_plan = COALESCE(?, license_plan),
       license_status = COALESCE(?, license_status),
       license_expires_at = ?,
       max_members = COALESCE(?, max_members),
       max_staff = COALESCE(?, max_staff),
       enabled_modules_json = COALESCE(?, enabled_modules_json),
       monthly_fee_cop = COALESCE(?, monthly_fee_cop),
       is_active = COALESCE(?, is_active)
     WHERE id = ?`
  ).run(
    body.name ? String(body.name) : null,
    body.city ? String(body.city) : null,
    body.phone !== undefined ? String(body.phone) : null,
    body.licensePlan ? String(body.licensePlan) : null,
    body.licenseStatus ? String(body.licenseStatus) : null,
    body.licenseExpiresAt !== undefined ? (body.licenseExpiresAt ? String(body.licenseExpiresAt) : null) : (existing as Record<string, unknown>).license_expires_at as string | null,
    body.maxMembers !== undefined ? Number(body.maxMembers) : null,
    body.maxStaff !== undefined ? Number(body.maxStaff) : null,
    Array.isArray(body.enabledModules) ? JSON.stringify(body.enabledModules) : null,
    body.monthlyFeeCop !== undefined ? Number(body.monthlyFeeCop) : null,
    body.isActive !== undefined ? (body.isActive ? 1 : 0) : null,
    gymId
  );

  logAudit(gymId, req.user, 'UPDATE_GYM_LICENSE', 'gym', gymId, body);
  const updated = db.prepare('SELECT * FROM gyms WHERE id = ?').get(gymId) as Record<string, unknown>;
  res.json({ gym: formatGymRow(updated) });
});

router.post('/licenses/generate', (req, res) => {
  const body = req.body as Record<string, unknown>;
  const tier = (['BARRIO', 'PRO', 'ENTERPRISE'].includes(String(body.planTier))
    ? String(body.planTier)
    : 'PRO') as 'BARRIO' | 'PRO' | 'ENTERPRISE';
  const cycle = (['TRIAL_14D', 'MENSUAL', 'ANUAL', 'VITALICIA'].includes(String(body.billingCycle))
    ? String(body.billingCycle)
    : 'MENSUAL') as 'TRIAL_14D' | 'MENSUAL' | 'ANUAL' | 'VITALICIA';

  const defaults = computeTierDefaults(tier);
  const today = todayISO();
  const expiresAt =
    cycle === 'VITALICIA'
      ? null
      : body.customExpiresAt
        ? String(body.customExpiresAt)
        : cycle === 'TRIAL_14D'
          ? addDaysISO(today, 14)
          : cycle === 'ANUAL'
            ? addDaysISO(today, 365)
            : addDaysISO(today, 30);

  const maxMembers = Number(body.maxMembers || defaults.maxMembers);
  const maxStaff = Number(body.maxStaff || defaults.maxStaff);
  const modules = Array.isArray(body.enabledModules) && body.enabledModules.length > 0
    ? (body.enabledModules as string[])
    : defaults.modules;
  const pricePaid = Number(body.pricePaid ?? defaults.monthlyFeeCop);
  const gymId = body.gymId ? Number(body.gymId) : null;
  const notes = String(body.notes || '');

  const licenseKey = generateSignedLicenseKey({ tier, cycle, maxMembers, maxStaff, expiresAt });
  const db = getDb();

  const status = gymId ? 'ACTIVE' : 'ISSUED';
  const activatedAt = gymId ? new Date().toISOString() : null;

  const ins = db
    .prepare(
      `INSERT INTO licenses (license_key, gym_id, plan_tier, billing_cycle, price_paid, max_members, max_staff, enabled_modules_json, expires_at, activated_at, status, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(licenseKey, gymId, tier, cycle, pricePaid, maxMembers, maxStaff, JSON.stringify(modules), expiresAt, activatedAt, status, notes);

  if (gymId) {
    db.prepare(
      `UPDATE gyms SET license_plan = ?, license_status = ?, license_key = ?, license_expires_at = ?,
         max_members = ?, max_staff = ?, enabled_modules_json = ?, is_active = 1
       WHERE id = ?`
    ).run(tier, cycle === 'TRIAL_14D' ? 'TRIAL' : 'ACTIVE', licenseKey, expiresAt, maxMembers, maxStaff, JSON.stringify(modules), gymId);
  }

  logAudit(gymId, req.user, 'GENERATE_LICENSE', 'license', String(ins.lastInsertRowid), { tier, cycle, licenseKey });
  res.status(201).json({
    id: Number(ins.lastInsertRowid),
    licenseKey,
    planTier: tier,
    billingCycle: cycle,
    expiresAt,
    maxMembers,
    maxStaff,
    enabledModules: modules,
    status,
  });
});

router.post('/licenses/:id/revoke', (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const lic = db.prepare('SELECT * FROM licenses WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!lic) {
    res.status(404).json({ error: 'Licencia no encontrada.' });
    return;
  }
  db.prepare(`UPDATE licenses SET status = 'REVOKED' WHERE id = ?`).run(id);
  if (lic.gym_id) {
    db.prepare(`UPDATE gyms SET license_status = 'SUSPENDED' WHERE id = ? AND license_key = ?`).run(lic.gym_id as number, String(lic.license_key));
  }
  logAudit((lic.gym_id as number) || null, req.user, 'REVOKE_LICENSE', 'license', id);
  res.json({ ok: true });
});

router.post('/licenses/verify', (req, res) => {
  const { licenseKey } = req.body as { licenseKey?: string };
  if (!licenseKey) {
    res.status(400).json({ error: 'Ingresa una clave de licencia.' });
    return;
  }
  res.json(verifySignedLicenseKey(licenseKey));
});

export default router;
