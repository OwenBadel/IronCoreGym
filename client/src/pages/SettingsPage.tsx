import React, { useEffect, useState, useCallback } from 'react';
import {
  Palette,
  Building,
  KeyRound,
  MessageCircle,
  Database,
  Upload,
  CheckCircle2,
  Download,
  ExternalLink,
  Plus,
  X,
  Shield,
} from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { fileToDataUrl, formatDateShort, formatDateTime } from '../utils/format';
import type { GymConfig } from '../types';

const BRAND_PRESETS = [
  { name: 'Neon Lime', primary: '#a3e635', secondary: '#10b981' },
  { name: 'Amber Iron', primary: '#f97316', secondary: '#eab308' },
  { name: 'Cyan Pulse', primary: '#38bdf8', secondary: '#06b6d4' },
  { name: 'Emerald Pro', primary: '#10b981', secondary: '#34d399' },
  { name: 'Crimson Power', primary: '#ef4444', secondary: '#f97316' },
  { name: 'Royal Violet', primary: '#a78bfa', secondary: '#ec4899' },
  { name: 'Gold Elite', primary: '#facc15', secondary: '#f59e0b' },
];

const CURRENCIES = [
  { code: 'COP', symbol: '$', locale: 'es-CO', label: 'COP ($) — Colombia' },
  { code: 'MXN', symbol: '$', locale: 'es-MX', label: 'MXN ($) — México' },
  { code: 'USD', symbol: '$', locale: 'en-US', label: 'USD ($) — Dólar' },
  { code: 'PEN', symbol: 'S/', locale: 'es-PE', label: 'PEN (S/) — Perú' },
  { code: 'ARS', symbol: '$', locale: 'es-AR', label: 'ARS ($) — Argentina' },
  { code: 'EUR', symbol: '€', locale: 'es-ES', label: 'EUR (€) — España' },
];

