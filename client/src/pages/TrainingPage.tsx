import React, { useEffect, useState, useCallback } from 'react';
import { Dumbbell, Plus, UserPlus, Search, Trash2 } from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { Modal } from '../components/Modal';

interface ExerciseItem {
  id: number;
  name: string;
  muscle_group: string;
  equipment: string;
  difficulty: string;
  instructions: string;
}

interface RoutineItem {
  id: number;
  name: string;
  goal: string;
  level: string;
  daysPerWeek: number;
  description: string;
  assignedCount: number;
  blocks: Array<{
    dayName: string;
    exercises: Array<{ name: string; sets: number; reps: string; rest: string; notes?: string }>;
  }>;
}

export function TrainingPage() {
  const { gym, user } = useAuth();
  const { toast } = useTheme();
  const [tab, setTab] = useState<'routines' | 'exercises'>('routines');
  const [routines, setRoutines] = useState<RoutineItem[]>([]);
  const [exercises, setExercises] = useState<ExerciseItem[]>([]);
  const [members, setMembers] = useState<Array<{ id: number; fullName: string; memberCode: string }>>([]);
  const [muscleFilter, setMuscleFilter] = useState('TODOS');
  const [search, setSearch] = useState('');

  const [showNewRoutine, setShowNewRoutine] = useState(false);
  const [showNewEx, setShowNewEx] = useState(false);
  const [assignRoutineId, setAssignRoutineId] = useState<number | null>(null);
  const [assignMemberId, setAssignMemberId] = useState('');

  const [rForm, setRForm] = useState({
    name: '',
    goal: 'Hipertrofia',
    level: 'Intermedio',
    daysPerWeek: 4,
    description: '',
    dayName: 'Día 1 — Cuerpo Completo / Empuje',
    exercises: [{ name: 'Press de Banca Plano', sets: 4, reps: '8-10', rest: '90s', notes: '' }],
  });

  const [exForm, setExForm] = useState({
    name: '',
    muscleGroup: 'Pecho',
    equipment: 'Mancuernas',
    difficulty: 'Intermedio',
    instructions: '',
  });

  const load = useCallback(async () => {
    try {
      const [rRes, eRes, mRes] = await Promise.all([
        apiFetch<{ routines: RoutineItem[] }>('/api/training/routines'),
        apiFetch<{ exercises: ExerciseItem[] }>('/api/training/exercises'),
        apiFetch<{ members: Array<{ id: number; fullName: string; memberCode: string }> }>('/api/members'),
      ]);
      setRoutines(rRes.routines);
      setExercises(eRes.exercises);
      setMembers(mRes.members);
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreateRoutine = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/training/routines', {
        method: 'POST',
        body: {
          name: rForm.name,
          goal: rForm.goal,
          level: rForm.level,
          daysPerWeek: rForm.daysPerWeek,
          description: rForm.description,
          blocks: [{ dayName: rForm.dayName, exercises: rForm.exercises }],
        },
      });
      toast('Rutina creada con éxito');
      setShowNewRoutine(false);
      load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleCreateEx = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/training/exercises', { method: 'POST', body: exForm });
      toast('Ejercicio añadido a la biblioteca');
      setShowNewEx(false);
      setExForm({ name: '', muscleGroup: 'Pecho', equipment: 'Mancuernas', difficulty: 'Intermedio', instructions: '' });
      load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignRoutineId || !assignMemberId) return;
    try {
      await apiFetch('/api/training/assign', {
        method: 'POST',
        body: { routineId: assignRoutineId, memberId: Number(assignMemberId) },
      });
      toast('Rutina asignada al socio (visible en su Carnet QR y Kiosco)');
      setAssignRoutineId(null);
      load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const muscles = ['TODOS', 'Pecho', 'Espalda', 'Pierna', 'Glúteo', 'Hombro', 'Bíceps', 'Tríceps', 'Core'];
  const filteredEx = exercises.filter((e) => {
    if (muscleFilter !== 'TODOS' && e.muscle_group !== muscleFilter) return false;
    if (search && !`${e.name} ${e.equipment}`.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <Dumbbell className="w-6 h-6" style={{ color: gym?.primaryColor }} />
            Entrenamiento, Rutinas y Biblioteca de Ejercicios
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Diseña planes por objetivo, asígnalos a socios y muéstralos en su Carnet Digital QR y en el Kiosco.
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setShowNewEx(true)} className="btn-secondary px-3.5 py-2 text-xs flex items-center gap-1.5 cursor-pointer">
            <Plus className="w-4 h-4" />
            Nuevo Ejercicio
          </button>
          <button onClick={() => setShowNewRoutine(true)} className="btn-primary px-4 py-2 text-xs flex items-center gap-1.5 cursor-pointer">
            <Plus className="w-4 h-4" />
            Crear Rutina
          </button>
        </div>
      </div>

      <div className="flex gap-2">
        <button
          onClick={() => setTab('routines')}
          className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
            tab === 'routines' ? 'bg-[var(--brand-primary)] text-[var(--brand-primary-fg)]' : 'card text-[var(--text-secondary)]'
          }`}
        >
          Programas y Rutinas ({routines.length})
        </button>
        <button
          onClick={() => setTab('exercises')}
          className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${
            tab === 'exercises' ? 'bg-[var(--brand-primary)] text-[var(--brand-primary-fg)]' : 'card text-[var(--text-secondary)]'
          }`}
        >
          Biblioteca de Ejercicios ({exercises.length})
        </button>
      </div>

      {tab === 'routines' ? (
        <div className="grid md:grid-cols-2 gap-4">
          {routines.map((r) => (
            <div key={r.id} className="card p-5 space-y-4 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display font-bold text-lg">{r.name}</h3>
                    <div className="text-xs text-[var(--text-secondary)]">
                      {r.goal} · {r.level} · {r.daysPerWeek} días/sem ·{' '}
                      <span className="text-emerald-400 font-semibold">{r.assignedCount} socios activos</span>
                    </div>
                  </div>
                  {(user?.isSuperadmin || user?.permissions.can_delete) && (
                    <button
                      onClick={async () => {
                        await apiFetch(`/api/training/routines/${r.id}`, { method: 'DELETE' });
                        load();
                      }}
                      className="p-1.5 text-red-400 hover:bg-red-500/15 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
                {r.description && <p className="text-xs text-[var(--text-muted)]">{r.description}</p>}

                <div className="space-y-2">
                  {r.blocks.map((b, i) => (
                    <div key={i} className="p-3 rounded-xl bg-[var(--bg-surface-2)] space-y-1">
                      <div className="text-xs font-bold" style={{ color: gym?.primaryColor }}>
                        {b.dayName}
                      </div>
                      {b.exercises.map((ex, j) => (
                        <div key={j} className="flex justify-between text-xs">
                          <span>{ex.name}</span>
                          <span className="font-mono text-[var(--text-muted)]">
                            {ex.sets}×{ex.reps} ({ex.rest})
                          </span>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>

              <button
                onClick={() => {
                  setAssignRoutineId(r.id);
                  setAssignMemberId(members[0] ? String(members[0].id) : '');
                }}
                className="btn-primary w-full py-2 text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                Asignar a un Socio
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="card p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {muscles.map((m) => (
                <button
                  key={m}
                  onClick={() => setMuscleFilter(m)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                    muscleFilter === m ? 'bg-[var(--brand-primary)] text-[var(--brand-primary-fg)]' : 'bg-[var(--bg-surface-2)] text-[var(--text-secondary)]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
            <div className="relative w-64">
              <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input className="input-field pl-9 text-xs" placeholder="Buscar ejercicio..." value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredEx.map((ex) => (
              <div key={ex.id} className="card p-4 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-white/10">{ex.muscle_group}</span>
                  <span className="text-[10px] text-[var(--text-muted)]">{ex.difficulty}</span>
                </div>
                <div className="font-bold text-sm">{ex.name}</div>
                <div className="text-[11px] text-sky-400">{ex.equipment}</div>
                {ex.instructions && <p className="text-xs text-[var(--text-secondary)]">{ex.instructions}</p>}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Modal New Routine */}
      <Modal open={showNewRoutine} onClose={() => setShowNewRoutine(false)} title="Constructor de Rutina" size="lg">
        <form onSubmit={handleCreateRoutine} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Nombre *</label>
              <input required className="input-field" placeholder="Ej. Full Body Principiante" value={rForm.name} onChange={(e) => setRForm({ ...rForm, name: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Objetivo</label>
              <select className="input-field" value={rForm.goal} onChange={(e) => setRForm({ ...rForm, goal: e.target.value })}>
                <option>Hipertrofia</option>
                <option>Fuerza</option>
                <option>Pérdida de grasa</option>
                <option>Tonificación</option>
                <option>Resistencia</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Nivel</label>
              <select className="input-field" value={rForm.level} onChange={(e) => setRForm({ ...rForm, level: e.target.value })}>
                <option>Principiante</option>
                <option>Intermedio</option>
                <option>Avanzado</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Días por Semana</label>
              <input type="number" min={1} max={7} className="input-field" value={rForm.daysPerWeek} onChange={(e) => setRForm({ ...rForm, daysPerWeek: Number(e.target.value) })} />
            </div>
          </div>

          <div className="p-4 rounded-xl bg-[var(--bg-surface-2)] space-y-2.5">
            <input className="input-field font-bold text-xs" value={rForm.dayName} onChange={(e) => setRForm({ ...rForm, dayName: e.target.value })} />
            {rForm.exercises.map((ex, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <select
                  className="input-field col-span-6 text-xs"
                  value={ex.name}
                  onChange={(e) =>
                    setRForm({
                      ...rForm,
                      exercises: rForm.exercises.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)),
                    })
                  }
                >
                  {exercises.map((opt) => (
                    <option key={opt.id} value={opt.name}>
                      {opt.name} ({opt.muscle_group})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  className="input-field col-span-2 text-xs"
                  value={ex.sets}
                  placeholder="Series"
                  onChange={(e) =>
                    setRForm({
                      ...rForm,
                      exercises: rForm.exercises.map((x, i) => (i === idx ? { ...x, sets: Number(e.target.value) } : x)),
                    })
                  }
                />
                <input
                  className="input-field col-span-2 text-xs"
                  value={ex.reps}
                  placeholder="Reps"
                  onChange={(e) =>
                    setRForm({
                      ...rForm,
                      exercises: rForm.exercises.map((x, i) => (i === idx ? { ...x, reps: e.target.value } : x)),
                    })
                  }
                />
                <input
                  className="input-field col-span-2 text-xs"
                  value={ex.rest}
                  placeholder="Desc."
                  onChange={(e) =>
                    setRForm({
                      ...rForm,
                      exercises: rForm.exercises.map((x, i) => (i === idx ? { ...x, rest: e.target.value } : x)),
                    })
                  }
                />
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                setRForm({
                  ...rForm,
                  exercises: [
                    ...rForm.exercises,
                    { name: exercises[0]?.name || 'Sentadilla Libre con Barra', sets: 3, reps: '10-12', rest: '60s', notes: '' },
                  ],
                })
              }
              className="text-xs font-bold hover:underline cursor-pointer"
              style={{ color: gym?.primaryColor }}
            >
              + Añadir ejercicio al bloque
            </button>
          </div>

          <button type="submit" className="btn-primary w-full py-2.5 text-sm cursor-pointer">Guardar Rutina</button>
        </form>
      </Modal>

      {/* Modal New Exercise */}
      <Modal open={showNewEx} onClose={() => setShowNewEx(false)} title="Añadir Ejercicio Personalizado" size="sm">
        <form onSubmit={handleCreateEx} className="space-y-3">
          <input required className="input-field" placeholder="Nombre del ejercicio" value={exForm.name} onChange={(e) => setExForm({ ...exForm, name: e.target.value })} />
          <select className="input-field" value={exForm.muscleGroup} onChange={(e) => setExForm({ ...exForm, muscleGroup: e.target.value })}>
            {muscles.filter((m) => m !== 'TODOS').map((m) => <option key={m}>{m}</option>)}
          </select>
          <input className="input-field" placeholder="Equipamiento (Ej. Polea, Máquina)" value={exForm.equipment} onChange={(e) => setExForm({ ...exForm, equipment: e.target.value })} />
          <textarea className="input-field" rows={3} placeholder="Indicaciones técnicas..." value={exForm.instructions} onChange={(e) => setExForm({ ...exForm, instructions: e.target.value })} />
          <button type="submit" className="btn-primary w-full py-2.5 text-sm cursor-pointer">Guardar Ejercicio</button>
        </form>
      </Modal>

      {/* Modal Assign Routine */}
      <Modal open={Boolean(assignRoutineId)} onClose={() => setAssignRoutineId(null)} title="Asignar Rutina a Socio" size="sm">
        <form onSubmit={handleAssign} className="space-y-4">
          <select className="input-field" value={assignMemberId} onChange={(e) => setAssignMemberId(e.target.value)}>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                #{m.memberCode} · {m.fullName}
              </option>
            ))}
          </select>
          <button type="submit" className="btn-primary w-full py-2.5 text-sm cursor-pointer">Confirmar Asignación</button>
        </form>
      </Modal>
    </div>
  );
}
