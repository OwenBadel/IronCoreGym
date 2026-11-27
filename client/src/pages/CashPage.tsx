import React, { useEffect, useState, useCallback } from 'react';
import {
  Wallet,
  Plus,
  Lock,
  Unlock,
  ArrowUpCircle,
  ArrowDownCircle,
  Tag,
} from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { Modal } from '../components/Modal';
import { formatDateTime, formatMoney } from '../utils/format';

interface CashOverview {
  currentShift: {
    id: number;
    opened_at: string;
    opened_by_name: string;
    opening_cash: number;
    summary: {
      totalIncome: number;
      totalExpense: number;
      netTotal: number;
      cashIncome: number;
      cashExpense: number;
      expectedCash: number;
      byMethod: Record<string, { income: number; expense: number; net: number }>;
    };
  } | null;
  shiftsHistory: Array<{
    id: number;
    opened_at: string;
    closed_at: string;
    opened_by_name: string;
    closed_by_name: string;
    opening_cash: number;
    expected_cash: number;
    counted_cash: number;
    difference: number;
    total_income: number;
    total_expense: number;
  }>;
  movements: Array<{
    id: number;
    concept_name: string;
    type: 'INCOME' | 'EXPENSE';
    payment_method: string;
    amount: number;
    notes: string;
    user_name: string;
    created_at: string;
  }>;
  concepts: Array<{ id: number; name: string; type: 'INCOME' | 'EXPENSE'; is_system: number }>;
}

