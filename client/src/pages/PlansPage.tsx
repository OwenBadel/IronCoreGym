import React, { useEffect, useState, useCallback } from 'react';
import { CreditCard, Plus, Clock, Trash2, Edit2, Star, Ticket } from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { Modal } from '../components/Modal';
import { DAY_SHORT, formatMoney } from '../utils/format';
import type { ScheduleWindow } from '../types';

interface PlanItem {
  id: number;
  name: string;
  description: string;
  durationType: 'DAYS' | 'WEEKS' | 'MONTHS' | 'SESSIONS';
  durationValue: number;
  price: number;
  enrollmentFee: number;
  sessionsLimit: number | null;
  scheduleRestrictions: ScheduleWindow[];
  color: string;
  isFeatured: boolean;
  isActive: boolean;
  activeSubscribers: number;
}

export function PlansPage() {
  const { user, gym, refreshSession } = useAuth();
  const { toast } = useTheme();
  const [plans, setPlans] = useState<PlanItem[]>([]);
  const [dayPassPrice, setDayPassPrice] = useState(15000);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);

  const [form, setForm] = useState({
    name: '',
    description: '',
    durationType: 'MONTHS' as PlanItem['durationType'],
    durationValue: 1,
    price: 90000,
    enrollmentFee: 0,
    sessionsLimit: '',
    color: '#a3e635',
    isFeatured: false,
    scheduleRestrictions: [] as ScheduleWindow[],
  });

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ plans: PlanItem[]; dayPassPrice: number }>('/api/plans');
      setPlans(res.plans);
      setDayPassPrice(res.dayPassPrice);
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const openNew = () => {
    setEditingId(null);
    setForm({
      name: '',
      description: '',
      durationType: 'MONTHS',
      durationValue: 1,
      price: 90000,
      enrollmentFee: 0,
      sessionsLimit: '',
      color: gym?.primaryColor || '#a3e635',
      isFeatured: false,
      scheduleRestrictions: [],
    });
    setModalOpen(true);
  };

  const openEdit = (p: PlanItem) => {
    setEditingId(p.id);
    setForm({
      name: p.name,
      description: p.description,
      durationType: p.durationType,
      durationValue: p.durationValue,
      price: p.price,
      enrollmentFee: p.enrollmentFee,
      sessionsLimit: p.sessionsLimit ? String(p.sessionsLimit) : '',
      color: p.color,
      isFeatured: p.isFeatured,
      scheduleRestrictions: p.scheduleRestrictions || [],
    });
    setModalOpen(true);
  };

  const toggleDayRestriction = (day: number) => {
    setForm((prev) => {
      const exists = prev.scheduleRestrictions.some((r) => r.day === day);
      if (exists) {
        return { ...prev, scheduleRestrictions: prev.scheduleRestrictions.filter((r) => r.day !== day) };
      }
      return {
        ...prev,
        scheduleRestrictions: [...prev.scheduleRestrictions, { day, start: '06:00', end: '12:00' }].sort(
          (a, b) => a.day - b.day
        ),
      };
    });
  };

  const updateWindow = (day: number, field: 'start' | 'end', val: string) => {
    setForm((prev) => ({
      ...prev,
      scheduleRestrictions: prev.scheduleRestrictions.map((r) => (r.day === day ? { ...r, [field]: val } : r)),
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        ...form,
        sessionsLimit: form.durationType === 'SESSIONS' ? Number(form.sessionsLimit || form.durationValue) : null,
      };
      if (editingId) {
        await apiFetch(`/api/plans/${editingId}`, { method: 'PUT', body: payload });
        toast('Plan actualizado');
      } else {
        await apiFetch('/api/plans', { method: 'POST', body: payload });
        toast('Plan creado');
      }
      setModalOpen(false);
      load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleSaveDayPass = async () => {
    try {
      await apiFetch('/api/settings', { method: 'PUT', body: { dayPassPrice } });
      await refreshSession();
      toast('Valor de Pase Diario / Visita actualizado');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('¿Eliminar este plan?')) return;
    try {
      await apiFetch(`/api/plans/${id}`, { method: 'DELETE' });
      toast('Plan eliminado');
      load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const sym = gym?.currencySymbol || '$';
  const loc = gym?.locale || 'es-CO';

  const durationText = (p: PlanItem) => {
    if (p.durationType === 'DAYS') return `${p.durationValue} día(s)`;
    if (p.durationType === 'WEEKS') return `${p.durationValue} semana(s)`;
    if (p.durationType === 'SESSIONS') return `${p.sessionsLimit || p.durationValue} sesiones`;
    return `${p.durationValue} mes(es)`;
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <CreditCard className="w-6 h-6" style={{ color: gym?.primaryColor }} />
            Planes, Tarifas y Restricciones de Horario
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Edita precios sin tocar código: mensualidades, quincenales, tiqueteras por sesiones y planes con horario restringido.
          </p>
        </div>
        <button onClick={openNew} className="btn-primary px-4 py-2.5 text-sm flex items-center gap-2 cursor-pointer">
          <Plus className="w-4 h-4" />
          Nuevo Plan
        </button>
      </div>

      {/* Day Pass Price Config Card */}
      <div className="card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center">
            <Ticket className="w-5 h-5" />
          </div>
          <div>
            <div className="font-bold text-sm">Tarifa de Visita Diaria / Pase Libre (Sin registro)</div>
            <div className="text-xs text-[var(--text-muted)]">Se usa al cobrar visitas ocasionales en el Kiosco de Acceso.</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="number"
            className="input-field w-36 font-mono font-bold"
            value={dayPassPrice}
            onChange={(e) => setDayPassPrice(Number(e.target.value))}
          />
          <button onClick={handleSaveDayPass} className="btn-secondary px-4 py-2 text-xs cursor-pointer">
            Actualizar Tarifa
          </button>
        </div>
      </div>

      {/* Plans Grid */}
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        {plans.map((p) => (
          <div key={p.id} className="card p-5 flex flex-col justify-between gap-4 relative overflow-hidden">
            <div className="h-1.5 absolute top-0 left-0 right-0" style={{ background: p.color }} />
            <div>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5">
                    <h3 className="font-display font-bold text-lg">{p.name}</h3>
                    {p.isFeatured && <Star className="w-4 h-4 text-amber-400 fill-amber-400" />}
                  </div>
                  <span className="text-xs text-[var(--text-muted)]">{durationText(p)}</span>
                </div>
                <div className="text-right">
                  <div className="font-display text-2xl font-bold" style={{ color: p.color }}>
                    {formatMoney(p.price, sym, loc)}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">{p.activeSubscribers} socios activos</div>
                </div>
              </div>

              {p.description && <p className="text-xs text-[var(--text-secondary)] mt-3">{p.description}</p>}

              <div className="mt-4 p-3 rounded-xl bg-[var(--bg-surface-2)] text-xs">
                <div className="flex items-center gap-1.5 font-semibold mb-1">
                  <Clock className="w-3.5 h-3.5 text-sky-400" />
                  Horarios de Acceso:
                </div>
                {p.scheduleRestrictions.length === 0 ? (
                  <span className="text-emerald-400">Acceso libre en todo horario del gimnasio</span>
                ) : (
                  <div className="flex flex-wrap gap-1 mt-1">
                    {p.scheduleRestrictions.map((r) => (
                      <span key={r.day} className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 text-[10px] font-mono">
                        {DAY_SHORT[r.day]} {r.start}-{r.end}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--border-subtle)]">
              <button onClick={() => openEdit(p)} className="btn-secondary px-3 py-1.5 text-xs flex items-center gap-1 cursor-pointer">
                <Edit2 className="w-3.5 h-3.5" />
                Editar
              </button>
              {(user?.isSuperadmin || user?.permissions.can_delete) && (
                <button
                  onClick={() => handleDelete(p.id)}
                  className="p-1.5 rounded-lg text-red-400 hover:bg-red-500/15 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Create/Edit Plan Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Editar Plan de Membresía' : 'Crear Plan de Membresía'}
        size="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold mb-1">Nombre del Plan *</label>
              <input required className="input-field" placeholder="Ej. Mensualidad Full" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Precio ({sym}) *</label>
              <input type="number" required className="input-field" value={form.price} onChange={(e) => setForm({ ...form, price: Number(e.target.value) })} />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Tipo de Duración</label>
              <select className="input-field" value={form.durationType} onChange={(e) => setForm({ ...form, durationType: e.target.value as PlanItem['durationType'] })}>
                <option value="MONTHS">Meses (mensual, bimestral, anual)</option>
                <option value="WEEKS">Semanas (semanal, quincenal)</option>
                <option value="DAYS">Días (pase 3 días, 5 días)</option>
                <option value="SESSIONS">Tiquetera por Sesiones</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">
                {form.durationType === 'SESSIONS' ? 'Cantidad de Sesiones' : 'Cantidad (meses/semanas/días)'}
              </label>
              <input
                type="number"
                min={1}
                className="input-field"
                value={form.durationValue}
                onChange={(e) => setForm({ ...form, durationValue: Number(e.target.value), sessionsLimit: e.target.value })}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold mb-1">Descripción / Beneficios</label>
              <input className="input-field" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>
            <div className="flex items-center gap-4">
              <div>
                <label className="block text-xs font-semibold mb-1">Color de Tarjeta</label>
                <input type="color" value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} className="w-10 h-9 rounded cursor-pointer bg-transparent" />
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer mt-4">
                <input type="checkbox" checked={form.isFeatured} onChange={(e) => setForm({ ...form, isFeatured: e.target.checked })} />
                Destacar en Mini-Web Pública
              </label>
            </div>
          </div>

          {/* Schedule Restriction Editor (Hdeleon / Trainingym!) */}
          <div className="p-4 rounded-xl bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] space-y-3">
            <div>
              <div className="text-xs font-bold">Restricción de Horario por Día (Opcional)</div>
              <p className="text-[11px] text-[var(--text-muted)]">
                Si dejas todos los días sin marcar, el plan permite acceso en cualquier horario. Marca días para restringir (ej. Plan Estudiantil Mañanas).
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {DAY_SHORT.map((lbl, idx) => {
                const selected = form.scheduleRestrictions.some((r) => r.day === idx);
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => toggleDayRestriction(idx)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                      selected
                        ? 'bg-sky-500 text-black'
                        : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)]'
                    }`}
                  >
                    {lbl}
                  </button>
                );
              })}
            </div>
            {form.scheduleRestrictions.length > 0 && (
              <div className="grid sm:grid-cols-2 gap-2 pt-2">
                {form.scheduleRestrictions.map((r) => (
                  <div key={r.day} className="flex items-center gap-2 text-xs bg-[var(--bg-surface)] p-2 rounded-lg">
                    <span className="font-bold w-10">{DAY_SHORT[r.day]}</span>
                    <input type="time" className="input-field py-1 text-xs" value={r.start} onChange={(e) => updateWindow(r.day, 'start', e.target.value)} />
                    <span>a</span>
                    <input type="time" className="input-field py-1 text-xs" value={r.end} onChange={(e) => updateWindow(r.day, 'end', e.target.value)} />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary px-4 py-2 text-sm cursor-pointer">
              Cancelar
            </button>
            <button type="submit" className="btn-primary px-5 py-2 text-sm cursor-pointer">
              Guardar Plan
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
