import { Router } from 'express';
import { getDb } from '../db/connection.js';
import { verifyPassword, hashPassword, signToken } from '../lib/crypto.js';
import { safeJsonParse, nowLocalSQLite } from '../lib/helpers.js';
import { requireAuth, logAudit } from '../middleware/auth.js';

const router = Router();

export function formatGymRow(g: Record<string, unknown>) {
  return {
    id: g.id,
    slug: g.slug,
    name: g.name,
    slogan: g.slogan,
    nitTaxId: g.nit_tax_id,
    phone: g.phone,
    whatsapp: g.whatsapp,
    email: g.email,
    address: g.address,
    city: g.city,
    country: g.country,
    instagram: g.instagram,
    logoUrl: g.logo_url,
    coverUrl: g.cover_url,
    primaryColor: g.primary_color,
    secondaryColor: g.secondary_color,
    themeMode: g.theme_mode,
    currencyCode: g.currency_code,
    currencySymbol: g.currency_symbol,
    locale: g.locale,
    taxRate: g.tax_rate,
    dayPassPrice: g.day_pass_price,
    openingHours: safeJsonParse(g.opening_hours_json as string, []),
    paymentMethods: safeJsonParse(g.payment_methods_json as string, []),
    receiptHeader: g.receipt_header,
    receiptFooter: g.receipt_footer,
    contractTerms: g.contract_terms,
    whatsappTemplates: safeJsonParse(g.whatsapp_templates_json as string, {}),
    licensePlan: g.license_plan,
    licenseStatus: g.license_status,
    licenseKey: g.license_key,
    licenseExpiresAt: g.license_expires_at,
    maxMembers: g.max_members,
    maxStaff: g.max_staff,
    enabledModules: safeJsonParse<string[]>(g.enabled_modules_json as string, []),
    monthlyFeeCop: g.monthly_fee_cop,
    isActive: Boolean(g.is_active),
    createdAt: g.created_at,
  };
}

router.get('/platform-branding', (_req, res) => {
  const db = getDb();
  const p = db.prepare('SELECT * FROM platform_settings WHERE id = 1').get() as Record<string, unknown> | undefined;
  res.json({
    platformName: p?.platform_name ?? 'IronCore GymOS',
    platformTagline: p?.platform_tagline ?? 'Sistema Multi-Gimnasio White-Label',
    supportWhatsapp: p?.support_whatsapp ?? '',
    plansCatalog: safeJsonParse(p?.plans_catalog_json as string, []),
  });
});

router.post('/login', (req, res) => {
  const { username, password } = req.body as { username?: string; password?: string };
  if (!username || !password) {
    res.status(400).json({ error: 'Ingresa tu usuario y contraseña.' });
    return;
  }

  const db = getDb();
  const user = db
    .prepare(
      `SELECT u.*, r.name as role_name, r.permissions_json
       FROM users u
       LEFT JOIN roles r ON r.id = u.role_id
       WHERE lower(u.username) = lower(?) OR lower(u.email) = lower(?)`
    )
    .get(username.trim(), username.trim()) as Record<string, unknown> | undefined;

  if (!user || !user.is_active || !verifyPassword(password, String(user.password_hash))) {
    res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
    return;
  }

  db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(nowLocalSQLite(), user.id as number);

  const isSuperadmin = Boolean(user.is_superadmin);
  const gymId = (user.gym_id as number | null) ?? null;

  const token = signToken({
    sub: user.id as number,
    username: String(user.username),
    gymId,
    isSuperadmin,
  });

  let activeGym = null;
  if (gymId) {
    const gRow = db.prepare('SELECT * FROM gyms WHERE id = ?').get(gymId) as Record<string, unknown> | undefined;
    if (gRow) activeGym = formatGymRow(gRow);
  }

  const gyms = isSuperadmin
    ? (db.prepare('SELECT id, slug, name, city, primary_color, license_plan, license_status, logo_url FROM gyms ORDER BY id ASC').all() as Record<string, unknown>[]).map((g) => ({
        id: g.id,
        slug: g.slug,
        name: g.name,
        city: g.city,
        primaryColor: g.primary_color,
        licensePlan: g.license_plan,
        licenseStatus: g.license_status,
        logoUrl: g.logo_url,
      }))
    : [];

  logAudit(gymId, {
    id: user.id as number,
    username: String(user.username),
    fullName: String(user.full_name),
    email: String(user.email || ''),
    isSuperadmin,
    homeGymId: gymId,
    activeGymId: gymId,
    roleName: isSuperadmin ? 'Super Admin' : String(user.role_name || 'Staff'),
    permissions: safeJsonParse(user.permissions_json as string, {
      modules: [],
      can_delete: false,
      can_void_payments: false,
      can_apply_discounts: false,
      can_view_financials: false,
      can_manage_settings: false,
      can_manage_cash_close: false,
    }),
  }, 'LOGIN', 'user', String(user.id));

  res.json({
    token,
    user: {
      id: user.id,
      username: user.username,
      fullName: user.full_name,
      email: user.email,
      isSuperadmin,
      gymId,
      roleName: isSuperadmin ? 'Super Admin (Plataforma)' : user.role_name || 'Staff',
      permissions: isSuperadmin
        ? {
            modules: [
              'dashboard', 'kiosk', 'members', 'plans', 'pos', 'inventory', 'cash',
              'training', 'classes', 'assessments', 'marketing', 'staff', 'reports', 'settings', 'portal',
            ],
            can_delete: true,
            can_void_payments: true,
            can_apply_discounts: true,
            can_view_financials: true,
            can_manage_settings: true,
            can_manage_cash_close: true,
          }
        : safeJsonParse(user.permissions_json as string, {}),
    },
    gym: activeGym,
    gyms,
  });
});

router.get('/me', requireAuth, (req, res) => {
  const db = getDb();
  let activeGym = null;
  if (req.gymId) {
    const gRow = db.prepare('SELECT * FROM gyms WHERE id = ?').get(req.gymId) as Record<string, unknown> | undefined;
    if (gRow) activeGym = formatGymRow(gRow);
  }
  const gyms = req.user!.isSuperadmin
    ? (db.prepare('SELECT id, slug, name, city, primary_color, license_plan, license_status, logo_url FROM gyms ORDER BY id ASC').all() as Record<string, unknown>[]).map((g) => ({
        id: g.id,
        slug: g.slug,
        name: g.name,
        city: g.city,
        primaryColor: g.primary_color,
        licensePlan: g.license_plan,
        licenseStatus: g.license_status,
        logoUrl: g.logo_url,
      }))
    : [];
  res.json({
    user: {
      id: req.user!.id,
      username: req.user!.username,
      fullName: req.user!.fullName,
      email: req.user!.email,
      isSuperadmin: req.user!.isSuperadmin,
      gymId: req.user!.activeGymId,
      roleName: req.user!.roleName,
      permissions: req.user!.permissions,
    },
    gym: activeGym,
    gyms,
  });
});

router.put('/password', requireAuth, (req, res) => {
  const { currentPassword, newPassword } = req.body as { currentPassword?: string; newPassword?: string };
  if (!currentPassword || !newPassword || newPassword.length < 6) {
    res.status(400).json({ error: 'La nueva contraseña debe tener al menos 6 caracteres.' });
    return;
  }
  const db = getDb();
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user!.id) as { password_hash: string };
  if (!verifyPassword(currentPassword, row.password_hash)) {
    res.status(400).json({ error: 'La contraseña actual no coincide.' });
    return;
  }
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), req.user!.id);
  res.json({ ok: true, message: 'Contraseña actualizada correctamente.' });
});

export default router;