export function CashPage() {
  const { gym } = useAuth();
  const { toast } = useTheme();
  const [data, setData] = useState<CashOverview | null>(null);

  const [showOpen, setShowOpen] = useState(false);
  const [showClose, setShowClose] = useState(false);
  const [showMov, setShowMov] = useState(false);
  const [showConcept, setShowConcept] = useState(false);

  const [openingCash, setOpeningCash] = useState(200000);
  const [countedCash, setCountedCash] = useState('');
  const [closeNotes, setCloseNotes] = useState('');

  const [movForm, setMovForm] = useState({
    type: 'EXPENSE' as 'INCOME' | 'EXPENSE',
    conceptId: '',
    paymentMethod: 'Efectivo',
    amount: '',
    notes: '',
  });
  const [conceptForm, setConceptForm] = useState({ name: '', type: 'EXPENSE' as 'INCOME' | 'EXPENSE' });

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<CashOverview>('/api/cash/overview');
      setData(res);
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleOpenShift = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/cash/shifts/open', { method: 'POST', body: { openingCash } });
      toast('Caja abierta para este turno');
      setShowOpen(false);
      load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleCloseShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data?.currentShift) return;
    try {
      await apiFetch(`/api/cash/shifts/${data.currentShift.id}/close`, {
        method: 'POST',
        body: { countedCash: Number(countedCash), notes: closeNotes },
      });
      toast('Corte de caja realizado y cerrado correctamente');
      setShowClose(false);
      load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/cash/movements', {
        method: 'POST',
        body: {
          type: movForm.type,
          conceptId: movForm.conceptId ? Number(movForm.conceptId) : undefined,
          paymentMethod: movForm.paymentMethod,
          amount: Number(movForm.amount),
          notes: movForm.notes,
        },
      });
      toast('Movimiento registrado en caja');
      setShowMov(false);
      setMovForm({ type: 'EXPENSE', conceptId: '', paymentMethod: 'Efectivo', amount: '', notes: '' });
      load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleConcept = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/cash/concepts', { method: 'POST', body: conceptForm });
      toast('Concepto personalizado creado');
      setShowConcept(false);
      setConceptForm({ name: '', type: 'EXPENSE' });
      load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  if (!data || !gym) {
    return <div className="p-8 text-center text-[var(--text-muted)]">Cargando módulo de caja...</div>;
  }

  const sym = gym.currencySymbol || '$';
  const loc = gym.locale || 'es-CO';
  const shift = data.currentShift;
  const diffPreview = shift && countedCash !== '' ? Number(countedCash) - shift.summary.expectedCash : 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <Wallet className="w-6 h-6" style={{ color: gym.primaryColor }} />
            Caja, Movimientos y Corte por Turnos
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Control exacto del efectivo en cajón, transferencias separadas, gastos operativos y arqueo de cierre.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => setShowConcept(true)} className="btn-secondary px-3.5 py-2 text-xs flex items-center gap-1.5 cursor-pointer">
            <Tag className="w-3.5 h-3.5" />
            Nuevo Concepto
          </button>
          <button onClick={() => setShowMov(true)} className="btn-secondary px-3.5 py-2 text-xs flex items-center gap-1.5 cursor-pointer">
            <Plus className="w-4 h-4" />
            Registrar Ingreso / Gasto
          </button>
          {shift ? (
            <button
              onClick={() => {
                setCountedCash(String(shift.summary.expectedCash));
                setShowClose(true);
              }}
              className="btn-primary px-4 py-2 text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Lock className="w-4 h-4" />
              Realizar Corte de Caja
            </button>
          ) : (
            <button onClick={() => setShowOpen(true)} className="btn-primary px-4 py-2 text-xs flex items-center gap-1.5 cursor-pointer">
              <Unlock className="w-4 h-4" />
              Abrir Caja
            </button>
          )}
        </div>
      </div>

      {/* Active Shift Dashboard */}
      {shift ? (
        <div className="card p-5 space-y-4 border-emerald-500/30">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
              <span className="font-display font-bold text-sm">
                Turno de Caja Abierto · Abrió: {shift.opened_by_name} ({formatDateTime(shift.opened_at)})
              </span>
            </div>
            <span className="text-xs text-[var(--text-muted)]">
              Solo los movimientos en <strong>Efectivo</strong> alteran el efectivo físico en caja.
            </span>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="p-3.5 rounded-xl bg-[var(--bg-surface-2)]">
              <div className="text-[11px] text-[var(--text-muted)]">Base Inicial Efectivo</div>
              <div className="font-display text-xl font-bold mt-0.5">{formatMoney(shift.opening_cash, sym, loc)}</div>
            </div>
            <div className="p-3.5 rounded-xl bg-[var(--bg-surface-2)]">
              <div className="text-[11px] text-[var(--text-muted)]">Ingresos del Turno (Todos)</div>
              <div className="font-display text-xl font-bold mt-0.5 text-emerald-400">
                +{formatMoney(shift.summary.totalIncome, sym, loc)}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-[var(--bg-surface-2)]">
              <div className="text-[11px] text-[var(--text-muted)]">Egresos del Turno</div>
              <div className="font-display text-xl font-bold mt-0.5 text-red-400">
                -{formatMoney(shift.summary.totalExpense, sym, loc)}
              </div>
            </div>
            <div className="p-3.5 rounded-xl border border-[var(--brand-primary)]/40 bg-[var(--brand-primary)]/10">
              <div className="text-[11px] font-semibold">Efectivo Esperado en Cajón</div>
              <div className="font-display text-2xl font-bold mt-0.5" style={{ color: gym.primaryColor }}>
                {formatMoney(shift.summary.expectedCash, sym, loc)}
              </div>
            </div>
          </div>

          {/* Breakdown by Payment Method */}
          <div className="flex flex-wrap gap-2">
            {Object.entries(shift.summary.byMethod).map(([method, vals]) => (
              <div key={method} className="px-3 py-1.5 rounded-xl bg-[var(--bg-surface-2)] text-xs flex items-center gap-2">
                <span className="font-bold">{method}:</span>
                <span className="text-emerald-400 font-mono">+{formatMoney(vals.income, sym, loc)}</span>
                {vals.expense > 0 && <span className="text-red-400 font-mono">-{formatMoney(vals.expense, sym, loc)}</span>}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="card p-6 text-center border-dashed">
          <p className="text-sm text-[var(--text-secondary)]">No hay un turno de caja abierto actualmente.</p>
          <button onClick={() => setShowOpen(true)} className="btn-primary px-5 py-2 text-xs mt-3 cursor-pointer">
            Abrir Turno de Caja Ahora
          </button>
        </div>
      )}

      {/* Movements Table */}
      <div className="card overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] font-display font-bold text-sm">
          Bitácora de Movimientos Financieros
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[var(--bg-surface-2)] text-[11px] uppercase text-[var(--text-secondary)]">
              <tr>
                <th className="text-left px-4 py-2.5">Fecha</th>
                <th className="text-left px-4 py-2.5">Concepto</th>
                <th className="text-left px-4 py-2.5">Método</th>
                <th className="text-left px-4 py-2.5">Detalle / Responsable</th>
                <th className="text-right px-4 py-2.5">Monto</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
              {data.movements.slice(0, 30).map((m) => (
                <tr key={m.id} className="hover:bg-[var(--bg-surface-hover)]/40">
                  <td className="px-4 py-2.5 font-mono text-[11px] text-[var(--text-muted)]">{formatDateTime(m.created_at)}</td>
                  <td className="px-4 py-2.5 font-semibold flex items-center gap-1.5">
                    {m.type === 'INCOME' ? (
                      <ArrowUpCircle className="w-4 h-4 text-emerald-400 shrink-0" />
                    ) : (
                      <ArrowDownCircle className="w-4 h-4 text-red-400 shrink-0" />
                    )}
                    {m.concept_name}
                  </td>
                  <td className="px-4 py-2.5">{m.payment_method}</td>
                  <td className="px-4 py-2.5 text-[var(--text-secondary)]">
                    {m.notes || '—'} <span className="text-[var(--text-muted)]">({m.user_name || 'Sistema'})</span>
                  </td>
                  <td className={`px-4 py-2.5 text-right font-mono font-bold ${m.type === 'INCOME' ? 'text-emerald-400' : 'text-red-400'}`}>
                    {m.type === 'INCOME' ? '+' : '-'}
                    {formatMoney(m.amount, sym, loc)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Closed Shifts History */}
      {data.shiftsHistory.length > 0 && (
        <div className="card p-5 space-y-2.5">
          <h3 className="font-display font-bold text-sm">Historial de Cortes de Caja</h3>
          {data.shiftsHistory.map((s) => (
            <div key={s.id} className="p-3 rounded-xl bg-[var(--bg-surface-2)] flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <div className="font-bold">Corte #{s.id} · Cerró: {s.closed_by_name}</div>
                <div className="text-[var(--text-muted)]">
                  {formatDateTime(s.opened_at)} → {formatDateTime(s.closed_at)}
                </div>
              </div>
              <div className="flex items-center gap-4">
                <span>Esperado: <strong>{formatMoney(s.expected_cash, sym, loc)}</strong></span>
                <span>Contado: <strong>{formatMoney(s.counted_cash, sym, loc)}</strong></span>
                <span className={`font-bold ${s.difference === 0 ? 'text-emerald-400' : s.difference > 0 ? 'text-sky-400' : 'text-red-400'}`}>
                  Dif: {formatMoney(s.difference, sym, loc)}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modals */}
      <Modal open={showOpen} onClose={() => setShowOpen(false)} title="Abrir Turno de Caja" size="sm">
        <form onSubmit={handleOpenShift} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold mb-1">Base Inicial en Efectivo ({sym})</label>
            <input type="number" required className="input-field font-mono text-lg" value={openingCash} onChange={(e) => setOpeningCash(Number(e.target.value))} />
          </div>
          <button type="submit" className="btn-primary w-full py-2.5 text-sm cursor-pointer">Abrir Caja</button>
        </form>
      </Modal>

      <Modal open={showClose} onClose={() => setShowClose(false)} title="Realizar Corte / Arqueo de Caja" size="sm">
        <form onSubmit={handleCloseShift} className="space-y-4">
          <div className="p-3.5 rounded-xl bg-[var(--bg-surface-2)] space-y-1 text-xs">
            <div className="flex justify-between"><span>Base inicial:</span><strong>{formatMoney(shift?.opening_cash, sym, loc)}</strong></div>
            <div className="flex justify-between"><span>Ingresos efectivo:</span><strong className="text-emerald-400">+{formatMoney(shift?.summary.cashIncome, sym, loc)}</strong></div>
            <div className="flex justify-between"><span>Egresos efectivo:</span><strong className="text-red-400">-{formatMoney(shift?.summary.cashExpense, sym, loc)}</strong></div>
            <div className="flex justify-between text-sm font-bold pt-1 border-t border-[var(--border-subtle)]">
              <span>Efectivo esperado:</span>
              <span style={{ color: gym.primaryColor }}>{formatMoney(shift?.summary.expectedCash, sym, loc)}</span>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Efectivo Físico Contado ({sym})</label>
            <input type="number" required className="input-field font-mono text-lg font-bold" value={countedCash} onChange={(e) => setCountedCash(e.target.value)} />
          </div>
          <div className={`p-3 rounded-xl text-xs font-bold text-center ${diffPreview === 0 ? 'bg-emerald-500/15 text-emerald-300' : diffPreview > 0 ? 'bg-sky-500/15 text-sky-300' : 'bg-red-500/15 text-red-300'}`}>
            {diffPreview === 0 ? '✓ Caja cuadrada exacto' : diffPreview > 0 ? `Sobrante: +${formatMoney(diffPreview, sym, loc)}` : `Faltante: ${formatMoney(diffPreview, sym, loc)}`}
          </div>
          <input className="input-field text-xs" placeholder="Observaciones del cierre..." value={closeNotes} onChange={(e) => setCloseNotes(e.target.value)} />
          <button type="submit" className="btn-primary w-full py-2.5 text-sm cursor-pointer">Cerrar Turno y Guardar Corte</button>
        </form>
      </Modal>

      <Modal open={showMov} onClose={() => setShowMov(false)} title="Registrar Movimiento de Caja" size="sm">
        <form onSubmit={handleMovement} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setMovForm({ ...movForm, type: 'INCOME', conceptId: '' })} className={`py-2 rounded-xl text-xs font-bold cursor-pointer ${movForm.type === 'INCOME' ? 'bg-emerald-500 text-black' : 'btn-secondary'}`}>
              + Ingreso
            </button>
            <button type="button" onClick={() => setMovForm({ ...movForm, type: 'EXPENSE', conceptId: '' })} className={`py-2 rounded-xl text-xs font-bold cursor-pointer ${movForm.type === 'EXPENSE' ? 'bg-red-500 text-white' : 'btn-secondary'}`}>
              - Egreso / Gasto
            </button>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Concepto</label>
            <select className="input-field" value={movForm.conceptId} onChange={(e) => setMovForm({ ...movForm, conceptId: e.target.value })}>
              <option value="">— Seleccionar concepto —</option>
              {data.concepts
                .filter((c) => c.type === movForm.type)
                .map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Monto ({sym}) *</label>
              <input type="number" required className="input-field font-mono" value={movForm.amount} onChange={(e) => setMovForm({ ...movForm, amount: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Método</label>
              <select className="input-field" value={movForm.paymentMethod} onChange={(e) => setMovForm({ ...movForm, paymentMethod: e.target.value })}>
                {(gym.paymentMethods || ['Efectivo', 'Nequi', 'Transferencia']).map((pm) => <option key={pm}>{pm}</option>)}
              </select>
            </div>
          </div>
          <input className="input-field text-xs" placeholder="Descripción o nota..." value={movForm.notes} onChange={(e) => setMovForm({ ...movForm, notes: e.target.value })} />
          <button type="submit" className="btn-primary w-full py-2.5 text-sm cursor-pointer">Guardar Movimiento</button>
        </form>
      </Modal>

      <Modal open={showConcept} onClose={() => setShowConcept(false)} title="Nuevo Concepto Personalizado" subtitle="Ej. Alquiler de lockers, pago de luz, mantenimiento, clases privadas." size="sm">
        <form onSubmit={handleConcept} className="space-y-3.5">
          <input required className="input-field" placeholder="Nombre del concepto" value={conceptForm.name} onChange={(e) => setConceptForm({ ...conceptForm, name: e.target.value })} />
          <select className="input-field" value={conceptForm.type} onChange={(e) => setConceptForm({ ...conceptForm, type: e.target.value as 'INCOME' | 'EXPENSE' })}>
            <option value="INCOME">Ingreso</option>
            <option value="EXPENSE">Egreso / Gasto</option>
          </select>
          <button type="submit" className="btn-primary w-full py-2.5 text-sm cursor-pointer">Crear Concepto</button>
        </form>
      </Modal>
    </div>
  );
}
