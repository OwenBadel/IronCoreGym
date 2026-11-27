import React, { useEffect, useState, useCallback } from 'react';
import { ShieldCheck, Plus, Trash2, Lock } from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { Modal } from '../components/Modal';
import type { RolePermissions } from '../types';

interface StaffUser {
  id: number;
  username: string;
  full_name: string;
  email: string;
  phone: string;
  specialty: string;
  role_id: number;
  role_name: string;
  is_active: number;
}

interface RoleItem {
  id: number;
  name: string;
  description: string;
  isSystem: boolean;
  permissions: RolePermissions;
}

const MODULE_LABELS: Array<{ id: string; label: string }> = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'kiosk', label: 'Control Acceso' },
  { id: 'members', label: 'Socios' },
  { id: 'plans', label: 'Planes' },
  { id: 'pos', label: 'POS' },
  { id: 'inventory', label: 'Inventario' },
  { id: 'cash', label: 'Caja' },
  { id: 'training', label: 'Rutinas' },
  { id: 'classes', label: 'Clases' },
  { id: 'assessments', label: 'Evaluación' },
  { id: 'marketing', label: 'Marketing' },
  { id: 'staff', label: 'Personal' },
  { id: 'reports', label: 'Reportes' },
  { id: 'settings', label: 'Configuración' },
];

const SECURITY_FLAGS: Array<{ key: keyof Omit<RolePermissions, 'modules'>; label: string }> = [
  { key: 'can_delete', label: 'Puede ELIMINAR registros (Anti-robo)' },
  { key: 'can_void_payments', label: 'Puede ANULAR ventas / pagos' },
  { key: 'can_apply_discounts', label: 'Puede aplicar descuentos' },
  { key: 'can_view_financials', label: 'Puede ver reportes financieros' },
  { key: 'can_manage_cash_close', label: 'Puede cerrar caja (Arqueo)' },
  { key: 'can_manage_settings', label: 'Puede editar Marca y Licencia' },
];

