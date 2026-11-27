import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Crown,
  Building2,
  KeyRound,
  Plus,
  Users,
  DollarSign,
  ExternalLink,
  LogIn,
  Copy,
  ShieldAlert,
  CheckCircle2,
  Ban,
  Settings2,
  Sparkles,
} from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { Modal } from '../components/Modal';
import { formatDateShort, formatMoney } from '../utils/format';
import type { GymConfig } from '../types';

interface LicenseItem {
  id: number;
  licenseKey: string;
  gymId: number | null;
  gymName: string | null;
  planTier: 'BARRIO' | 'PRO' | 'ENTERPRISE';
  billingCycle: string;
  pricePaid: number;
  maxMembers: number;
  maxStaff: number;
  enabledModules: string[];
  issuedAt: string;
  expiresAt: string | null;
  activatedAt: string | null;
  status: string;
  notes: string;
}

interface PlatformOverview {
  platform: {
    platformName: string;
    platformTagline: string;
    ownerName: string;
    ownerEmail: string;
    supportWhatsapp: string;
    defaultTrialDays: number;
  };
  kpis: {
    totalGyms: number;
    activeGyms: number;
    trialGyms: number;
    expiringGyms: number;
    totalMembersAcrossNetwork: number;
    mrrCop: number;
    totalLicenseSales: number;
    availableLicenses: number;
  };
  gyms: GymConfig[];
  licenses: LicenseItem[];
}

const COLOR_PRESETS = ['#a3e635', '#f97316', '#38bdf8', '#10b981', '#ec4899', '#8b5cf6', '#ef4444'];

