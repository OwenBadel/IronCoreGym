import { Router } from 'express';
import { getDb } from '../db/connection.js';
import { hashPassword } from '../lib/crypto.js';
import { safeJsonParse } from '../lib/helpers.js';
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
  const users = db
    .prepare(
      `SELECT u.id, u.username, u.email, u.full_name, u.phone, u.specialty, u.role_id, u.is_active, u.last_login_at, u.created_at,
              r.name as role_name
       FROM users u
       LEFT JOIN roles r ON r.id = u.role_id
       WHERE u.gym_id = ?
       ORDER BY u.id ASC`
    )
    .all(req.gymId!);

  const roles = db
    .prepare('SELECT * FROM roles WHERE gym_id = ? ORDER BY is_system DESC, name ASC')
    .all(req.gymId!) as Record<string, unknown>[];

  res.json({
    users,
    roles: roles.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      isSystem: Boolean(r.is_system),
      permissions: safeJsonParse(r.permissions_json as string, {}),
    })),
  });
});

router.post('/users', requirePermission({ module: 'staff' }), (req, res) => {
  const b = req.body as Record<string, unknown>;
  const username = String(b.username || '').trim();
  const password = String(b.password || '');
  const fullName = String(b.fullName || '').trim();
  const roleId = Number(b.roleId);

  if (!username || !password || password.length < 6 || !fullName || !roleId) {
    res.status(400).json({ error: 'Usuario, contraseña (mín. 6 caracteres), nombre completo y rol son obligatorios.' });
    return;
  }

  const db = getDb();
  const gym = db.prepare('SELECT max_staff FROM gyms WHERE id = ?').get(req.gymId!) as { max_staff: number };
  const staffCount = (db.prepare('SELECT COUNT(*) as c FROM users WHERE gym_id = ?').get(req.gymId!) as { c: number }).c;
  if (staffCount >= gym.max_staff) {
    res.status(403).json({
      error: `Alcanzaste el límite de ${gym.max_staff} usuarios de tu licencia.`,
    });
    return;
  }

  const exists = db.prepare('SELECT id FROM users WHERE lower(username) = lower(?)').get(username);
  if (exists) {
    res.status(409).json({ error: `El nombre de usuario "${username}" ya está ocupado.` });
    return;
  }

  const ins = db
    .prepare(
      `INSERT INTO users (gym_id, role_id, username, email, password_hash, full_name, phone, specialty)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      req.gymId!,
      roleId,
      username,
      String(b.email || ''),
      hashPassword(password),
      fullName,
      String(b.phone || ''),
      String(b.specialty || '')
    );

  logAudit(req.gymId!, req.user, 'CREATE_STAFF', 'user', String(ins.lastInsertRowid), { username, roleId });
  res.status(201).json({ id: Number(ins.lastInsertRowid) });
});

router.put('/users/:id', requirePermission({ module: 'staff' }), (req, res) => {
  const id = Number(req.params.id);
  const b = req.body as Record<string, unknown>;
  const db = getDb();

  db.prepare(
    `UPDATE users SET
       full_name = COALESCE(?, full_name),
       email = COALESCE(?, email),
       phone = COALESCE(?, phone),
       specialty = COALESCE(?, specialty),
       role_id = COALESCE(?, role_id),
       is_active = COALESCE(?, is_active)
     WHERE id = ? AND gym_id = ?`
  ).run(
    b.fullName ? String(b.fullName) : null,
    b.email !== undefined ? String(b.email) : null,
    b.phone !== undefined ? String(b.phone) : null,
    b.specialty !== undefined ? String(b.specialty) : null,
    b.roleId ? Number(b.roleId) : null,
    b.isActive !== undefined ? (b.isActive ? 1 : 0) : null,
    id,
    req.gymId!
  );

  if (b.newPassword && String(b.newPassword).length >= 6) {
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ? AND gym_id = ?').run(
      hashPassword(String(b.newPassword)),
      id,
      req.gymId!
    );
  }

  res.json({ ok: true });
});

router.delete('/users/:id', requirePermission('can_delete'), (req, res) => {
  const id = Number(req.params.id);
  if (id === req.user!.id) {
    res.status(400).json({ error: 'No puedes eliminar tu propio usuario activo.' });
    return;
  }
  const db = getDb();
  db.prepare('DELETE FROM users WHERE id = ? AND gym_id = ?').run(id, req.gymId!);
  logAudit(req.gymId!, req.user, 'DELETE_STAFF', 'user', id);
  res.json({ ok: true });
});

router.post('/roles', requirePermission({ module: 'staff' }), (req, res) => {
  const { name, description = '', permissions } = req.body as {
    name?: string;
    description?: string;
    permissions?: Record<string, unknown>;
  };
  if (!name || !name.trim()) {
    res.status(400).json({ error: 'El nombre del rol es obligatorio.' });
    return;
  }
  const db = getDb();
  try {
    const ins = db
      .prepare(
        `INSERT INTO roles (gym_id, name, description, is_system, permissions_json)
         VALUES (?, ?, ?, 0, ?)`
      )
      .run(req.gymId!, name.trim(), String(description), JSON.stringify(permissions || {}));
    logAudit(req.gymId!, req.user, 'CREATE_ROLE', 'role', String(ins.lastInsertRowid), { name });
    res.status(201).json({ id: Number(ins.lastInsertRowid) });
  } catch {
    res.status(409).json({ error: 'Ya existe un rol con ese nombre.' });
  }
});

router.put('/roles/:id', requirePermission({ module: 'staff' }), (req, res) => {
  const id = Number(req.params.id);
  const { name, description, permissions } = req.body as {
    name?: string;
    description?: string;
    permissions?: Record<string, unknown>;
  };
  const db = getDb();
  db.prepare(
    `UPDATE roles SET
       name = COALESCE(?, name),
       description = COALESCE(?, description),
       permissions_json = COALESCE(?, permissions_json)
     WHERE id = ? AND gym_id = ?`
  ).run(
    name ? name.trim() : null,
    description !== undefined ? String(description) : null,
    permissions ? JSON.stringify(permissions) : null,
    id,
    req.gymId!
  );
  logAudit(req.gymId!, req.user, 'UPDATE_ROLE', 'role', id, { permissions });
  res.json({ ok: true });
});

router.delete('/roles/:id', requirePermission('can_delete'), (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const role = db.prepare('SELECT is_system FROM roles WHERE id = ? AND gym_id = ?').get(id, req.gymId!) as { is_system: number } | undefined;
  if (!role) {
    res.status(404).json({ error: 'Rol no encontrado.' });
    return;
  }
  if (role.is_system) {
    res.status(400).json({ error: 'Los roles base del sistema no se pueden eliminar (pero sí puedes editar sus permisos).' });
    return;
  }
  db.prepare('DELETE FROM roles WHERE id = ? AND gym_id = ?').run(id, req.gymId!);
  res.json({ ok: true });
});

export default router;