export function StaffRolesPage() {
  const { gym, user } = useAuth();
  const { toast } = useTheme();
  const [users, setUsers] = useState<StaffUser[]>([]);
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [showNewUser, setShowNewUser] = useState(false);

  const [uForm, setUForm] = useState({
    fullName: '',
    username: '',
    password: '',
    phone: '',
    specialty: '',
    roleId: '',
  });

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ users: StaffUser[]; roles: RoleItem[] }>('/api/staff');
      setUsers(res.users);
      setRoles(res.roles);
      if (res.roles[0] && !uForm.roleId) {
        setUForm((f) => ({ ...f, roleId: String(res.roles[0].id) }));
      }
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }, [toast, uForm.roleId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/staff/users', { method: 'POST', body: { ...uForm, roleId: Number(uForm.roleId) } });
      toast('Usuario de staff creado');
      setShowNewUser(false);
      setUForm({ fullName: '', username: '', password: '', phone: '', specialty: '', roleId: roles[0] ? String(roles[0].id) : '' });
      load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const toggleRoleFlag = async (role: RoleItem, key: keyof Omit<RolePermissions, 'modules'>) => {
    const nextPerms: RolePermissions = {
      ...role.permissions,
      [key]: !role.permissions[key],
    };
    try {
      await apiFetch(`/api/staff/roles/${role.id}`, { method: 'PUT', body: { permissions: nextPerms } });
      toast(`Permiso "${key}" actualizado en rol ${role.name}`);
      load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const toggleRoleModule = async (role: RoleItem, mod: string) => {
    const curr = role.permissions.modules || [];
    const nextMods = curr.includes(mod) ? curr.filter((m) => m !== mod) : [...curr, mod];
    try {
      await apiFetch(`/api/staff/roles/${role.id}`, {
        method: 'PUT',
        body: { permissions: { ...role.permissions, modules: nextMods } },
      });
      toast(`Módulos actualizados en rol ${role.name}`);
      load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <ShieldCheck className="w-6 h-6" style={{ color: gym?.primaryColor }} />
            Personal y Control de Roles Anti-Robo (RBAC)
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Controla exactamente qué módulos ve cada empleado y bloquea borrado/anulación de pagos para proteger tu caja.
          </p>
        </div>
        <button onClick={() => setShowNewUser(true)} className="btn-primary px-4 py-2 text-xs flex items-center gap-1.5 cursor-pointer">
          <Plus className="w-4 h-4" />
          Nuevo Empleado
        </button>
      </div>

      {/* Staff List */}
      <div className="card overflow-hidden">
        <div className="px-5 py-3 border-b border-[var(--border-subtle)] font-display font-bold text-sm">
          Equipo de Trabajo ({users.length} / {gym?.maxStaff})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[var(--bg-surface-2)] text-[var(--text-secondary)] uppercase text-[11px]">
              <tr>
                <th className="text-left px-4 py-3">Nombre</th>
                <th className="text-left px-4 py-3">Usuario</th>
                <th className="text-left px-4 py-3">Rol</th>
                <th className="text-left px-4 py-3">Especialidad / Teléfono</th>
                <th className="text-right px-4 py-3">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-3 font-bold">{u.full_name}</td>
                  <td className="px-4 py-3 font-mono">{u.username}</td>
                  <td className="px-4 py-3">
                    <span className="px-2 py-0.5 rounded bg-white/10 font-semibold">{u.role_name}</span>
                  </td>
                  <td className="px-4 py-3 text-[var(--text-secondary)]">{u.specialty || '—'} · {u.phone || '—'}</td>
                  <td className="px-4 py-3 text-right">
                    {(user?.isSuperadmin || user?.permissions.can_delete) && u.id !== user?.id && (
                      <button
                        onClick={async () => {
                          if (!confirm(`¿Eliminar a ${u.full_name}?`)) return;
                          await apiFetch(`/api/staff/users/${u.id}`, { method: 'DELETE' });
                          load();
                        }}
                        className="p-1.5 text-red-400 hover:bg-red-500/15 rounded cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Dynamic Roles Matrix */}
      <div className="space-y-3">
        <h2 className="font-display font-bold text-base flex items-center gap-2">
          <Lock className="w-4 h-4 text-amber-400" />
          Matriz de Permisos por Rol (Editable en Vivo)
        </h2>
        <div className="grid md:grid-cols-2 gap-4">
          {roles.map((r) => (
            <div key={r.id} className="card p-5 space-y-4">
              <div>
                <h3 className="font-display font-bold text-base">{r.name}</h3>
                <p className="text-xs text-[var(--text-muted)]">{r.description}</p>
              </div>

              <div>
                <div className="text-[11px] font-bold uppercase text-amber-400 mb-2">Permisos Críticos Anti-Robo</div>
                <div className="space-y-1.5">
                  {SECURITY_FLAGS.map((sf) => (
                    <label key={sf.key} className="flex items-center justify-between text-xs p-2 rounded-lg bg-[var(--bg-surface-2)] cursor-pointer">
                      <span>{sf.label}</span>
                      <input
                        type="checkbox"
                        checked={Boolean(r.permissions?.[sf.key])}
                        onChange={() => toggleRoleFlag(r, sf.key)}
                        className="w-4 h-4 accent-lime-400"
                      />
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-bold uppercase text-[var(--text-muted)] mb-2">Módulos Visibles</div>
                <div className="flex flex-wrap gap-1.5">
                  {MODULE_LABELS.map((m) => {
                    const active = (r.permissions?.modules || []).includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => toggleRoleModule(r, m.id)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                          active ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35' : 'bg-[var(--bg-surface-2)] text-[var(--text-muted)]'
                        }`}
                      >
                        {active ? '✓ ' : ''}
                        {m.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <Modal open={showNewUser} onClose={() => setShowNewUser(false)} title="Crear Usuario de Personal" size="sm">
        <form onSubmit={handleCreateUser} className="space-y-3">
          <input required className="input-field" placeholder="Nombre completo" value={uForm.fullName} onChange={(e) => setUForm({ ...uForm, fullName: e.target.value })} />
          <input required className="input-field" placeholder="Nombre de usuario (login)" value={uForm.username} onChange={(e) => setUForm({ ...uForm, username: e.target.value })} />
          <input required type="password" minLength={6} className="input-field" placeholder="Contraseña (mín. 6 caracteres)" value={uForm.password} onChange={(e) => setUForm({ ...uForm, password: e.target.value })} />
          <select className="input-field" value={uForm.roleId} onChange={(e) => setUForm({ ...uForm, roleId: e.target.value })}>
            {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
          <input className="input-field" placeholder="Teléfono" value={uForm.phone} onChange={(e) => setUForm({ ...uForm, phone: e.target.value })} />
          <input className="input-field" placeholder="Especialidad (ej. Coach Funcional)" value={uForm.specialty} onChange={(e) => setUForm({ ...uForm, specialty: e.target.value })} />
          <button type="submit" className="btn-primary w-full py-2.5 text-sm cursor-pointer">Crear Usuario</button>
        </form>
      </Modal>
    </div>
  );
}