export function SettingsPage() {
  const { gym, updateLocalGym } = useAuth();
  const { applyBrandPreview, toast } = useTheme();

  const [tab, setTab] = useState<'brand' | 'business' | 'whatsapp' | 'license' | 'backup'>('brand');
  const [form, setForm] = useState<GymConfig | null>(null);
  const [usage, setUsage] = useState({ membersCount: 0, maxMembers: 500, staffCount: 0, maxStaff: 10 });
  const [auditLogs, setAuditLogs] = useState<Array<Record<string, unknown>>>([]);
  const [newPayMethod, setNewPayMethod] = useState('');
  const [licenseInput, setLicenseInput] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{
        gym: GymConfig;
        usage: { membersCount: number; maxMembers: number; staffCount: number; maxStaff: number };
        auditLogs: Array<Record<string, unknown>>;
      }>('/api/settings');
      setForm(res.gym);
      setUsage(res.usage);
      setAuditLogs(res.auditLogs || []);
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSave = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!form) return;
    setSaving(true);
    try {
      const res = await apiFetch<{ gym: GymConfig }>('/api/settings', {
        method: 'PUT',
        body: form,
      });
      updateLocalGym(res.gym);
      setForm(res.gym);
      toast('¡Personalización guardada y aplicada en todo el sistema!');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !form) return;
    const dataUrl = await fileToDataUrl(file);
    setForm({ ...form, logoUrl: dataUrl });
  };

  const handleActivateLicense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!licenseInput.trim()) return;
    try {
      const res = await apiFetch<{ gym: GymConfig; message: string }>('/api/settings/license/activate', {
        method: 'POST',
        body: { licenseKey: licenseInput.trim() },
      });
      updateLocalGym(res.gym);
      setForm(res.gym);
      setLicenseInput('');
      toast(res.message);
      load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleDownloadBackup = async () => {
    try {
      const data = await apiFetch<Record<string, unknown>>('/api/settings/backup');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `respaldo_${form?.slug || 'gym'}_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast('Respaldo descargado (guárdalo en Google Drive o USB)');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  if (!form || !gym) return <div className="p-8 text-center text-[var(--text-muted)]">Cargando estudio de personalización...</div>;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <Palette className="w-6 h-6" style={{ color: form.primaryColor }} />
            Estudio White-Label & Activación de Licencia (Sin Código)
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Personaliza el logo, colores, moneda, métodos de pago, ticket térmico, plantillas WhatsApp y activa claves de licencia en segundos.
          </p>
        </div>
        <div className="flex gap-2">
          <a
            href={`/portal/${form.slug}`}
            target="_blank"
            rel="noreferrer"
            className="btn-secondary px-3.5 py-2 text-xs flex items-center gap-1.5"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Ver Mini-Web
          </a>
          <button
            onClick={() => handleSave()}
            disabled={saving}
            className="btn-primary px-5 py-2 text-xs cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Guardando...' : 'Guardar Cambios'}
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[var(--border-subtle)] pb-2">
        {[
          { id: 'brand', label: 'Marca Blanca y Colores', icon: Palette },
          { id: 'business', label: 'Datos, Moneda y Ticket', icon: Building },
          { id: 'whatsapp', label: 'Plantillas WhatsApp', icon: MessageCircle },
          { id: 'license', label: 'Licencia y Plan', icon: KeyRound },
          { id: 'backup', label: 'Respaldos y Auditoría', icon: Database },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id as typeof tab)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                tab === t.id ? 'bg-[var(--brand-primary)] text-[var(--brand-primary-fg)]' : 'card text-[var(--text-secondary)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: WHITE-LABEL BRANDING */}
      {tab === 'brand' && (
        <div className="grid lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 card p-6 space-y-5">
            <div className="flex items-center gap-4">
              {form.logoUrl ? (
                <img src={form.logoUrl} alt="Logo" className="w-20 h-20 rounded-2xl object-cover bg-white p-1 border border-[var(--border-strong)]" />
              ) : (
                <div
                  className="w-20 h-20 rounded-2xl flex items-center justify-center font-display text-2xl font-bold"
                  style={{ background: form.primaryColor, color: 'var(--brand-primary-fg)' }}
                >
                  {form.name.slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="space-y-1.5">
                <div className="text-sm font-bold">Logo del Gimnasio</div>
                <p className="text-xs text-[var(--text-muted)]">Aparece en el menú, kiosco de acceso, carnet QR, mini-web y ticket térmico.</p>
                <div className="flex gap-2">
                  <label className="btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    Subir Imagen (PNG/JPG/SVG)
                    <input type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} />
                  </label>
                  {form.logoUrl && (
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, logoUrl: '' })}
                      className="text-xs text-red-400 hover:underline cursor-pointer"
                    >
                      Quitar
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold mb-1">Nombre del Gimnasio</label>
                <input className="input-field" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Enlace Público (/portal/...)</label>
                <input className="input-field font-mono" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold mb-1">Slogan / Frase del Gimnasio</label>
                <input className="input-field" value={form.slogan} onChange={(e) => setForm({ ...form, slogan: e.target.value })} />
              </div>
            </div>

            {/* Live Theme Color Picker */}
            <div className="space-y-2.5">
              <div className="text-xs font-bold">Paleta de Color en Vivo (Se aplica al instante)</div>
              <div className="flex flex-wrap gap-2">
                {BRAND_PRESETS.map((p) => (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => {
                      setForm({ ...form, primaryColor: p.primary, secondaryColor: p.secondary });
                      applyBrandPreview(p.primary, p.secondary, form.themeMode);
                    }}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-2 cursor-pointer ${
                      form.primaryColor === p.primary ? 'border-white bg-white/10' : 'border-[var(--border-subtle)] bg-[var(--bg-surface-2)]'
                    }`}
                  >
                    <span className="w-3.5 h-3.5 rounded-full" style={{ background: p.primary }} />
                    {p.name}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-4 pt-2">
                <label className="flex items-center gap-2 text-xs">
                  <span>Color Primario:</span>
                  <input
                    type="color"
                    value={form.primaryColor}
                    onChange={(e) => {
                      setForm({ ...form, primaryColor: e.target.value });
                      applyBrandPreview(e.target.value, form.secondaryColor, form.themeMode);
                    }}
                    className="w-9 h-8 rounded cursor-pointer bg-transparent"
                  />
                </label>
                <label className="flex items-center gap-2 text-xs">
                  <span>Modo Visual:</span>
                  <select
                    className="input-field w-32 text-xs"
                    value={form.themeMode}
                    onChange={(e) => {
                      const m = e.target.value as 'dark' | 'light';
                      setForm({ ...form, themeMode: m });
                      applyBrandPreview(form.primaryColor, form.secondaryColor, m);
                    }}
                  >
                    <option value="dark">Oscuro (Pro)</option>
                    <option value="light">Claro</option>
                  </select>
                </label>
              </div>
            </div>
          </div>

          {/* Live Brand Card Preview */}
          <div className="lg:col-span-5 card p-6 space-y-4">
            <div className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Vista Previa en Vivo (Carnet & App)
            </div>
            <div
              className="rounded-2xl overflow-hidden border border-[var(--border-strong)] shadow-xl"
              style={{ background: `linear-gradient(145deg, ${form.primaryColor}25 0%, var(--bg-surface-2) 60%)` }}
            >
              <div className="p-4 flex items-center gap-3" style={{ background: form.primaryColor, color: 'var(--brand-primary-fg)' }}>
                {form.logoUrl ? (
                  <img src={form.logoUrl} alt="Logo" className="w-9 h-9 rounded-lg object-cover bg-white p-0.5" />
                ) : (
                  <div className="w-9 h-9 rounded-lg bg-black/20 flex items-center justify-center font-bold">
                    {form.name.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div>
                  <div className="font-display font-bold text-sm">{form.name}</div>
                  <div className="text-[11px] opacity-80">{form.slogan}</div>
                </div>
              </div>
              <div className="p-5 space-y-3">
                <div className="flex justify-between text-xs">
                  <span className="text-[var(--text-secondary)]">Estado de membresía</span>
                  <span className="font-bold text-emerald-400">● ACTIVA</span>
                </div>
                <button type="button" className="btn-primary w-full py-2 text-xs">
                  Botón Principal con tu Color
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: BUSINESS, CURRENCY, PAYMENT METHODS & RECEIPT */}
      {tab === 'business' && (
        <div className="card p-6 space-y-5 max-w-4xl">
          <div className="grid sm:grid-cols-2 gap-4">
            <div><label className="block text-xs font-semibold mb-1">NIT / RUC / RFC</label><input className="input-field" value={form.nitTaxId} onChange={(e) => setForm({ ...form, nitTaxId: e.target.value })} /></div>
            <div>
              <label className="block text-xs font-semibold mb-1">Moneda y País</label>
              <select
                className="input-field"
                value={form.currencyCode}
                onChange={(e) => {
                  const found = CURRENCIES.find((c) => c.code === e.target.value);
                  if (found) setForm({ ...form, currencyCode: found.code, currencySymbol: found.symbol, locale: found.locale });
                }}
              >
                {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
              </select>
            </div>
            <div><label className="block text-xs font-semibold mb-1">Dirección</label><input className="input-field" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>
            <div><label className="block text-xs font-semibold mb-1">Ciudad</label><input className="input-field" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></div>
            <div><label className="block text-xs font-semibold mb-1">Teléfono</label><input className="input-field" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
            <div><label className="block text-xs font-semibold mb-1">WhatsApp (con indicativo país)</label><input className="input-field" value={form.whatsapp} onChange={(e) => setForm({ ...form, whatsapp: e.target.value })} /></div>
            <div><label className="block text-xs font-semibold mb-1">Impuesto / IVA (%)</label><input type="number" className="input-field" value={form.taxRate} onChange={(e) => setForm({ ...form, taxRate: Number(e.target.value) })} /></div>
            <div><label className="block text-xs font-semibold mb-1">Precio Visita Diaria ({form.currencySymbol})</label><input type="number" className="input-field" value={form.dayPassPrice} onChange={(e) => setForm({ ...form, dayPassPrice: Number(e.target.value) })} /></div>
          </div>

          {/* Payment Methods */}
          <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
            <label className="block text-xs font-bold">Métodos de Pago Aceptados (Editables)</label>
            <div className="flex flex-wrap gap-2">
              {form.paymentMethods.map((pm) => (
                <span key={pm} className="px-3 py-1 rounded-full bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] text-xs flex items-center gap-1.5">
                  {pm}
                  {pm !== 'Efectivo' && (
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, paymentMethods: form.paymentMethods.filter((x) => x !== pm) })}
                      className="text-red-400 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </span>
              ))}
            </div>
            <div className="flex gap-2 max-w-sm">
              <input
                className="input-field text-xs"
                placeholder="Ej. Yape, Plin, Bre-B, MercadoPago..."
                value={newPayMethod}
                onChange={(e) => setNewPayMethod(e.target.value)}
              />
              <button
                type="button"
                onClick={() => {
                  if (!newPayMethod.trim()) return;
                  setForm({ ...form, paymentMethods: [...form.paymentMethods, newPayMethod.trim()] });
                  setNewPayMethod('');
                }}
                className="btn-secondary px-3 text-xs flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Añadir
              </button>
            </div>
          </div>

          {/* Thermal Ticket */}
          <div className="grid sm:grid-cols-2 gap-4 pt-2 border-t border-[var(--border-subtle)]">
            <div>
              <label className="block text-xs font-semibold mb-1">Encabezado Ticket Térmico</label>
              <input className="input-field text-xs" value={form.receiptHeader} onChange={(e) => setForm({ ...form, receiptHeader: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Pie de Página Ticket Térmico</label>
              <input className="input-field text-xs" value={form.receiptFooter} onChange={(e) => setForm({ ...form, receiptFooter: e.target.value })} />
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: WHATSAPP TEMPLATES */}
      {tab === 'whatsapp' && (
        <div className="card p-6 space-y-4 max-w-3xl">
          <p className="text-xs text-[var(--text-secondary)]">
            Variables disponibles: <code className="text-lime-400">{'{nombre}'}</code>,{' '}
            <code className="text-lime-400">{'{gimnasio}'}</code>,{' '}
            <code className="text-lime-400">{'{plan}'}</code>,{' '}
            <code className="text-lime-400">{'{vencimiento}'}</code>,{' '}
            <code className="text-lime-400">{'{saldo}'}</code>,{' '}
            <code className="text-lime-400">{'{codigo}'}</code>.
          </p>
          {[
            { key: 'welcome', label: 'Mensaje de Bienvenida' },
            { key: 'expiring', label: 'Recordatorio: Plan Por Vencer' },
            { key: 'expired', label: 'Recuperación: Membresía Vencida' },
            { key: 'debt', label: 'Cobro de Saldo / Deuda Pendiente' },
            { key: 'birthday', label: 'Saludo de Cumpleaños' },
          ].map((tpl) => (
            <div key={tpl.key}>
              <label className="block text-xs font-bold mb-1">{tpl.label}</label>
              <textarea
                rows={2}
                className="input-field text-xs"
                value={form.whatsappTemplates?.[tpl.key] || ''}
                onChange={(e) =>
                  setForm({
                    ...form,
                    whatsappTemplates: { ...form.whatsappTemplates, [tpl.key]: e.target.value },
                  })
                }
              />
            </div>
          ))}
        </div>
      )}

      {/* TAB 4: LICENSE ACTIVATION */}
      {tab === 'license' && (
        <div className="grid lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 card p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs uppercase font-bold text-[var(--text-muted)]">Licencia Actual</div>
                <div className="font-display text-3xl font-bold mt-1" style={{ color: form.primaryColor }}>
                  Plan {form.licensePlan}
                </div>
              </div>
              <span className="px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-bold flex items-center gap-1">
                <CheckCircle2 className="w-4 h-4" />
                {form.licenseStatus}
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-[var(--bg-surface-2)] font-mono text-xs flex justify-between">
              <span className="text-[var(--text-muted)]">Clave activa:</span>
              <span className="font-bold text-lime-300">{form.licenseKey || 'Sin clave'}</span>
            </div>

            <div className="grid sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 rounded-xl bg-[var(--bg-surface-2)]">
                <div className="text-[var(--text-muted)]">Vigencia</div>
                <div className="font-bold text-sm mt-0.5">
                  {form.licenseExpiresAt ? `Vence el ${formatDateShort(form.licenseExpiresAt)}` : 'Licencia Vitalicia ∞'}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-[var(--bg-surface-2)]">
                <div className="text-[var(--text-muted)]">Uso de Capacidad</div>
                <div className="font-bold text-sm mt-0.5">
                  {usage.membersCount}/{usage.maxMembers} socios · {usage.staffCount}/{usage.maxStaff} staff
                </div>
              </div>
            </div>

            <div>
              <div className="text-xs font-bold mb-2">Módulos Desbloqueados por tu Licencia:</div>
              <div className="flex flex-wrap gap-1.5">
                {form.enabledModules.map((m) => (
                  <span key={m} className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 text-[11px] font-semibold">
                    ✓ {m}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <form onSubmit={handleActivateLicense} className="lg:col-span-5 card p-6 space-y-4">
            <div className="flex items-center gap-2 font-display font-bold text-base">
              <KeyRound className="w-5 h-5 text-amber-400" />
              Activar / Renovar Clave de Licencia
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              Pega aquí una clave firmada (<code>ICG-PRO-...</code>) entregada por el proveedor del software para renovar o subir de plan al instante sin tocar código.
            </p>
            <input
              required
              className="input-field font-mono uppercase text-sm"
              placeholder="ICG-PRO-ANU-20271127-XXXXXX-XXXXXXXX"
              value={licenseInput}
              onChange={(e) => setLicenseInput(e.target.value)}
            />
            <button type="submit" className="btn-primary w-full py-2.5 text-sm cursor-pointer">
              Validar y Activar Licencia
            </button>
          </form>
        </div>
      )}

      {/* TAB 5: BACKUP & AUDIT */}
      {tab === 'backup' && (
        <div className="grid lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 card p-6 space-y-4">
            <h3 className="font-display font-bold text-base flex items-center gap-2">
              <Database className="w-5 h-5 text-sky-400" />
              Respaldo Local / Nube
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Descarga una copia completa de los socios, membresías, productos, movimientos de caja, rutinas y configuración de tu gimnasio para guardarla en Google Drive o USB.
            </p>
            <button onClick={handleDownloadBackup} className="btn-primary w-full py-2.5 text-sm flex items-center justify-center gap-2 cursor-pointer">
              <Download className="w-4 h-4" />
              Descargar Respaldo Completo (.JSON)
            </button>
          </div>

          <div className="lg:col-span-7 card p-6 space-y-3">
            <h3 className="font-display font-bold text-base flex items-center gap-2">
              <Shield className="w-5 h-5 text-amber-400" />
              Bitácora de Auditoría y Seguridad
            </h3>
            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {auditLogs.map((a) => (
                <div key={String(a.id)} className="p-2.5 rounded-xl bg-[var(--bg-surface-2)] flex items-center justify-between text-xs">
                  <div>
                    <span className="font-bold text-amber-300">{String(a.action)}</span>{' '}
                    <span className="text-[var(--text-secondary)]">por {String(a.user_name)}</span>
                  </div>
                  <span className="font-mono text-[10px] text-[var(--text-muted)]">{formatDateTime(String(a.created_at))}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
