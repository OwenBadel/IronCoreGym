import React, { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  QrCode,
  MessageCircle,
  CreditCard,
  DollarSign,
  Snowflake,
  Dumbbell,
  Activity,
  CheckCircle2,
  XCircle,
  Printer,
} from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { Modal } from '../components/Modal';
import { MemberCardQRModal } from '../components/MemberCardQR';
import { ThermalReceiptModal } from '../components/ThermalReceipt';
import { buildWhatsAppUrl, formatDateShort, formatDateTime, formatMoney } from '../utils/format';
import type { ReceiptData } from '../types';

export function MemberDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { gym } = useAuth();
  const { toast } = useTheme();

  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [plans, setPlans] = useState<Array<{ id: number; name: string; price: number }>>([]);
  const [tab, setTab] = useState<'subs' | 'attendance' | 'routines' | 'assessments'>('subs');
  const [showQR, setShowQR] = useState(false);
  const [showAbono, setShowAbono] = useState(false);
  const [showRenew, setShowRenew] = useState(false);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);

  const [abonoForm, setAbonoForm] = useState({ amount: '', paymentMethod: 'Efectivo', notes: '' });
  const [renewForm, setRenewForm] = useState({ planId: '', amountPaid: '', paymentMethod: 'Efectivo' });

  const load = useCallback(async () => {
    try {
      const [mRes, pRes] = await Promise.all([
        apiFetch<Record<string, unknown>>(`/api/members/${id}`),
        apiFetch<{ plans: Array<{ id: number; name: string; price: number }> }>('/api/plans'),
      ]);
      setData(mRes);
      setPlans(pRes.plans);
      if (pRes.plans[0]) {
        setRenewForm({
          planId: String(pRes.plans[0].id),
          amountPaid: String(pRes.plans[0].price),
          paymentMethod: gym?.paymentMethods?.[0] || 'Efectivo',
        });
      }
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }, [id, gym?.paymentMethods, toast]);

  useEffect(() => {
    load();
  }, [load]);

  if (!data || !gym) {
    return <div className="p-8 text-center text-[var(--text-muted)]">Cargando perfil 360° del socio...</div>;
  }

  const member = data.member as Record<string, string>;
  const metrics = data.metrics as {
    checkins30d: number;
    attendanceEffectiveness: number;
    membershipSpend: number;
    productsSpend: number;
    totalBalanceDue: number;
    churn: { level: string; score: number; label: string };
  };
  const subscriptions = (data.subscriptions || []) as Array<Record<string, unknown>>;
  const attendance = (data.attendance || []) as Array<Record<string, unknown>>;
  const routines = (data.routines || []) as Array<Record<string, unknown>>;
  const assessments = (data.assessments || []) as Array<Record<string, unknown>>;
  const sales = (data.sales || []) as Array<Record<string, unknown>>;

  const sym = gym.currencySymbol || '$';
  const loc = gym.locale || 'es-CO';

  const handleAbono = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ receipt: ReceiptData }>(`/api/members/${id}/abono`, {
        method: 'POST',
        body: {
          amount: Number(abonoForm.amount),
          paymentMethod: abonoForm.paymentMethod,
          notes: abonoForm.notes,
        },
      });
      toast('Abono aplicado al saldo pendiente');
      setShowAbono(false);
      setReceipt(res.receipt);
      load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleRenew = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ receipt: ReceiptData }>(`/api/members/${id}/subscriptions`, {
        method: 'POST',
        body: {
          planId: Number(renewForm.planId),
          amountPaid: Number(renewForm.amountPaid),
          paymentMethod: renewForm.paymentMethod,
        },
      });
      toast('Membresía renovada');
      setShowRenew(false);
      setReceipt(res.receipt);
      load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleFreeze = async (subId: number) => {
    try {
      await apiFetch(`/api/members/subscriptions/${subId}/freeze`, {
        method: 'POST',
        body: { days: 7 },
      });
      toast('Estado de congelamiento actualizado (+7 días)');
      load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const effLabel =
    metrics.attendanceEffectiveness >= 80
      ? { text: 'Excelente', color: '#10b981' }
      : metrics.attendanceEffectiveness >= 55
        ? { text: 'Bueno', color: '#a3e635' }
        : metrics.attendanceEffectiveness >= 30
          ? { text: 'Regular', color: '#f59e0b' }
          : { text: 'Bajo', color: '#ef4444' };

  return (
    <div className="space-y-5">
      <button
        onClick={() => navigate('/members')}
        className="text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center gap-1.5 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Volver al directorio
      </button>

      {/* Top 3-Card 360 Header (inspired by 2CSOFT + Trainingym!) */}
      <div className="grid lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 card p-5 flex items-center gap-4">
          {member.photoUrl ? (
            <img src={member.photoUrl} alt={member.fullName} className="w-20 h-20 rounded-2xl object-cover shrink-0" />
          ) : (
            <div
              className="w-20 h-20 rounded-2xl flex items-center justify-center font-display text-2xl font-bold shrink-0"
              style={{ background: `${gym.primaryColor}25`, color: gym.primaryColor }}
            >
              {member.fullName.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-xl font-bold truncate">{member.fullName}</h1>
            <div className="text-xs text-[var(--text-secondary)] font-mono">
              Código #{member.memberCode} {member.documentId ? `· CC ${member.documentId}` : ''}
            </div>
            <div className="text-xs text-[var(--text-muted)] mt-0.5 truncate">
              {member.phone || 'Sin teléfono'} · {member.email || 'Sin email'}
            </div>
            <div className="flex flex-wrap gap-1.5 mt-3">
              <button onClick={() => setShowRenew(true)} className="btn-primary px-3 py-1.5 text-xs flex items-center gap-1 cursor-pointer">
                <CreditCard className="w-3.5 h-3.5" />
                Renovar
              </button>
              {metrics.totalBalanceDue > 0 && (
                <button
                  onClick={() => {
                    setAbonoForm({ amount: String(metrics.totalBalanceDue), paymentMethod: 'Efectivo', notes: '' });
                    setShowAbono(true);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-amber-500 text-black font-bold text-xs flex items-center gap-1 cursor-pointer"
                >
                  <DollarSign className="w-3.5 h-3.5" />
                  Abonar ({formatMoney(metrics.totalBalanceDue, sym, loc)})
                </button>
              )}
              <button onClick={() => setShowQR(true)} className="btn-secondary px-2.5 py-1.5 text-xs flex items-center gap-1 cursor-pointer">
                <QrCode className="w-3.5 h-3.5" />
                QR
              </button>
              {member.phone && (
                <a
                  href={buildWhatsAppUrl(member.phone, `Hola ${member.firstName} 👋, te saludamos desde ${gym.name}.`)}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-secondary px-2.5 py-1.5 text-xs flex items-center gap-1 text-emerald-400"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  WA
                </a>
              )}
            </div>
          </div>
        </div>

        {/* Spend & Active Plan */}
        <div className="lg:col-span-4 card p-5 flex flex-col justify-between">
          <div className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
            {subscriptions[0] ? String(subscriptions[0].plan_name_snapshot) : 'Sin Plan Activo'}
          </div>
          <div className="grid grid-cols-2 gap-3 my-3">
            <div className="p-3 rounded-xl bg-[var(--bg-surface-2)]">
              <div className="text-[11px] text-[var(--text-muted)]">Membresías</div>
              <div className="font-display font-bold text-base mt-0.5">
                {formatMoney(metrics.membershipSpend, sym, loc)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[var(--bg-surface-2)]">
              <div className="text-[11px] text-[var(--text-muted)]">Productos POS</div>
              <div className="font-display font-bold text-base mt-0.5">
                {formatMoney(metrics.productsSpend, sym, loc)}
              </div>
            </div>
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-[var(--text-muted)]">Objetivo: {member.goal}</span>
            <span
              className={`font-bold ${
                metrics.churn.level === 'HIGH' ? 'text-red-400' : metrics.churn.level === 'MEDIUM' ? 'text-amber-400' : 'text-emerald-400'
              }`}
            >
              {metrics.churn.label}
            </span>
          </div>
        </div>

        {/* Attendance Effectiveness Gauge */}
        <div className="lg:col-span-3 card p-5 flex flex-col items-center justify-center text-center">
          <div className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
            Efectividad Asistencias
          </div>
          <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
            {metrics.checkins30d} asistencias en últimos 30d
          </div>
          <div className="font-display text-4xl font-bold mt-2" style={{ color: effLabel.color }}>
            {metrics.attendanceEffectiveness}%
          </div>
          <span className="text-xs font-bold mt-1" style={{ color: effLabel.color }}>
            {effLabel.text}
          </span>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[var(--border-subtle)] pb-2">
        {[
          { id: 'subs', label: `Membresías y Pagos (${subscriptions.length})` },
          { id: 'attendance', label: `Historial Asistencias (${attendance.length})` },
          { id: 'routines', label: `Rutina Asignada (${routines.length})` },
          { id: 'assessments', label: `Evaluación Corporal (${assessments.length})` },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as typeof tab)}
            className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer transition ${
              tab === t.id
                ? 'bg-[var(--brand-primary)] text-[var(--brand-primary-fg)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'subs' && (
        <div className="grid lg:grid-cols-2 gap-4">
          <div className="card p-5 space-y-3">
            <h3 className="font-display font-bold text-sm">Historial de Membresías</h3>
            {subscriptions.map((s) => (
              <div key={String(s.id)} className="p-3.5 rounded-xl bg-[var(--bg-surface-2)] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-sm">{String(s.plan_name_snapshot)}</div>
                  <div className="text-xs text-[var(--text-muted)]">
                    {formatDateShort(String(s.start_date))} → {formatDateShort(String(s.end_date))}
                  </div>
                  <div className="text-xs mt-1">
                    Pagado: <strong className="text-emerald-400">{formatMoney(Number(s.amount_paid), sym, loc)}</strong>
                    {Number(s.balance_due) > 0 && (
                      <span className="ml-2 text-red-400 font-bold">
                        · Debe {formatMoney(Number(s.balance_due), sym, loc)}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-bold px-2 py-1 rounded bg-white/10">{String(s.status)}</span>
                  {(s.status === 'ACTIVE' || s.status === 'FROZEN') && (
                    <button
                      onClick={() => handleFreeze(Number(s.id))}
                      title="Congelar / Reactivar"
                      className="btn-secondary p-1.5 text-xs cursor-pointer"
                    >
                      <Snowflake className="w-3.5 h-3.5 text-sky-400" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="card p-5 space-y-3">
            <h3 className="font-display font-bold text-sm">Recibos y Pagos del Socio</h3>
            {sales.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">Sin tickets registrados.</p>
            ) : (
              sales.map((s) => (
                <div key={String(s.id)} className="p-3 rounded-xl bg-[var(--bg-surface-2)] flex items-center justify-between text-xs">
                  <div>
                    <div className="font-bold">{String(s.receipt_number)} · {String(s.sale_type)}</div>
                    <div className="text-[var(--text-muted)]">{formatDateTime(String(s.created_at))}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-emerald-400">{formatMoney(Number(s.amount_paid), sym, loc)}</span>
                    <button
                      onClick={() =>
                        setReceipt({
                          ...(s as unknown as ReceiptData),
                          items: [{ description: String(s.notes || s.sale_type), quantity: 1, unit_price: Number(s.total), total_price: Number(s.total) }],
                        })
                      }
                      className="p-1.5 rounded-lg hover:bg-[var(--bg-surface)] cursor-pointer"
                      title="Reimprimir ticket"
                    >
                      <Printer className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'attendance' && (
        <div className="card p-5 space-y-2">
          {attendance.map((a) => (
            <div key={String(a.id)} className="flex items-center justify-between p-2.5 rounded-xl bg-[var(--bg-surface-2)] text-xs">
              <div className="flex items-center gap-2">
                {a.access_granted ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                ) : (
                  <XCircle className="w-4 h-4 text-red-400" />
                )}
                <span>{a.access_granted ? 'Acceso concedido' : `Denegado: ${a.denial_reason}`}</span>
              </div>
              <span className="font-mono text-[var(--text-muted)]">{formatDateTime(String(a.checked_in_at))}</span>
            </div>
          ))}
        </div>
      )}

      {tab === 'routines' && (
        <div className="space-y-4">
          {routines.length === 0 ? (
            <div className="card p-8 text-center text-xs text-[var(--text-muted)]">
              <Dumbbell className="w-8 h-8 mx-auto mb-2 opacity-30" />
              No tiene rutina asignada aún. Asígnala desde el módulo de Rutinas.
            </div>
          ) : (
            routines.map((r) => (
              <div key={String(r.assignment_id)} className="card p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-display font-bold text-base">{String(r.name)}</h3>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {String(r.goal)} · {String(r.level)} · {String(r.days_per_week)} días/semana
                    </p>
                  </div>
                </div>
                <div className="grid md:grid-cols-2 gap-3">
                  {((r.blocks || []) as Array<{ dayName: string; exercises: Array<{ name: string; sets: number; reps: string; rest: string }> }>).map(
                    (blk, i) => (
                      <div key={i} className="p-3.5 rounded-xl bg-[var(--bg-surface-2)] space-y-1.5">
                        <div className="font-bold text-xs" style={{ color: gym.primaryColor }}>
                          {blk.dayName}
                        </div>
                        {blk.exercises.map((ex, j) => (
                          <div key={j} className="flex justify-between text-xs">
                            <span>{ex.name}</span>
                            <span className="font-mono text-[var(--text-muted)]">
                              {ex.sets}×{ex.reps}
                            </span>
                          </div>
                        ))}
                      </div>
                    )
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'assessments' && (
        <div className="card p-5 space-y-2.5">
          {assessments.length === 0 ? (
            <div className="text-center py-8 text-xs text-[var(--text-muted)]">
              <Activity className="w-8 h-8 mx-auto mb-2 opacity-30" />
              Sin evaluaciones físicas registradas aún.
            </div>
          ) : (
            assessments.map((a) => (
              <div key={String(a.id)} className="p-3.5 rounded-xl bg-[var(--bg-surface-2)] grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs">
                <div>
                  <div className="text-[10px] text-[var(--text-muted)]">Fecha</div>
                  <div className="font-bold">{formatDateShort(String(a.assessed_at))}</div>
                </div>
                <div>
                  <div className="text-[10px] text-[var(--text-muted)]">Peso</div>
                  <div className="font-bold">{String(a.weight_kg)} kg</div>
                </div>
                <div>
                  <div className="text-[10px] text-[var(--text-muted)]">IMC</div>
                  <div className="font-bold">{String(a.bmi)}</div>
                </div>
                <div>
                  <div className="text-[10px] text-[var(--text-muted)]">% Grasa</div>
                  <div className="font-bold">{a.body_fat_pct ? `${a.body_fat_pct}%` : '—'}</div>
                </div>
                <div>
                  <div className="text-[10px] text-[var(--text-muted)]">Músculo</div>
                  <div className="font-bold">{a.muscle_mass_kg ? `${a.muscle_mass_kg} kg` : '—'}</div>
                </div>
                <div>
                  <div className="text-[10px] text-[var(--text-muted)]">TMB (kcal)</div>
                  <div className="font-bold">{a.bmr ? String(a.bmr) : '—'}</div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Modal Abono */}
      <Modal open={showAbono} onClose={() => setShowAbono(false)} title="Registrar Abono a Saldo Pendiente" size="sm">
        <form onSubmit={handleAbono} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold mb-1">Monto a Abonar ({sym})</label>
            <input
              type="number"
              required
              className="input-field"
              value={abonoForm.amount}
              onChange={(e) => setAbonoForm({ ...abonoForm, amount: e.target.value })}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Método de Pago</label>
            <select
              className="input-field"
              value={abonoForm.paymentMethod}
              onChange={(e) => setAbonoForm({ ...abonoForm, paymentMethod: e.target.value })}
            >
              {(gym.paymentMethods || ['Efectivo', 'Nequi', 'Daviplata', 'Tarjeta']).map((pm) => (
                <option key={pm}>{pm}</option>
              ))}
            </select>
          </div>
          <button type="submit" className="btn-primary w-full py-2.5 text-sm cursor-pointer">
            Registrar Abono e Imprimir Recibo
          </button>
        </form>
      </Modal>

      {/* Modal Renew */}
      <Modal open={showRenew} onClose={() => setShowRenew(false)} title="Renovar / Asignar Plan" size="sm">
        <form onSubmit={handleRenew} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold mb-1">Plan</label>
            <select
              className="input-field"
              value={renewForm.planId}
              onChange={(e) => {
                const p = plans.find((x) => String(x.id) === e.target.value);
                setRenewForm({ ...renewForm, planId: e.target.value, amountPaid: p ? String(p.price) : '' });
              }}
            >
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — {formatMoney(p.price, sym, loc)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Monto Pagado Hoy ({sym})</label>
            <input
              type="number"
              className="input-field"
              value={renewForm.amountPaid}
              onChange={(e) => setRenewForm({ ...renewForm, amountPaid: e.target.value })}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Método de Pago</label>
            <select
              className="input-field"
              value={renewForm.paymentMethod}
              onChange={(e) => setRenewForm({ ...renewForm, paymentMethod: e.target.value })}
            >
              {(gym.paymentMethods || ['Efectivo', 'Nequi', 'Daviplata', 'Tarjeta']).map((pm) => (
                <option key={pm}>{pm}</option>
              ))}
            </select>
          </div>
          <button type="submit" className="btn-primary w-full py-2.5 text-sm cursor-pointer">
            Activar Membresía
          </button>
        </form>
      </Modal>

      <MemberCardQRModal
        open={showQR}
        onClose={() => setShowQR(false)}
        member={{
          fullName: member.fullName,
          memberCode: member.memberCode,
          qrToken: member.qrToken,
          phone: member.phone,
          photoUrl: member.photoUrl,
          planName: subscriptions[0] ? String(subscriptions[0].plan_name_snapshot) : null,
          endDate: subscriptions[0] ? String(subscriptions[0].end_date) : null,
        }}
      />
      <ThermalReceiptModal receipt={receipt} onClose={() => setReceipt(null)} />
    </div>
  );
}
