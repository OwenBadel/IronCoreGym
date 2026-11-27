import React, { useEffect, useState, useCallback } from 'react';
import { Activity, Plus, Calculator } from 'lucide-react';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip } from 'recharts';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { Modal } from '../components/Modal';
import { formatDateShort } from '../utils/format';

export function AssessmentsPage() {
  const { gym } = useAuth();
  const { toast } = useTheme();
  const [members, setMembers] = useState<Array<{ id: number; fullName: string; memberCode: string }>>([]);
  const [selectedMemberId, setSelectedMemberId] = useState<string>('');
  const [assessments, setAssessments] = useState<Array<Record<string, unknown>>>([]);
  const [showNew, setShowNew] = useState(false);

  const [form, setForm] = useState({
    memberId: '',
    weightKg: 75,
    heightCm: 175,
    bodyFatPct: 18,
    muscleMassKg: 35,
    chestCm: 98,
    waistCm: 82,
    hipCm: 96,
    armCm: 34,
    thighCm: 56,
    notes: '',
  });

  const loadMembers = useCallback(async () => {
    const res = await apiFetch<{ members: Array<{ id: number; fullName: string; memberCode: string }> }>('/api/members');
    setMembers(res.members);
    if (res.members[0] && !selectedMemberId) {
      setSelectedMemberId(String(res.members[0].id));
      setForm((f) => ({ ...f, memberId: String(res.members[0].id) }));
    }
  }, [selectedMemberId]);

  const loadAssessments = useCallback(async () => {
    const url = selectedMemberId ? `/api/assessments?memberId=${selectedMemberId}` : '/api/assessments';
    const res = await apiFetch<{ assessments: Array<Record<string, unknown>> }>(url);
    setAssessments(res.assessments);
  }, [selectedMemberId]);

  useEffect(() => {
    loadMembers();
  }, [loadMembers]);

  useEffect(() => {
    loadAssessments();
  }, [loadAssessments]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/assessments', { method: 'POST', body: { ...form, memberId: Number(form.memberId || selectedMemberId) } });
      toast('Evaluación corporal guardada (IMC, TMB e ICC calculados)');
      setShowNew(false);
      loadAssessments();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  // Live preview calculator
  const liveBmi = form.heightCm > 0 ? (form.weightKg / Math.pow(form.heightCm / 100, 2)).toFixed(1) : '0';
  const liveWhr = form.hipCm > 0 ? (form.waistCm / form.hipCm).toFixed(2) : '0';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <Activity className="w-6 h-6" style={{ color: gym?.primaryColor }} />
            Evaluación Física y Composición Corporal
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Seguimiento de peso, IMC, % grasa, masa muscular, perímetros y cálculo automático de TMB (calorías basales) e ICC.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select className="input-field text-xs w-56" value={selectedMemberId} onChange={(e) => setSelectedMemberId(e.target.value)}>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                #{m.memberCode} · {m.fullName}
              </option>
            ))}
          </select>
          <button
            onClick={() => {
              setForm((f) => ({ ...f, memberId: selectedMemberId }));
              setShowNew(true);
            }}
            className="btn-primary px-4 py-2 text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Nueva Medición
          </button>
        </div>
      </div>

      {/* Evolution Chart */}
      <div className="card p-5">
        <h3 className="font-display font-bold text-sm mb-3">Evolución Histórica (Peso kg vs % Grasa vs Músculo kg)</h3>
        {assessments.length === 0 ? (
          <div className="py-10 text-center text-xs text-[var(--text-muted)]">
            No hay mediciones registradas para este socio aún.
          </div>
        ) : (
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={assessments}>
                <XAxis dataKey="assessed_at" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} />
                <Tooltip contentStyle={{ background: '#11161f', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 12, fontSize: 12 }} />
                <Line type="monotone" dataKey="weight_kg" name="Peso (kg)" stroke={gym?.primaryColor || '#a3e635'} strokeWidth={2.5} />
                <Line type="monotone" dataKey="muscle_mass_kg" name="Músculo (kg)" stroke="#38bdf8" strokeWidth={2} />
                <Line type="monotone" dataKey="body_fat_pct" name="% Grasa" stroke="#f97316" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Assessments Table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[var(--bg-surface-2)] text-[var(--text-secondary)] uppercase text-[11px]">
              <tr>
                <th className="text-left px-4 py-3">Fecha</th>
                <th className="text-right px-4 py-3">Peso</th>
                <th className="text-right px-4 py-3">IMC</th>
                <th className="text-right px-4 py-3">% Grasa</th>
                <th className="text-right px-4 py-3">Músculo</th>
                <th className="text-right px-4 py-3">Cintura / Cadera</th>
                <th className="text-right px-4 py-3">TMB (kcal)</th>
                <th className="text-left px-4 py-3">Notas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {assessments.map((a) => (
                <tr key={String(a.id)}>
                  <td className="px-4 py-3 font-bold">{formatDateShort(String(a.assessed_at))}</td>
                  <td className="px-4 py-3 text-right font-mono">{String(a.weight_kg)} kg</td>
                  <td className="px-4 py-3 text-right font-mono">{String(a.bmi)}</td>
                  <td className="px-4 py-3 text-right font-mono text-amber-400">{a.body_fat_pct ? `${a.body_fat_pct}%` : '—'}</td>
                  <td className="px-4 py-3 text-right font-mono text-sky-400">{a.muscle_mass_kg ? `${a.muscle_mass_kg} kg` : '—'}</td>
                  <td className="px-4 py-3 text-right font-mono">{String(a.waist_cm || '—')} / {String(a.hip_cm || '—')} cm</td>
                  <td className="px-4 py-3 text-right font-mono text-emerald-400">{String(a.bmr || '—')}</td>
                  <td className="px-4 py-3 text-[var(--text-secondary)]">{String(a.notes || '—')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={showNew} onClose={() => setShowNew(false)} title="Nueva Evaluación Física" size="lg">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="p-3 rounded-xl bg-[var(--bg-surface-2)] flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 font-bold"><Calculator className="w-4 h-4 text-sky-400" /> Cálculo en vivo:</span>
            <span>IMC: <strong>{liveBmi}</strong> · ICC (Cintura/Cadera): <strong>{liveWhr}</strong></span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div><label className="block text-xs mb-1">Peso (kg) *</label><input type="number" step="0.1" required className="input-field" value={form.weightKg} onChange={(e) => setForm({ ...form, weightKg: Number(e.target.value) })} /></div>
            <div><label className="block text-xs mb-1">Estatura (cm) *</label><input type="number" required className="input-field" value={form.heightCm} onChange={(e) => setForm({ ...form, heightCm: Number(e.target.value) })} /></div>
            <div><label className="block text-xs mb-1">% Grasa</label><input type="number" step="0.1" className="input-field" value={form.bodyFatPct} onChange={(e) => setForm({ ...form, bodyFatPct: Number(e.target.value) })} /></div>
            <div><label className="block text-xs mb-1">Masa Muscular (kg)</label><input type="number" step="0.1" className="input-field" value={form.muscleMassKg} onChange={(e) => setForm({ ...form, muscleMassKg: Number(e.target.value) })} /></div>
            <div><label className="block text-xs mb-1">Cintura (cm)</label><input type="number" step="0.1" className="input-field" value={form.waistCm} onChange={(e) => setForm({ ...form, waistCm: Number(e.target.value) })} /></div>
            <div><label className="block text-xs mb-1">Cadera (cm)</label><input type="number" step="0.1" className="input-field" value={form.hipCm} onChange={(e) => setForm({ ...form, hipCm: Number(e.target.value) })} /></div>
            <div><label className="block text-xs mb-1">Pecho (cm)</label><input type="number" step="0.1" className="input-field" value={form.chestCm} onChange={(e) => setForm({ ...form, chestCm: Number(e.target.value) })} /></div>
            <div><label className="block text-xs mb-1">Brazo (cm)</label><input type="number" step="0.1" className="input-field" value={form.armCm} onChange={(e) => setForm({ ...form, armCm: Number(e.target.value) })} /></div>
            <div><label className="block text-xs mb-1">Muslo (cm)</label><input type="number" step="0.1" className="input-field" value={form.thighCm} onChange={(e) => setForm({ ...form, thighCm: Number(e.target.value) })} /></div>
          </div>
          <input className="input-field text-xs" placeholder="Observaciones del evaluador..." value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          <button type="submit" className="btn-primary w-full py-2.5 text-sm cursor-pointer">Guardar Evaluación</button>
        </form>
      </Modal>
    </div>
  );
}
