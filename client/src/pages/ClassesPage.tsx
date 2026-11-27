import React, { useEffect, useState, useCallback } from 'react';
import { CalendarDays, Plus, Users, Clock, MapPin, Trash2 } from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { Modal } from '../components/Modal';
import { DAY_NAMES } from '../utils/format';

interface ClassItem {
  id: number;
  name: string;
  category: string;
  trainer_name: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  room: string;
  capacity: number;
  booked_count: number;
  color: string;
}

export function ClassesPage() {
  const { gym } = useAuth();
  const { toast } = useTheme();
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [bookings, setBookings] = useState<Array<Record<string, unknown>>>([]);
  const [members, setMembers] = useState<Array<{ id: number; fullName: string; memberCode: string }>>([]);

  const [showNew, setShowNew] = useState(false);
  const [bookTarget, setBookTarget] = useState<ClassItem | null>(null);
  const [bookMemberId, setBookMemberId] = useState('');

  const [form, setForm] = useState({
    name: '',
    category: 'Funcional',
    trainerName: 'Laura Gómez',
    dayOfWeek: 1,
    startTime: '18:00',
    endTime: '19:00',
    room: 'Salón Principal',
    capacity: 20,
    color: '#10b981',
  });

  const load = useCallback(async () => {
    try {
      const [cRes, mRes] = await Promise.all([
        apiFetch<{ classes: ClassItem[]; bookings: Array<Record<string, unknown>> }>(`/api/classes?date=${date}`),
        apiFetch<{ members: Array<{ id: number; fullName: string; memberCode: string }> }>('/api/members'),
      ]);
      setClasses(cRes.classes);
      setBookings(cRes.bookings);
      setMembers(mRes.members);
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }, [date, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/classes', { method: 'POST', body: form });
      toast('Clase grupal agregada al calendario');
      setShowNew(false);
      load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookTarget || !bookMemberId) return;
    try {
      await apiFetch(`/api/classes/${bookTarget.id}/book`, {
        method: 'POST',
        body: { memberId: Number(bookMemberId), classDate: date },
      });
      toast('Cupo reservado con éxito');
      setBookTarget(null);
      load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <CalendarDays className="w-6 h-6" style={{ color: gym?.primaryColor }} />
            Clases Grupales, Horarios y Reservas
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Organiza Spinning, Funcional, Zumba o Yoga con control automático de aforo por salón.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input type="date" className="input-field w-40 text-xs" value={date} onChange={(e) => setDate(e.target.value)} />
          <button onClick={() => setShowNew(true)} className="btn-primary px-4 py-2 text-xs flex items-center gap-1.5 cursor-pointer">
            <Plus className="w-4 h-4" />
            Nueva Clase
          </button>
        </div>
      </div>

      {/* Weekly schedule cards */}
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        {classes.map((c) => {
          const pct = Math.min(100, Math.round((c.booked_count / Math.max(1, c.capacity)) * 100));
          return (
            <div key={c.id} className="card p-5 space-y-3 relative overflow-hidden">
              <div className="h-1.5 absolute top-0 left-0 right-0" style={{ background: c.color }} />
              <div className="flex items-start justify-between">
                <div>
                  <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-white/10">
                    {DAY_NAMES[c.day_of_week]} · {c.category}
                  </span>
                  <h3 className="font-display font-bold text-lg mt-1.5">{c.name}</h3>
                </div>
                <span className="text-xs font-mono font-bold text-[var(--text-secondary)] flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  {c.start_time}-{c.end_time}
                </span>
              </div>

              <div className="text-xs text-[var(--text-secondary)] flex items-center justify-between">
                <span>Coach: <strong>{c.trainer_name || 'Por asignar'}</strong></span>
                <span className="flex items-center gap-1"><MapPin className="w-3.5 h-3.5" /> {c.room}</span>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[var(--text-muted)] flex items-center gap-1"><Users className="w-3.5 h-3.5" /> Cupos ({date})</span>
                  <span className="font-bold">{c.booked_count} / {c.capacity}</span>
                </div>
                <div className="w-full h-2 rounded-full bg-[var(--bg-surface-2)] overflow-hidden">
                  <div className="h-full rounded-full" style={{ width: `${pct}%`, background: c.color }} />
                </div>
              </div>

              <button
                onClick={() => {
                  setBookTarget(c);
                  setBookMemberId(members[0] ? String(members[0].id) : '');
                }}
                className="btn-secondary w-full py-2 text-xs cursor-pointer"
              >
                + Reservar Cupo para Socio
              </button>
            </div>
          );
        })}
      </div>

      {/* Reservations for selected date */}
      {bookings.length > 0 && (
        <div className="card p-5 space-y-2">
          <h3 className="font-display font-bold text-sm">Reservas del {date} ({bookings.length})</h3>
          {bookings.map((b) => (
            <div key={String(b.id)} className="p-2.5 rounded-xl bg-[var(--bg-surface-2)] flex items-center justify-between text-xs">
              <span>
                <strong>{String(b.first_name)} {String(b.last_name)}</strong> (#{String(b.member_code)}) —{' '}
                <span style={{ color: gym?.primaryColor }}>{String(b.class_name)}</span>
              </span>
              <button
                onClick={async () => {
                  await apiFetch(`/api/classes/bookings/${b.id}`, { method: 'DELETE' });
                  toast('Reserva cancelada');
                  load();
                }}
                className="text-red-400 p-1 hover:bg-red-500/15 rounded cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      <Modal open={showNew} onClose={() => setShowNew(false)} title="Crear Clase Grupal">
        <form onSubmit={handleCreate} className="space-y-3">
          <div className="grid sm:grid-cols-2 gap-3">
            <input required className="input-field" placeholder="Nombre (ej. Spinning Power)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <input className="input-field" placeholder="Categoría (Cardio, Funcional...)" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
            <select className="input-field" value={form.dayOfWeek} onChange={(e) => setForm({ ...form, dayOfWeek: Number(e.target.value) })}>
              {DAY_NAMES.map((d, i) => <option key={i} value={i}>{d}</option>)}
            </select>
            <input className="input-field" placeholder="Entrenador" value={form.trainerName} onChange={(e) => setForm({ ...form, trainerName: e.target.value })} />
            <input type="time" className="input-field" value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} />
            <input type="time" className="input-field" value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} />
            <input className="input-field" placeholder="Salón" value={form.room} onChange={(e) => setForm({ ...form, room: e.target.value })} />
            <input type="number" className="input-field" placeholder="Cupo máximo" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: Number(e.target.value) })} />
          </div>
          <button type="submit" className="btn-primary w-full py-2.5 text-sm cursor-pointer">Guardar Clase</button>
        </form>
      </Modal>

      <Modal open={Boolean(bookTarget)} onClose={() => setBookTarget(null)} title={`Reservar — ${bookTarget?.name || ''}`} size="sm">
        <form onSubmit={handleBook} className="space-y-4">
          <select className="input-field" value={bookMemberId} onChange={(e) => setBookMemberId(e.target.value)}>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                #{m.memberCode} · {m.fullName}
              </option>
            ))}
          </select>
          <button type="submit" className="btn-primary w-full py-2.5 text-sm cursor-pointer">Confirmar Cupo</button>
        </form>
      </Modal>
    </div>
  );
}
