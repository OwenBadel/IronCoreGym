import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  MapPin,
  Phone,
  Clock,
  MessageCircle,
  Dumbbell,
  CalendarDays,
  CheckCircle2,
  XCircle,
  ShieldCheck,
} from 'lucide-react';
import { apiFetch } from '../api/client';
import { buildWhatsAppUrl, DAY_NAMES, formatDateShort, formatMoney, getContrastForeground } from '../utils/format';

export function PublicGymPortalPage() {
  const { slug } = useParams();
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch<Record<string, unknown>>(`/api/public/gym/${slug}`, { skipAuth: true })
      .then(setData)
      .catch((e) => setError((e as Error).message));
  }, [slug]);

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0a0d12] text-white p-6 text-center">
        <div className="space-y-3">
          <h1 className="font-display text-2xl font-bold">Gimnasio no encontrado</h1>
          <p className="text-sm text-slate-400">{error}</p>
          <Link to="/login" className="text-lime-400 text-sm underline">Ir al sistema →</Link>
        </div>
      </div>
    );
  }
  if (!data) return <div className="min-h-screen bg-[#0a0d12] text-slate-400 flex items-center justify-center">Cargando portal...</div>;

  const gym = data.gym as Record<string, unknown>;
  const plans = (data.plans || []) as Array<Record<string, unknown>>;
  const classes = (data.classes || []) as Array<Record<string, unknown>>;
  const primary = String(gym.primaryColor || '#a3e635');
  const fg = getContrastForeground(primary);
  const sym = String(gym.currencySymbol || '$');

  return (
    <div className="min-h-screen bg-[#090c11] text-white">
      {/* Hero */}
      <header className="border-b border-white/10 relative overflow-hidden">
        <div className="absolute -top-32 right-0 w-96 h-96 rounded-full blur-3xl opacity-20 pointer-events-none" style={{ background: primary }} />
        <div className="max-w-5xl mx-auto px-6 py-12 relative z-10">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              {gym.logoUrl ? (
                <img src={String(gym.logoUrl)} alt={String(gym.name)} className="w-16 h-16 rounded-2xl object-cover bg-white p-1" />
              ) : (
                <div className="w-16 h-16 rounded-2xl flex items-center justify-center font-display text-2xl font-bold" style={{ background: primary, color: fg }}>
                  {String(gym.name).slice(0, 2).toUpperCase()}
                </div>
              )}
              <div>
                <h1 className="font-display text-3xl sm:text-4xl font-bold">{String(gym.name)}</h1>
                <p className="text-slate-300 text-sm mt-0.5">{String(gym.slogan)}</p>
              </div>
            </div>
            {Boolean(gym.whatsapp) && (
              <a
                href={buildWhatsAppUrl(String(gym.whatsapp), `¡Hola ${gym.name}! Quiero información para inscribirme 💪`)}
                target="_blank"
                rel="noreferrer"
                className="px-5 py-3 rounded-xl font-bold text-sm flex items-center gap-2 shadow-lg"
                style={{ background: primary, color: fg }}
              >
                <MessageCircle className="w-4 h-4" />
                Inscribirme por WhatsApp
              </a>
            )}
          </div>

          <div className="flex flex-wrap gap-5 mt-6 text-xs text-slate-400">
            {Boolean(gym.address) && (
              <span className="flex items-center gap-1.5"><MapPin className="w-4 h-4" style={{ color: primary }} /> {String(gym.address)}, {String(gym.city)}</span>
            )}
            {Boolean(gym.phone) && (
              <span className="flex items-center gap-1.5"><Phone className="w-4 h-4" style={{ color: primary }} /> {String(gym.phone)}</span>
            )}
            <span className="flex items-center gap-1.5">
              <Clock className="w-4 h-4" style={{ color: primary }} /> Pase diario: {formatMoney(Number(gym.dayPassPrice || 15000), sym)}
            </span>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-6 py-10 space-y-12">
        {/* Plans */}
        <section className="space-y-4">
          <h2 className="font-display text-2xl font-bold flex items-center gap-2">
            <Dumbbell className="w-6 h-6" style={{ color: primary }} />
            Planes y Membresías
          </h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {plans.map((p) => (
              <div key={String(p.id)} className="rounded-2xl p-5 bg-[#121721] border border-white/10 flex flex-col justify-between gap-4">
                <div>
                  <h3 className="font-display text-lg font-bold">{String(p.name)}</h3>
                  <div className="font-display text-3xl font-bold mt-2" style={{ color: String(p.color || primary) }}>
                    {formatMoney(Number(p.price), sym)}
                  </div>
                  <p className="text-xs text-slate-400 mt-2">{String(p.description || '')}</p>
                </div>
                <a
                  href={buildWhatsAppUrl(String(gym.whatsapp || ''), `Hola ${gym.name}, me interesa el plan ${p.name} (${formatMoney(Number(p.price), sym)}).`)}
                  target="_blank"
                  rel="noreferrer"
                  className="w-full py-2.5 rounded-xl text-xs font-bold text-center"
                  style={{ background: primary, color: fg }}
                >
                  Solicitar este Plan
                </a>
              </div>
            ))}
          </div>
        </section>

        {/* Classes */}
        {classes.length > 0 && (
          <section className="space-y-4">
            <h2 className="font-display text-2xl font-bold flex items-center gap-2">
              <CalendarDays className="w-6 h-6" style={{ color: primary }} />
              Horarios de Clases Grupales
            </h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {classes.map((c) => (
                <div key={String(c.id)} className="p-4 rounded-2xl bg-[#121721] border border-white/10 space-y-1">
                  <div className="text-[11px] font-bold uppercase" style={{ color: String(c.color || primary) }}>
                    {DAY_NAMES[Number(c.day_of_week)]} · {String(c.start_time)} - {String(c.end_time)}
                  </div>
                  <div className="font-bold text-base">{String(c.name)}</div>
                  <div className="text-xs text-slate-400">
                    {String(c.trainer_name)} · {String(c.room)}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

export function PublicMemberPassPage() {
  const { qrToken } = useParams();
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [qrUrl, setQrUrl] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch<Record<string, unknown>>(`/api/public/pass/${qrToken}`, { skipAuth: true })
      .then((res) => {
        setData(res);
        const token = String((res.member as Record<string, unknown>).qrToken);
        QRCode.toDataURL(token, { width: 240, margin: 2 }).then(setQrUrl);
      })
      .catch((e) => setError((e as Error).message));
  }, [qrToken]);

  if (error) return <div className="min-h-screen bg-[#090c11] text-white flex items-center justify-center p-6">{error}</div>;
  if (!data) return <div className="min-h-screen bg-[#090c11] text-slate-400 flex items-center justify-center">Cargando tu carnet digital...</div>;

  const gym = data.gym as Record<string, string>;
  const member = data.member as Record<string, string>;
  const sub = data.subscription as Record<string, unknown> | null;
  const routine = data.routine as {
    name: string;
    goal: string;
    blocks: Array<{ dayName: string; exercises: Array<{ name: string; sets: number; reps: string; rest: string }> }>;
  } | null;
  const primary = gym.primaryColor || '#a3e635';
  const fg = getContrastForeground(primary);

  return (
    <div className="min-h-screen bg-[#090c11] text-white py-8 px-4">
      <div className="max-w-md mx-auto space-y-5">
        {/* Digital Pass Card */}
        <div className="rounded-3xl overflow-hidden border border-white/15 bg-[#121721] shadow-2xl">
          <div className="px-5 py-4 flex items-center justify-between" style={{ background: primary, color: fg }}>
            <div className="flex items-center gap-2.5">
              {gym.logoUrl ? (
                <img src={gym.logoUrl} alt={gym.name} className="w-9 h-9 rounded-lg object-cover bg-white p-0.5" />
              ) : (
                <ShieldCheck className="w-6 h-6" />
              )}
              <div>
                <div className="font-display font-bold text-sm">{gym.name}</div>
                <div className="text-[10px] uppercase opacity-80">Carnet Digital del Socio</div>
              </div>
            </div>
            <span className="font-mono font-bold text-xs px-2.5 py-1 rounded-lg bg-black/15">#{member.memberCode}</span>
          </div>

          <div className="p-6 text-center space-y-3">
            <h1 className="font-display text-2xl font-bold">{member.fullName}</h1>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-white/10">
              {sub?.isActive ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <span className="text-emerald-300">
                    {String(sub.planName)} · {String(sub.daysLeft)} días restantes
                  </span>
                </>
              ) : (
                <>
                  <XCircle className="w-4 h-4 text-red-400" />
                  <span className="text-red-300">Membresía vencida / inactiva</span>
                </>
              )}
            </div>

            {qrUrl && (
              <div className="my-3 inline-block p-3 bg-white rounded-2xl shadow-lg">
                <img src={qrUrl} alt="QR" className="w-48 h-48" />
              </div>
            )}
            <div className="text-[11px] font-mono text-slate-400">{member.qrToken}</div>
            {sub && (
              <div className="text-xs text-slate-400">
                Vigencia: {formatDateShort(String(sub.startDate))} → {formatDateShort(String(sub.endDate))}
              </div>
            )}
          </div>
        </div>

        {/* Assigned Routine on Member's Phone */}
        {routine && (
          <div className="rounded-3xl p-5 bg-[#121721] border border-white/10 space-y-3">
            <div className="flex items-center gap-2 font-display font-bold text-base">
              <Dumbbell className="w-5 h-5" style={{ color: primary }} />
              Tu Rutina: {routine.name}
            </div>
            {routine.blocks.map((b, i) => (
              <div key={i} className="p-3.5 rounded-2xl bg-white/5 space-y-1.5">
                <div className="text-xs font-bold" style={{ color: primary }}>{b.dayName}</div>
                {b.exercises.map((ex, j) => (
                  <div key={j} className="flex justify-between text-xs text-slate-200">
                    <span>{ex.name}</span>
                    <span className="font-mono text-slate-400">{ex.sets}×{ex.reps}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
