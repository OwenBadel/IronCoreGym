import type { Request, Response, NextFunction } from 'express';
import { getDb } from '../db/connection.js';
import { verifyToken } from '../lib/crypto.js';
import { safeJsonParse, todayISO } from '../lib/helpers.js';

export interface RolePermissions {
  modules: string[];
  can_delete: boolean;
  can_void_payments: boolean;
  can_apply_discounts: boolean;
  can_view_financials: boolean;
  can_manage_settings: boolean;
  can_manage_cash_close: boolean;
}

export interface AuthUser {
  id: number;
  username: string;
  fullName: string;
  email: string;
  isSuperadmin: boolean;
  homeGymId: number | null;
  activeGymId: number | null;
  roleName: string;
  permissions: RolePermissions;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      gymId?: number;
    }
  }
}

const FULL_PERMISSIONS: RolePermissions = {
  modules: [
    'dashboard',
    'kiosk',
    'members',
    'plans',
    'pos',
    'inventory',
    'cash',
    'training',
    'classes',
    'assessments',
    'marketing',
    'staff',
    'reports',
    'settings',
    'portal',
  ],
  can_delete: true,
  can_void_payments: true,
  can_apply_discounts: true,
  can_view_financials: true,
  can_manage_settings: true,
  can_manage_cash_close: true,
};

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sesión requerida. Inicia sesión para continuar.' });
    return;
  }
  const token = authHeader.slice(7);
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Token inválido o expirado.' });
    return;
  }

  const db = getDb();
  const row = db
    .prepare(
      `SELECT u.id, u.username, u.full_name, u.email, u.gym_id, u.is_superadmin, u.is_active,
              r.name as role_name, r.permissions_json
       FROM users u
       LEFT JOIN roles r ON r.id = u.role_id
       WHERE u.id = ?`
    )
    .get(payload.sub) as
    | {
        id: number;
        username: string;
        full_name: string;
        email: string;
        gym_id: number | null;
        is_superadmin: number;
        is_active: number;
        role_name: string | null;
        permissions_json: string | null;
      }
    | undefined;

  if (!row || !row.is_active) {
    res.status(401).json({ error: 'Usuario inactivo o inexistente.' });
    return;
  }

  const isSuperadmin = Boolean(row.is_superadmin);
  let activeGymId: number | null = row.gym_id;

  // Superadmin can impersonate / administer any gym via X-Gym-Id header
  if (isSuperadmin) {
    const headerGym = req.headers['x-gym-id'];
    if (headerGym && !Number.isNaN(Number(headerGym))) {
      activeGymId = Number(headerGym);
    }
  }

  const permissions = isSuperadmin
    ? FULL_PERMISSIONS
    : safeJsonParse<RolePermissions>(row.permissions_json, {
        modules: ['dashboard'],
        can_delete: false,
        can_void_payments: false,
        can_apply_discounts: false,
        can_view_financials: false,
        can_manage_settings: false,
        can_manage_cash_close: false,
      });

  req.user = {
    id: row.id,
    username: row.username,
    fullName: row.full_name,
    email: row.email,
    isSuperadmin,
    homeGymId: row.gym_id,
    activeGymId,
    roleName: isSuperadmin ? 'Super Admin (Plataforma)' : row.role_name || 'Staff',
    permissions,
  };
  if (activeGymId !== null) {
    req.gymId = activeGymId;
  }
  next();
}

export function requireSuperadmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.user?.isSuperadmin) {
    res.status(403).json({ error: 'Solo el Dueño de la Plataforma (Super Admin) puede acceder.' });
    return;
  }
  next();
}

export function requireGymContext(req: Request, res: Response, next: NextFunction): void {
  if (!req.gymId) {
    res.status(400).json({ error: 'Selecciona un gimnasio activo para realizar esta operación.' });
    return;
  }
  const db = getDb();
  const gym = db
    .prepare('SELECT id, is_active, license_status, license_expires_at FROM gyms WHERE id = ?')
    .get(req.gymId) as
    | { id: number; is_active: number; license_status: string; license_expires_at: string | null }
    | undefined;
  if (!gym) {
    res.status(404).json({ error: 'Gimnasio no encontrado.' });
    return;
  }
  // Allow settings/license activation even if expired, and allow superadmin always
  const isLicenseEndpoint = req.originalUrl.includes('/api/settings');
  if (!req.user?.isSuperadmin && !isLicenseEndpoint) {
    if (!gym.is_active || gym.license_status === 'SUSPENDED') {
      res.status(403).json({
        error: 'Licencia suspendida. Contacta al administrador de la plataforma o activa una nueva clave en Configuración.',
        code: 'LICENSE_SUSPENDED',
      });
      return;
    }
    if (gym.license_expires_at && gym.license_expires_at < todayISO()) {
      res.status(403).json({
        error: 'Tu licencia ha vencido. Activa una clave de renovación en Configuración → Licencia.',
        code: 'LICENSE_EXPIRED',
      });
      return;
    }
  }
  next();
}

export function requirePermission(
  check: keyof Omit<RolePermissions, 'modules'> | { module: string }
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'No autenticado.' });
      return;
    }
    if (req.user.isSuperadmin) {
      next();
      return;
    }
    if (typeof check === 'string') {
      if (!req.user.permissions[check]) {
        res.status(403).json({
          error: `Permiso denegado (${check}). Solicita autorización al administrador del gimnasio.`,
        });
        return;
      }
    } else if (!req.user.permissions.modules.includes(check.module)) {
      res.status(403).json({
        error: `Tu rol (${req.user.roleName}) no tiene acceso al módulo ${check.module}.`,
      });
      return;
    }
    next();
  };
}

export function logAudit(
  gymId: number | null,
  user: AuthUser | undefined,
  action: string,
  entity: string,
  entityId: string | number = '',
  details: Record<string, unknown> = {}
): void {
  try {
    const db = getDb();
    db.prepare(
      `INSERT INTO audit_logs (gym_id, user_id, user_name, action, entity, entity_id, details_json)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      gymId,
      user?.id ?? null,
      user?.fullName ?? 'Sistema',
      action,
      entity,
      String(entityId),
      JSON.stringify(details)
    );
  } catch {
    // non-fatal
  }
}