export function SuperAdminPage() {
  const { switchGym, refreshSession } = useAuth();
  const { toast } = useTheme();
  const navigate = useNavigate();

  const [data, setData] = useState<PlatformOverview | null>(null);
  const [tab, setTab] = useState<'gyms' | 'licenses' | 'platform'>('gyms');
  const [showNewGym, setShowNewGym] = useState(false);
  const [showGenLicense, setShowGenLicense] = useState(false);
  const [createdBanner, setCreatedBanner] = useState<{
    gymName: string;
    licenseKey: string;
    username: string;
    password: string;
  } | null>(null);

  const [gymForm, setGymForm] = useState({
    name: '',
    city: 'Bogotá',
    phone: '',
    adminFullName: '',
    adminUsername: '',
    adminPassword: 'Gym123*',
    licensePlan: 'BARRIO',
    billingCycle: 'MENSUAL',
    primaryColor: '#f97316',
    currencyCode: 'COP',
    currencySymbol: '$',
    defaultPlanPrice: 75000,
    dayPassPrice: 12000,
    pricePaid: 79000,
  });

  const [licForm, setLicForm] = useState({
    gymId: '',
    planTier: 'PRO',
    billingCycle: 'ANUAL',
    pricePaid: 1490000,
    notes: '',
  });

  const [platformForm, setPlatformForm] = useState({
    platformName: '',
    platformTagline: '',
    ownerName: '',
    ownerEmail: '',
    supportWhatsapp: '',
    defaultTrialDays: 14,
  });

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<PlatformOverview>('/api/platform/overview');
      setData(res);
      setPlatformForm({
        platformName: res.platform.platformName || 'IronCore GymOS',
        platformTagline: res.platform.platformTagline || '',
        ownerName: res.platform.ownerName || '',
        ownerEmail: res.platform.ownerEmail || '',
        supportWhatsapp: res.platform.supportWhatsapp || '',
        defaultTrialDays: res.platform.defaultTrialDays || 14,
      });
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreateGym = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{
        gym: GymConfig;
        licenseKey: string;
        credentials: { username: string; password: string };
      }>('/api/platform/gyms', {
        method: 'POST',
        body: gymForm,
      });
      toast(`Gimnasio "${res.gym.name}" aprovisionado con licencia activa`);
      setCreatedBanner({
        gymName: res.gym.name,
        licenseKey: res.licenseKey,
        username: res.credentials.username,
        password: res.credentials.password,
      });
      setShowNewGym(false);
      setGymForm({ ...gymForm, name: '', adminFullName: '', adminUsername: '', phone: '' });
      await load();
      await refreshSession(null);
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleGenerateLicense = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ licenseKey: string }>('/api/platform/licenses/generate', {
        method: 'POST',
        body: {
          ...licForm,
          gymId: licForm.gymId ? Number(licForm.gymId) : null,
        },
      });
      navigator.clipboard?.writeText(res.licenseKey);
      toast(`Clave firmada generada y copiada: ${res.licenseKey}`);
      setShowGenLicense(false);
      await load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const toggleGymStatus = async (g: GymConfig) => {
    const nextStatus = g.licenseStatus === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED';
    try {
      await apiFetch(`/api/platform/gyms/${g.id}`, {
        method: 'PUT',
        body: { licenseStatus: nextStatus, isActive: nextStatus === 'ACTIVE' },
      });
      toast(nextStatus === 'ACTIVE' ? `${g.name} reactivado` : `${g.name} suspendido`);
      await load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const revokeLicense = async (id: number) => {
    try {
      await apiFetch(`/api/platform/licenses/${id}/revoke`, { method: 'POST' });
      toast('Licencia revocada');
      await load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const savePlatformSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/platform/settings', { method: 'PUT', body: platformForm });
      toast('Configuración de tu plataforma guardada');
      await load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  if (!data) {
    return <div className="p-8 text-center text-[var(--text-muted)]">Cargando consola de plataforma...</div>;
  }

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-400 mb-1">
            <Crown className="w-4 h-4" />
            Consola del Dueño del Software · Multi-Gimnasio & Licencias
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold">
            {data.platform.platformName}
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Crea gimnasios clientes en 30 segundos, vende licencias firmadas (mensual, anual o vitalicia) y personaliza sin tocar código.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => setShowGenLicense(true)}
            className="btn-secondary px-4 py-2.5 text-sm flex items-center gap-2 cursor-pointer"
          >
            <KeyRound className="w-4 h-4 text-amber-400" />
            Generar Clave de Licencia
          </button>
          <button
            onClick={() => setShowNewGym(true)}
            className="btn-primary px-4 py-2.5 text-sm flex items-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Nuevo Gimnasio Cliente
          </button>
        </div>
      </div>

      {/* Created Gym Credentials Banner */}
      {createdBanner && (
        <div className="card p-4 border-lime-400/40 bg-lime-400/10 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 font-bold text-lime-300 text-sm">
              <Sparkles className="w-4 h-4" />
              ¡Gimnasio "{createdBanner.gymName}" listo para entregar al cliente!
            </div>
            <div className="text-xs text-[var(--text-secondary)] flex flex-wrap gap-x-4 gap-y-1">
              <span>Usuario Admin: <strong className="text-white">{createdBanner.username}</strong></span>
              <span>Clave: <strong className="text-white">{createdBanner.password}</strong></span>
              <span>Licencia: <code className="font-mono text-lime-300 font-bold">{createdBanner.licenseKey}</code></span>
            </div>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => {
                navigator.clipboard?.writeText(
                  `Acceso ${createdBanner.gymName}\nUsuario: ${createdBanner.username}\nContraseña: ${createdBanner.password}\nLicencia: ${createdBanner.licenseKey}`
                );
                toast('Credenciales copiadas para enviar al cliente');
              }}
              className="btn-primary px-3 py-1.5 text-xs flex items-center gap-1 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              Copiar Entrega
            </button>
            <button onClick={() => setCreatedBanner(null)} className="btn-secondary px-3 py-1.5 text-xs cursor-pointer">
              Cerrar
            </button>
          </div>
        </div>
      )}

      {/* Platform KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card p-4">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span>Gimnasios Activos</span>
            <Building2 className="w-4 h-4 text-lime-400" />
          </div>
          <div className="font-display text-3xl font-bold mt-2">
            {data.kpis.activeGyms}{' '}
            <span className="text-sm font-normal text-[var(--text-muted)]">/ {data.kpis.totalGyms}</span>
          </div>
          <div className="text-[11px] text-[var(--text-muted)] mt-1">
            {data.kpis.expiringGyms} licencias por vencer (15d)
          </div>
        </div>

        <div className="card p-4">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span>MRR (Recurrente Mensual)</span>
            <DollarSign className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="font-display text-3xl font-bold mt-2 text-emerald-400">
            {formatMoney(data.kpis.mrrCop)}
          </div>
          <div className="text-[11px] text-[var(--text-muted)] mt-1">
            Ventas licencias: {formatMoney(data.kpis.totalLicenseSales)}
          </div>
        </div>

        <div className="card p-4">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span>Socios en Toda tu Red</span>
            <Users className="w-4 h-4 text-sky-400" />
          </div>
          <div className="font-display text-3xl font-bold mt-2">
            {data.kpis.totalMembersAcrossNetwork}
          </div>
          <div className="text-[11px] text-[var(--text-muted)] mt-1">
            Aislados por tenant (gym_id)
          </div>
        </div>

        <div className="card p-4">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span>Claves Listas para Venta</span>
            <KeyRound className="w-4 h-4 text-amber-400" />
          </div>
          <div className="font-display text-3xl font-bold mt-2 text-amber-400">
            {data.kpis.availableLicenses}
          </div>
          <div className="text-[11px] text-[var(--text-muted)] mt-1">
            Firmadas con HMAC-SHA256
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 border-b border-[var(--border-subtle)] pb-2">
        {[
          { id: 'gyms', label: `Gimnasios Clientes (${data.gyms.length})`, icon: Building2 },
          { id: 'licenses', label: `Registro de Licencias (${data.licenses.length})`, icon: KeyRound },
          { id: 'platform', label: 'Marca de tu Plataforma', icon: Settings2 },
        ].map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id as typeof tab)}
              className={`px-4 py-2 rounded-xl text-sm font-semibold flex items-center gap-2 transition cursor-pointer ${
                active
                  ? 'bg-[var(--brand-primary)] text-[var(--brand-primary-fg)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]'
              }`}
            >
              <Icon className="w-4 h-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: GYMS */}
      {tab === 'gyms' && (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
          {data.gyms.map((g) => (
            <div key={g.id} className="card p-5 flex flex-col justify-between gap-4 hover:border-[var(--border-strong)] transition">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {g.logoUrl ? (
                      <img src={g.logoUrl} alt={g.name} className="w-11 h-11 rounded-xl object-cover bg-white p-0.5" />
                    ) : (
                      <div
                        className="w-11 h-11 rounded-xl flex items-center justify-center font-display font-bold text-black shrink-0"
                        style={{ background: g.primaryColor }}
                      >
                        {g.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <h3 className="font-display font-bold text-base truncate">{g.name}</h3>
                      <p className="text-xs text-[var(--text-secondary)] truncate">
                        {g.city}, {g.country} · /{g.slug}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`text-[10px] font-bold px-2 py-1 rounded-full ${
                      g.licenseStatus === 'ACTIVE'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : g.licenseStatus === 'TRIAL'
                          ? 'bg-sky-500/20 text-sky-300'
                          : 'bg-red-500/20 text-red-300'
                    }`}
                  >
                    {g.licenseStatus}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 mt-4 p-3 rounded-xl bg-[var(--bg-surface-2)] text-center">
                  <div>
                    <div className="text-[10px] text-[var(--text-muted)]">Plan</div>
                    <div className="text-xs font-bold mt-0.5" style={{ color: g.primaryColor }}>
                      {g.licensePlan}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[var(--text-muted)]">Socios</div>
                    <div className="text-xs font-bold mt-0.5">
                      {g.membersCount ?? 0} / {g.maxMembers}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[var(--text-muted)]">Vence</div>
                    <div className="text-xs font-bold mt-0.5">
                      {g.licenseExpiresAt ? formatDateShort(g.licenseExpiresAt) : 'Vitalicia'}
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between text-xs text-[var(--text-secondary)]">
                  <span>Fee mensual: <strong className="text-[var(--text-primary)]">{formatMoney(g.monthlyFeeCop)}</strong></span>
                  <span>Ventas gym mes: <strong className="text-emerald-400">{formatMoney(g.gymMonthRevenue || 0)}</strong></span>
                </div>

                {g.licenseKey && (
                  <div className="mt-2.5 flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-black/25 border border-[var(--border-subtle)] text-[11px] font-mono">
                    <span className="truncate text-[var(--text-secondary)]">{g.licenseKey}</span>
                    <button
                      onClick={() => {
                        navigator.clipboard?.writeText(g.licenseKey);
                        toast('Clave de licencia copiada');
                      }}
                      className="text-[var(--text-muted)] hover:text-white cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 pt-3 border-t border-[var(--border-subtle)]">
                <button
                  onClick={async () => {
                    await switchGym(g.id);
                    navigate('/');
                  }}
                  className="btn-primary flex-1 py-2 text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  Entrar / Configurar
                </button>
                <a
                  href={`/portal/${g.slug}`}
                  target="_blank"
                  rel="noreferrer"
                  title="Ver Mini-Web Pública"
                  className="btn-secondary p-2 text-xs"
                >
                  <ExternalLink className="w-4 h-4" />
                </a>
                <button
                  onClick={() => toggleGymStatus(g)}
                  title={g.licenseStatus === 'SUSPENDED' ? 'Reactivar licencia' : 'Suspender por falta de pago'}
                  className={`p-2 rounded-xl border text-xs cursor-pointer ${
                    g.licenseStatus === 'SUSPENDED'
                      ? 'border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/15'
                      : 'border-red-500/30 text-red-400 hover:bg-red-500/15'
                  }`}
                >
                  {g.licenseStatus === 'SUSPENDED' ? <CheckCircle2 className="w-4 h-4" /> : <Ban className="w-4 h-4" />}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB 2: LICENSES */}
      {tab === 'licenses' && (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[var(--bg-surface-2)] text-[var(--text-secondary)] text-xs uppercase">
                <tr>
                  <th className="text-left px-4 py-3">Clave Firmada</th>
                  <th className="text-left px-4 py-3">Gimnasio</th>
                  <th className="text-left px-4 py-3">Plan / Ciclo</th>
                  <th className="text-left px-4 py-3">Límites</th>
                  <th className="text-left px-4 py-3">Vence</th>
                  <th className="text-left px-4 py-3">Estado</th>
                  <th className="text-right px-4 py-3">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {data.licenses.map((l) => (
                  <tr key={l.id} className="hover:bg-[var(--bg-surface-hover)]/40">
                    <td className="px-4 py-3 font-mono text-xs font-bold text-lime-300">
                      {l.licenseKey}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {l.gymName || <span className="text-amber-400 italic">Disponible (sin activar)</span>}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <span className="font-bold">{l.planTier}</span> · {l.billingCycle}
                      <div className="text-[11px] text-[var(--text-muted)]">{formatMoney(l.pricePaid)}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                      {l.maxMembers} socios · {l.maxStaff} staff
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {l.expiresAt ? formatDateShort(l.expiresAt) : 'Vitalicia ∞'}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          l.status === 'ACTIVE'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : l.status === 'ISSUED'
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-red-500/20 text-red-300'
                        }`}
                      >
                        {l.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => {
                            navigator.clipboard?.writeText(l.licenseKey);
                            toast('Clave copiada');
                          }}
                          className="p-1.5 rounded-lg hover:bg-[var(--bg-surface-2)] text-[var(--text-secondary)] cursor-pointer"
                          title="Copiar clave"
                        >
                          <Copy className="w-4 h-4" />
                        </button>
                        {l.status !== 'REVOKED' && (
                          <button
                            onClick={() => revokeLicense(l.id)}
                            className="p-1.5 rounded-lg hover:bg-red-500/15 text-red-400 cursor-pointer"
                            title="Revocar licencia"
                          >
                            <ShieldAlert className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: PLATFORM BRANDING */}
      {tab === 'platform' && (
        <form onSubmit={savePlatformSettings} className="card p-6 max-w-2xl space-y-4">
          <h3 className="font-display font-bold text-lg">Identidad de tu Empresa de Software</h3>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">Nombre del Software</label>
              <input
                className="input-field"
                value={platformForm.platformName}
                onChange={(e) => setPlatformForm({ ...platformForm, platformName: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">Nombre del Dueño</label>
              <input
                className="input-field"
                value={platformForm.ownerName}
                onChange={(e) => setPlatformForm({ ...platformForm, ownerName: e.target.value })}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">Slogan Comercial</label>
              <input
                className="input-field"
                value={platformForm.platformTagline}
                onChange={(e) => setPlatformForm({ ...platformForm, platformTagline: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">Email de Soporte / Ventas</label>
              <input
                className="input-field"
                value={platformForm.ownerEmail}
                onChange={(e) => setPlatformForm({ ...platformForm, ownerEmail: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">WhatsApp de Soporte</label>
              <input
                className="input-field"
                value={platformForm.supportWhatsapp}
                onChange={(e) => setPlatformForm({ ...platformForm, supportWhatsapp: e.target.value })}
              />
            </div>
          </div>
          <button type="submit" className="btn-primary px-5 py-2.5 text-sm cursor-pointer">
            Guardar Datos de Plataforma
          </button>
        </form>
      )}

      {/* MODAL: NEW GYM */}
      <Modal
        open={showNewGym}
        onClose={() => setShowNewGym(false)}
        title="Crear Nuevo Gimnasio Cliente"
        subtitle="Se crea su espacio aislado, usuario dueño, planes base y clave de licencia firmada."
        size="lg"
      >
        <form onSubmit={handleCreateGym} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold mb-1">Nombre del Gimnasio *</label>
              <input
                required
                className="input-field"
                placeholder="Ej. Fuerza Latina Gym"
                value={gymForm.name}
                onChange={(e) => setGymForm({ ...gymForm, name: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Ciudad</label>
              <input
                className="input-field"
                value={gymForm.city}
                onChange={(e) => setGymForm({ ...gymForm, city: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Nombre Dueño / Admin del Gym</label>
              <input
                className="input-field"
                placeholder="Ej. Juan Pérez"
                value={gymForm.adminFullName}
                onChange={(e) => setGymForm({ ...gymForm, adminFullName: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Teléfono / WhatsApp</label>
              <input
                className="input-field"
                placeholder="573001234567"
                value={gymForm.phone}
                onChange={(e) => setGymForm({ ...gymForm, phone: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Usuario de Acceso *</label>
              <input
                required
                className="input-field"
                placeholder="ej. fuerzalatina"
                value={gymForm.adminUsername}
                onChange={(e) => setGymForm({ ...gymForm, adminUsername: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Contraseña Inicial *</label>
              <input
                required
                className="input-field"
                value={gymForm.adminPassword}
                onChange={(e) => setGymForm({ ...gymForm, adminPassword: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Plan de Licencia</label>
              <select
                className="input-field"
                value={gymForm.licensePlan}
                onChange={(e) => {
                  const tier = e.target.value;
                  const fee = tier === 'BARRIO' ? 79000 : tier === 'PRO' ? 149000 : 289000;
                  setGymForm({ ...gymForm, licensePlan: tier, pricePaid: fee });
                }}
              >
                <option value="BARRIO">Plan Barrio (200 socios · POS + Caja + Acceso)</option>
                <option value="PRO">Plan Pro (1000 socios · Todos los módulos)</option>
                <option value="ENTERPRISE">Plan Enterprise (10.000 socios · Full)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Modalidad de Licencia</label>
              <select
                className="input-field"
                value={gymForm.billingCycle}
                onChange={(e) => setGymForm({ ...gymForm, billingCycle: e.target.value })}
              >
                <option value="TRIAL_14D">Prueba Gratis 14 días</option>
                <option value="MENSUAL">Mensual (30 días)</option>
                <option value="ANUAL">Anual (365 días)</option>
                <option value="VITALICIA">Vitalicia (Pago Único)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Mensualidad Base del Gym ({gymForm.currencySymbol})</label>
              <input
                type="number"
                className="input-field"
                value={gymForm.defaultPlanPrice}
                onChange={(e) => setGymForm({ ...gymForm, defaultPlanPrice: Number(e.target.value) })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Valor Cobrado por Licencia</label>
              <input
                type="number"
                className="input-field"
                value={gymForm.pricePaid}
                onChange={(e) => setGymForm({ ...gymForm, pricePaid: Number(e.target.value) })}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1.5">Color Principal White-Label</label>
            <div className="flex items-center gap-2 flex-wrap">
              {COLOR_PRESETS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setGymForm({ ...gymForm, primaryColor: c })}
                  className={`w-8 h-8 rounded-full border-2 cursor-pointer transition ${
                    gymForm.primaryColor === c ? 'border-white scale-110' : 'border-transparent'
                  }`}
                  style={{ background: c }}
                />
              ))}
              <input
                type="color"
                value={gymForm.primaryColor}
                onChange={(e) => setGymForm({ ...gymForm, primaryColor: e.target.value })}
                className="w-8 h-8 rounded cursor-pointer bg-transparent"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[var(--border-subtle)]">
            <button type="button" onClick={() => setShowNewGym(false)} className="btn-secondary px-4 py-2 text-sm cursor-pointer">
              Cancelar
            </button>
            <button type="submit" className="btn-primary px-5 py-2 text-sm cursor-pointer">
              Crear Gimnasio y Generar Licencia
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL: GENERATE LICENSE */}
      <Modal
        open={showGenLicense}
        onClose={() => setShowGenLicense(false)}
        title="Generar Clave de Licencia Firmada"
        subtitle="El gimnasio puede activar esta clave en Configuración → Licencia (incluso en modo local offline)."
      >
        <form onSubmit={handleGenerateLicense} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold mb-1">Asignar a Gimnasio (Opcional)</label>
            <select
              className="input-field"
              value={licForm.gymId}
              onChange={(e) => setLicForm({ ...licForm, gymId: e.target.value })}
            >
              <option value="">— Dejar disponible (el cliente pega la clave) —</option>
              {data.gyms.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} ({g.licensePlan})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Tier / Plan</label>
              <select
                className="input-field"
                value={licForm.planTier}
                onChange={(e) => setLicForm({ ...licForm, planTier: e.target.value })}
              >
                <option value="BARRIO">BARRIO (200 socios)</option>
                <option value="PRO">PRO (1000 socios)</option>
                <option value="ENTERPRISE">ENTERPRISE (10.000)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Vigencia</label>
              <select
                className="input-field"
                value={licForm.billingCycle}
                onChange={(e) => setLicForm({ ...licForm, billingCycle: e.target.value })}
              >
                <option value="TRIAL_14D">Trial 14 días</option>
                <option value="MENSUAL">Mensual (30 días)</option>
                <option value="ANUAL">Anual (365 días)</option>
                <option value="VITALICIA">Vitalicia (Pago Único)</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Precio Venta Licencia (COP)</label>
            <input
              type="number"
              className="input-field"
              value={licForm.pricePaid}
              onChange={(e) => setLicForm({ ...licForm, pricePaid: Number(e.target.value) })}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Notas</label>
            <input
              className="input-field"
              placeholder="Ej. Pago Nequi ref #4521"
              value={licForm.notes}
              onChange={(e) => setLicForm({ ...licForm, notes: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[var(--border-subtle)]">
            <button type="button" onClick={() => setShowGenLicense(false)} className="btn-secondary px-4 py-2 text-sm cursor-pointer">
              Cancelar
            </button>
            <button type="submit" className="btn-primary px-5 py-2 text-sm cursor-pointer">
              Generar Clave Firmada
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
