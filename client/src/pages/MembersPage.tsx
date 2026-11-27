import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Users,
  Plus,
  Search,
  QrCode,
  MessageCircle,
  CreditCard,
  Trash2,
  Camera,
  Eye,
} from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { Modal } from '../components/Modal';
import { MemberCardQRModal } from '../components/MemberCardQR';
import { ThermalReceiptModal } from '../components/ThermalReceipt';
import { buildWhatsAppUrl, fileToDataUrl, formatDateShort, formatMoney } from '../utils/format';
import type { ReceiptData } from '../types';

interface MemberRow {
  id: number;
  memberCode: string;
  qrToken: string;
  documentId: string;
  fullName: string;
  email: string;
  phone: string;
  photoUrl: string;
  planName: string | null;
  endDate: string | null;
  daysLeft: number | null;
  balanceDue: number;
  membershipState: 'ACTIVE' | 'EXPIRING' | 'EXPIRED' | 'FROZEN' | 'NONE';
  checkins30d: number;
  churn: { level: 'LOW' | 'MEDIUM' | 'HIGH'; score: number; label: string };
}

interface PlanOption {
  id: number;
  name: string;
  price: number;
  durationType: string;
  durationValue: number;
}

export function MembersPage() {
  const { user, gym } = useAuth();
  const { toast } = useTheme();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [q, setQ] = useState(searchParams.get('q') || '');
  const [filter, setFilter] = useState(searchParams.get('filter') || 'ALL');
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [plans, setPlans] = useState<PlanOption[]>([]);
  const [loading, setLoading] = useState(true);

  const [showCreate, setShowCreate] = useState(false);
  const [qrMember, setQrMember] = useState<MemberRow | null>(null);
  const [planTarget, setPlanTarget] = useState<MemberRow | null>(null);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);

  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    documentId: '',
    memberCode: '',
    phone: '',
    email: '',
    birthDate: '',
    gender: 'NO_ESPECIFICA',
    goal: 'Hipertrofia',
    medicalNotes: '',
    photoUrl: '',
    initialPlanId: '',
    initialPaymentMethod: 'Efectivo',
  });

  const [subForm, setSubForm] = useState({
    planId: '',
    amountPaid: '',
    paymentMethod: 'Efectivo',
    discountAmount: 0,
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [mRes, pRes] = await Promise.all([
        apiFetch<{ members: MemberRow[] }>(
          `/api/members?q=${encodeURIComponent(q)}&filter=${encodeURIComponent(filter)}`
        ),
        apiFetch<{ plans: PlanOption[] }>('/api/plans'),
      ]);
      setMembers(mRes.members);
      setPlans(pRes.plans);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [q, filter, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const dataUrl = await fileToDataUrl(file);
    setForm((prev) => ({ ...prev, photoUrl: dataUrl }));
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ id: number }>('/api/members', {
        method: 'POST',
        body: form,
      });
      toast('Socio registrado exitosamente');

      // Optionally assign initial membership right away!
      if (form.initialPlanId) {
        const subRes = await apiFetch<{ receipt: ReceiptData }>(`/api/members/${res.id}/subscriptions`, {
          method: 'POST',
          body: {
            planId: Number(form.initialPlanId),
            paymentMethod: form.initialPaymentMethod,
          },
        });
        setReceipt(subRes.receipt);
      }

      setShowCreate(false);
      setForm({
        firstName: '',
        lastName: '',
        documentId: '',
        memberCode: '',
        phone: '',
        email: '',
        birthDate: '',
        gender: 'NO_ESPECIFICA',
        goal: 'Hipertrofia',
        medicalNotes: '',
        photoUrl: '',
        initialPlanId: '',
        initialPaymentMethod: 'Efectivo',
      });
      load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleAssignPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planTarget || !subForm.planId) return;
    try {
      const res = await apiFetch<{ receipt: ReceiptData }>(
        `/api/members/${planTarget.id}/subscriptions`,
        {
          method: 'POST',
          body: {
            planId: Number(subForm.planId),
            amountPaid: subForm.amountPaid !== '' ? Number(subForm.amountPaid) : undefined,
            paymentMethod: subForm.paymentMethod,
            discountAmount: Number(subForm.discountAmount || 0),
          },
        }
      );
      toast('Membresía activada y cobro registrado');
      setPlanTarget(null);
      setReceipt(res.receipt);
      load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleDelete = async (m: MemberRow) => {
    if (!confirm(`¿Eliminar al socio ${m.fullName}? Esta acción borrará su historial.`)) return;
    try {
      await apiFetch(`/api/members/${m.id}`, { method: 'DELETE' });
      toast('Socio eliminado');
      load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const sym = gym?.currencySymbol || '$';
  const loc = gym?.locale || 'es-CO';

  const stateBadge = (st: MemberRow['membershipState']) => {
    if (st === 'ACTIVE') return 'bg-emerald-500/20 text-emerald-300';
    if (st === 'EXPIRING') return 'bg-amber-500/20 text-amber-300';
    if (st === 'FROZEN') return 'bg-sky-500/20 text-sky-300';
    return 'bg-red-500/20 text-red-300';
  };
  const stateLabel = (st: MemberRow['membershipState']) =>
    ({ ACTIVE: 'Activa', EXPIRING: 'Por vencer', EXPIRED: 'Vencida', FROZEN: 'Congelada', NONE: 'Sin plan' }[st]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <Users className="w-6 h-6" style={{ color: gym?.primaryColor }} />
            Directorio de Socios
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Administra membresías, pagos parciales, carnets QR y nivel de retención de cada cliente.
          </p>
        </div>
        <button
          onClick={() => setShowCreate(true)}
          className="btn-primary px-4 py-2.5 text-sm flex items-center gap-2 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Nuevo Socio
        </button>
      </div>

      {/* Filters & Search */}
      <div className="card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'ALL', label: 'Todos' },
            { id: 'ACTIVE', label: 'Activos' },
            { id: 'EXPIRING', label: 'Por vencer (5d)' },
            { id: 'EXPIRED', label: 'Vencidos' },
            { id: 'DEBT', label: 'Con deuda' },
            { id: 'CHURN', label: 'Riesgo abandono' },
          ].map((f) => (
            <button
              key={f.id}
              onClick={() => {
                setFilter(f.id);
                setSearchParams(f.id === 'ALL' ? {} : { filter: f.id });
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                filter === f.id
                  ? 'bg-[var(--brand-primary)] text-[var(--brand-primary-fg)]'
                  : 'bg-[var(--bg-surface-2)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Filtrar nombre, código, cédula..."
            className="input-field pl-9 text-xs"
          />
        </div>
      </div>

      {/* Members Table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[var(--bg-surface-2)] text-[var(--text-secondary)] text-[11px] uppercase">
              <tr>
                <th className="text-left px-4 py-3">Socio</th>
                <th className="text-left px-4 py-3">Plan & Vigencia</th>
                <th className="text-left px-4 py-3">Estado</th>
                <th className="text-left px-4 py-3">Saldo / Deuda</th>
                <th className="text-left px-4 py-3">Asist. 30d / Riesgo</th>
                <th className="text-right px-4 py-3">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {loading ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-xs text-[var(--text-muted)]">
                    Cargando socios...
                  </td>
                </tr>
              ) : members.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-10 text-center text-xs text-[var(--text-muted)]">
                    No se encontraron socios con los filtros actuales.
                  </td>
                </tr>
              ) : (
                members.map((m) => (
                  <tr key={m.id} className="hover:bg-[var(--bg-surface-hover)]/45 transition">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        {m.photoUrl ? (
                          <img src={m.photoUrl} alt={m.fullName} className="w-9 h-9 rounded-full object-cover" />
                        ) : (
                          <div
                            className="w-9 h-9 rounded-full flex items-center justify-center font-bold text-xs shrink-0"
                            style={{ background: `${gym?.primaryColor}25`, color: gym?.primaryColor }}
                          >
                            {m.fullName.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <button
                            onClick={() => navigate(`/members/${m.id}`)}
                            className="font-bold text-left hover:underline cursor-pointer"
                          >
                            {m.fullName}
                          </button>
                          <div className="text-[11px] text-[var(--text-muted)] font-mono">
                            #{m.memberCode} {m.documentId ? `· CC ${m.documentId}` : ''}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="font-semibold">{m.planName || 'Sin plan'}</div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        {m.endDate ? `Vence ${formatDateShort(m.endDate)}` : 'Asigna una membresía'}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`text-[10px] font-bold px-2.5 py-1 rounded-full ${stateBadge(m.membershipState)}`}>
                        {stateLabel(m.membershipState)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {m.balanceDue > 0 ? (
                        <span className="font-bold text-red-400">{formatMoney(m.balanceDue, sym, loc)}</span>
                      ) : (
                        <span className="text-emerald-400 text-[11px]">Al día</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div>{m.checkins30d} visitas</div>
                      <span
                        className={`text-[10px] font-semibold ${
                          m.churn.level === 'HIGH'
                            ? 'text-red-400'
                            : m.churn.level === 'MEDIUM'
                              ? 'text-amber-400'
                              : 'text-emerald-400'
                        }`}
                      >
                        {m.churn.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => navigate(`/members/${m.id}`)}
                          title="Ver Ficha 360°"
                          className="p-1.5 rounded-lg hover:bg-[var(--bg-surface-2)] text-[var(--text-secondary)] cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => {
                            setPlanTarget(m);
                            const firstPlan = plans[0];
                            setSubForm({
                              planId: firstPlan ? String(firstPlan.id) : '',
                              amountPaid: firstPlan ? String(firstPlan.price) : '',
                              paymentMethod: gym?.paymentMethods?.[0] || 'Efectivo',
                              discountAmount: 0,
                            });
                          }}
                          title="Vender / Renovar Membresía"
                          className="p-1.5 rounded-lg hover:bg-[var(--bg-surface-2)] text-lime-400 cursor-pointer"
                        >
                          <CreditCard className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => setQrMember(m)}
                          title="Carnet Digital QR"
                          className="p-1.5 rounded-lg hover:bg-[var(--bg-surface-2)] text-sky-400 cursor-pointer"
                        >
                          <QrCode className="w-4 h-4" />
                        </button>
                        {m.phone && (
                          <a
                            href={buildWhatsAppUrl(m.phone, `Hola ${m.fullName.split(' ')[0]} 👋, te escribimos desde ${gym?.name}.`)}
                            target="_blank"
                            rel="noreferrer"
                            title="WhatsApp"
                            className="p-1.5 rounded-lg hover:bg-emerald-500/15 text-emerald-400"
                          >
                            <MessageCircle className="w-4 h-4" />
                          </a>
                        )}
                        {(user?.isSuperadmin || user?.permissions.can_delete) && (
                          <button
                            onClick={() => handleDelete(m)}
                            title="Eliminar socio"
                            className="p-1.5 rounded-lg hover:bg-red-500/15 text-red-400 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL: CREATE MEMBER */}
      <Modal
        open={showCreate}
        onClose={() => setShowCreate(false)}
        title="Registrar Nuevo Socio"
        subtitle="Completa sus datos y opcionalmente activa su primera membresía en el mismo paso."
        size="lg"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="flex items-center gap-4">
            {form.photoUrl ? (
              <img src={form.photoUrl} alt="Foto" className="w-16 h-16 rounded-2xl object-cover border border-[var(--border-strong)]" />
            ) : (
              <div className="w-16 h-16 rounded-2xl bg-[var(--bg-surface-2)] border border-dashed border-[var(--border-strong)] flex items-center justify-center text-[var(--text-muted)]">
                <Camera className="w-6 h-6" />
              </div>
            )}
            <div>
              <label className="btn-secondary px-3 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer">
                <Camera className="w-3.5 h-3.5" />
                Subir / Tomar Foto
                <input type="file" accept="image/*" capture="user" className="hidden" onChange={handlePhotoUpload} />
              </label>
              <p className="text-[11px] text-[var(--text-muted)] mt-1">Se mostrará en el kiosco para evitar suplantación.</p>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold mb-1">Nombres *</label>
              <input required className="input-field" value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Apellidos *</label>
              <input required className="input-field" value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Documento / Cédula</label>
              <input className="input-field" value={form.documentId} onChange={(e) => setForm({ ...form, documentId: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Código / Tarjeta RFID (auto si vacío)</label>
              <input className="input-field font-mono" placeholder="Ej. 1050" value={form.memberCode} onChange={(e) => setForm({ ...form, memberCode: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">WhatsApp / Teléfono</label>
              <input className="input-field" placeholder="573001234567" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Correo Electrónico</label>
              <input type="email" className="input-field" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Fecha de Nacimiento</label>
              <input type="date" className="input-field" value={form.birthDate} onChange={(e) => setForm({ ...form, birthDate: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Objetivo Fitness</label>
              <select className="input-field" value={form.goal} onChange={(e) => setForm({ ...form, goal: e.target.value })}>
                <option>Hipertrofia</option>
                <option>Pérdida de grasa</option>
                <option>Tonificación</option>
                <option>Fuerza máxima</option>
                <option>Salud y bienestar</option>
              </select>
            </div>
          </div>

          {/* Optional immediate plan assignment */}
          <div className="p-4 rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] space-y-3">
            <div className="text-xs font-bold">Activar Plan de Inmediato (Opcional)</div>
            <div className="grid sm:grid-cols-2 gap-3">
              <select
                className="input-field text-xs"
                value={form.initialPlanId}
                onChange={(e) => setForm({ ...form, initialPlanId: e.target.value })}
              >
                <option value="">— Solo registrar ficha (sin plan todavía) —</option>
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} — {formatMoney(p.price, sym, loc)}
                  </option>
                ))}
              </select>
              {form.initialPlanId && (
                <select
                  className="input-field text-xs"
                  value={form.initialPaymentMethod}
                  onChange={(e) => setForm({ ...form, initialPaymentMethod: e.target.value })}
                >
                  {(gym?.paymentMethods || ['Efectivo', 'Nequi', 'Daviplata', 'Tarjeta']).map((pm) => (
                    <option key={pm}>{pm}</option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowCreate(false)} className="btn-secondary px-4 py-2 text-sm cursor-pointer">
              Cancelar
            </button>
            <button type="submit" className="btn-primary px-5 py-2 text-sm cursor-pointer">
              Guardar Socio
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL: ASSIGN / RENEW PLAN */}
      <Modal
        open={Boolean(planTarget)}
        onClose={() => setPlanTarget(null)}
        title={`Vender / Renovar Plan — ${planTarget?.fullName || ''}`}
        subtitle="Puedes cobrar el total o registrar un pago parcial (abono) dejando el saldo pendiente."
      >
        <form onSubmit={handleAssignPlan} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold mb-1">Plan de Membresía</label>
            <select
              required
              className="input-field"
              value={subForm.planId}
              onChange={(e) => {
                const p = plans.find((x) => String(x.id) === e.target.value);
                setSubForm({ ...subForm, planId: e.target.value, amountPaid: p ? String(p.price) : '' });
              }}
            >
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — {formatMoney(p.price, sym, loc)}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Monto Recibido Hoy ({sym})</label>
              <input
                type="number"
                className="input-field"
                value={subForm.amountPaid}
                onChange={(e) => setSubForm({ ...subForm, amountPaid: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Método de Pago</label>
              <select
                className="input-field"
                value={subForm.paymentMethod}
                onChange={(e) => setSubForm({ ...subForm, paymentMethod: e.target.value })}
              >
                {(gym?.paymentMethods || ['Efectivo', 'Nequi', 'Daviplata', 'Tarjeta']).map((pm) => (
                  <option key={pm}>{pm}</option>
                ))}
              </select>
            </div>
          </div>
          {(user?.isSuperadmin || user?.permissions.can_apply_discounts) && (
            <div>
              <label className="block text-xs font-semibold mb-1">Descuento ({sym})</label>
              <input
                type="number"
                className="input-field"
                value={subForm.discountAmount}
                onChange={(e) => setSubForm({ ...subForm, discountAmount: Number(e.target.value) })}
              />
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPlanTarget(null)} className="btn-secondary px-4 py-2 text-sm cursor-pointer">
              Cancelar
            </button>
            <button type="submit" className="btn-primary px-5 py-2 text-sm cursor-pointer">
              Confirmar y Generar Ticket
            </button>
          </div>
        </form>
      </Modal>

      <MemberCardQRModal open={Boolean(qrMember)} onClose={() => setQrMember(null)} member={qrMember} />
      <ThermalReceiptModal receipt={receipt} onClose={() => setReceipt(null)} />
    </div>
  );
}
