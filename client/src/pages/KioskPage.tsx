import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ScanLine,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Ticket,
  Volume2,
  VolumeX,
  Dumbbell,
  Maximize2,
  Minimize2,
  Cake,
  UserCheck,
} from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { ThermalReceiptModal } from '../components/ThermalReceipt';
import { formatDateShort, formatDateTime, formatMoney, playAccessSound } from '../utils/format';
import type { ReceiptData } from '../types';

interface CheckInResponse {
  granted: boolean;
  status: 'GRANTED' | 'GRANTED_WARNING' | 'DENIED' | 'NOT_FOUND';
  reason?: string;
  warning?: string;
  isBirthday?: boolean;
  checkedInAt?: string;
  member?: {
    id: number;
    memberCode: string;
    fullName: string;
    photoUrl: string;
    phone: string;
    goal: string;
  };
  subscription?: {
    planName: string;
    endDate: string;
    daysLeft: number | null;
    balanceDue: number;
    sessionsTotal: number | null;
    sessionsUsed: number;
  } | null;
  activeRoutine?: {
    name: string;
    goal: string;
    blocks: Array<{
      dayName: string;
      exercises: Array<{ name: string; sets: number; reps: string }>;
    }>;
  } | null;
}

interface TodayFeed {
  stats: { total: number; grantedCount: number; deniedCount: number; dayPassCount: number };
  dayPassPrice: number;
  logs: Array<{
    id: number;
    visitor_name: string;
    member_code?: string;
    check_in_method: string;
    access_granted: number;
    denial_reason: string;
    had_debt_warning: number;
    checked_in_at: string;
  }>;
}

export function KioskPage() {
  const { gym } = useAuth();
  const { toast } = useTheme();
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);

  const [code, setCode] = useState('');
  const [soundOn, setSoundOn] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [result, setResult] = useState<CheckInResponse | null>(null);
  const [feed, setFeed] = useState<TodayFeed | null>(null);
  const [visitorName, setVisitorName] = useState('');
  const [dayPassMethod, setDayPassMethod] = useState('Efectivo');
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [clock, setClock] = useState(new Date());

  const loadToday = useCallback(async () => {
    try {
      const data = await apiFetch<TodayFeed>('/api/checkin/today');
      setFeed(data);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadToday();
    inputRef.current?.focus();
    const timer = setInterval(() => setClock(new Date()), 1000);
    return () => clearInterval(timer);
  }, [loadToday]);

  const verifyIdentifier = async (identifier: string) => {
    const clean = identifier.trim();
    if (!clean) return;
    try {
      const res = await apiFetch<CheckInResponse>('/api/checkin/verify', {
        method: 'POST',
        body: { identifier: clean, method: clean.includes('-') ? 'QR' : 'CODE' },
      });
      setResult(res);
      if (soundOn) {
        playAccessSound(
          res.status === 'GRANTED' ? 'granted' : res.status === 'GRANTED_WARNING' ? 'warning' : 'denied'
        );
      }
      setCode('');
      loadToday();
    } catch (err) {
      setResult({
        granted: false,
        status: 'NOT_FOUND',
        reason: (err as Error).message,
      });
      if (soundOn) playAccessSound('denied');
      setCode('');
    }
    inputRef.current?.focus();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    verifyIdentifier(code);
  };

  const handleDayPass = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ receipt: ReceiptData }>('/api/checkin/day-pass', {
        method: 'POST',
        body: {
          visitorName: visitorName.trim() || 'Visitante Pase Diario',
          paymentMethod: dayPassMethod,
        },
      });
      if (soundOn) playAccessSound('granted');
      toast('Visita diaria registrada y cobrada en caja');
      setReceipt(res.receipt);
      setVisitorName('');
      loadToday();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
      setFullscreen(true);
    } else {
      document.exitFullscreen?.().catch(() => {});
      setFullscreen(false);
    }
  };

  const sym = gym?.currencySymbol || '$';
  const loc = gym?.locale || 'es-CO';

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2.5">
            <ScanLine className="w-6 h-6" style={{ color: gym?.primaryColor }} />
            Control de Acceso & Modo Kiosco
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Escanea código QR, lector RFID, cédula o clave del socio. Valida vigencia, horario del plan y adeudos al instante.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="px-3.5 py-2 rounded-xl card font-mono text-sm font-bold">
            {clock.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
          </div>
          <button
            onClick={() => setSoundOn((s) => !s)}
            className="btn-secondary p-2.5 cursor-pointer"
            title={soundOn ? 'Silenciar sonidos' : 'Activar sonidos'}
          >
            {soundOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 text-red-400" />}
          </button>
          <button
            onClick={toggleFullscreen}
            className="btn-secondary p-2.5 cursor-pointer"
            title="Pantalla completa modo kiosco"
          >
            {fullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-5">
        {/* Left Main Kiosk Scanner + Giant Result Card */}
        <div className="lg:col-span-8 space-y-4">
          <form onSubmit={handleSubmit} className="card p-5">
            <label className="block text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)] mb-2">
              Código del Socio · Documento · Token QR · Tarjeta RFID
            </label>
            <div className="flex gap-2.5">
              <input
                ref={inputRef}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Ej. 1001, 1004, 1005 o escanea el QR..."
                className="input-field text-lg font-mono py-3.5"
                autoFocus
              />
              <button
                type="submit"
                className="btn-primary px-6 text-sm shrink-0 flex items-center gap-2 cursor-pointer"
              >
                <UserCheck className="w-5 h-5" />
                Validar
              </button>
            </div>
            {/* Quick demo test chips */}
            <div className="flex flex-wrap items-center gap-2 mt-3 text-[11px]">
              <span className="text-[var(--text-muted)]">Prueba rápida:</span>
              {[
                { id: '1001', label: '#1001 Mateo (Activo + Cumple + Rutina)' },
                { id: '1004', label: '#1004 Camila (Deuda + Horario Mañanas)' },
                { id: '1005', label: '#1005 Julián (Vencido)' },
                { id: '1007', label: '#1007 Santiago (Con Adeudo)' },
              ].map((demo) => (
                <button
                  key={demo.id}
                  type="button"
                  onClick={() => verifyIdentifier(demo.id)}
                  className="px-2.5 py-1 rounded-full bg-[var(--bg-surface-2)] border border-[var(--border-subtle)] hover:border-[var(--brand-primary)] transition cursor-pointer"
                >
                  {demo.label}
                </button>
              ))}
            </div>
          </form>

          {/* GIANT ACCESS RESULT PANEL */}
          {!result ? (
            <div className="card p-12 text-center border-dashed">
              <ScanLine className="w-14 h-14 mx-auto mb-3 opacity-30" />
              <h3 className="font-display text-xl font-bold text-[var(--text-secondary)]">
                Esperando ingreso de socio...
              </h3>
              <p className="text-xs text-[var(--text-muted)] mt-1">
                Pasa el QR o escribe el código del socio y presiona Enter.
              </p>
            </div>
          ) : (
            <div
              className={`rounded-2xl p-6 border-2 shadow-2xl transition-all ${
                result.status === 'GRANTED'
                  ? 'bg-emerald-500/12 border-emerald-400'
                  : result.status === 'GRANTED_WARNING'
                    ? 'bg-amber-500/12 border-amber-400'
                    : 'bg-red-500/15 border-red-500'
              }`}
            >
              {/* Status Banner */}
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/10">
                <div className="flex items-center gap-3">
                  {result.status === 'GRANTED' && <CheckCircle2 className="w-10 h-10 text-emerald-400" />}
                  {result.status === 'GRANTED_WARNING' && <AlertTriangle className="w-10 h-10 text-amber-400" />}
                  {(result.status === 'DENIED' || result.status === 'NOT_FOUND') && (
                    <XCircle className="w-10 h-10 text-red-400" />
                  )}
                  <div>
                    <div className="font-display text-2xl font-bold tracking-tight">
                      {result.status === 'GRANTED'
                        ? 'ACCESO CONCEDIDO'
                        : result.status === 'GRANTED_WARNING'
                          ? 'ACCESO CON ALERTA'
                          : 'ACCESO DENEGADO'}
                    </div>
                    <div className="text-sm font-medium opacity-90">
                      {result.reason || result.warning || '¡Excelente entrenamiento hoy!'}
                    </div>
                  </div>
                </div>
                {result.isBirthday && (
                  <div className="px-3.5 py-2 rounded-xl bg-pink-500 text-white font-bold text-xs flex items-center gap-1.5 animate-bounce">
                    <Cake className="w-4 h-4" />
                    ¡FELIZ CUMPLEAÑOS!
                  </div>
                )}
              </div>

              {/* Member Details & Photo */}
              {result.member && (
                <div className="grid sm:grid-cols-12 gap-5 mt-5 items-center">
                  <div className="sm:col-span-4 flex flex-col items-center text-center">
                    {result.member.photoUrl ? (
                      <img
                        src={result.member.photoUrl}
                        alt={result.member.fullName}
                        className="w-32 h-32 rounded-2xl object-cover border-4 border-white/20 shadow-lg"
                      />
                    ) : (
                      <div
                        className="w-32 h-32 rounded-2xl flex items-center justify-center font-display text-4xl font-bold shadow-lg"
                        style={{ background: gym?.primaryColor, color: 'var(--brand-primary-fg)' }}
                      >
                        {result.member.fullName.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="mt-2 font-mono text-xs px-2.5 py-0.5 rounded bg-black/30">
                      Código #{result.member.memberCode}
                    </div>
                  </div>

                  <div className="sm:col-span-8 space-y-3">
                    <div>
                      <h2 className="font-display text-3xl font-bold">{result.member.fullName}</h2>
                      <p className="text-xs text-[var(--text-secondary)]">Objetivo: {result.member.goal}</p>
                    </div>

                    {result.subscription && (
                      <div className="grid grid-cols-3 gap-2.5">
                        <div className="p-3 rounded-xl bg-black/25">
                          <div className="text-[10px] uppercase text-[var(--text-muted)]">Plan Actual</div>
                          <div className="text-xs font-bold mt-0.5">{result.subscription.planName}</div>
                        </div>
                        <div className="p-3 rounded-xl bg-black/25">
                          <div className="text-[10px] uppercase text-[var(--text-muted)]">Vencimiento</div>
                          <div className="text-xs font-bold mt-0.5">
                            {formatDateShort(result.subscription.endDate)}
                            {result.subscription.daysLeft !== null && (
                              <span className="block text-[10px] opacity-75">
                                {result.subscription.daysLeft >= 0
                                  ? `${result.subscription.daysLeft} días restantes`
                                  : `Venció hace ${Math.abs(result.subscription.daysLeft)}d`}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="p-3 rounded-xl bg-black/25">
                          <div className="text-[10px] uppercase text-[var(--text-muted)]">Adeudo</div>
                          <div
                            className={`text-sm font-bold mt-0.5 ${
                              result.subscription.balanceDue > 0 ? 'text-red-400' : 'text-emerald-400'
                            }`}
                          >
                            {result.subscription.balanceDue > 0
                              ? formatMoney(result.subscription.balanceDue, sym, loc)
                              : 'Al día ✓'}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Routine of the day preview (like Gym Hdeleon!) */}
                    {result.activeRoutine && result.activeRoutine.blocks?.length > 0 && (
                      <div className="p-3 rounded-xl bg-black/25 border border-white/10">
                        <div className="flex items-center gap-1.5 text-xs font-bold mb-1.5">
                          <Dumbbell className="w-3.5 h-3.5" style={{ color: gym?.primaryColor }} />
                          Rutina Activa: {result.activeRoutine.name}
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)]">
                          <strong>{result.activeRoutine.blocks[0].dayName}:</strong>{' '}
                          {result.activeRoutine.blocks[0].exercises
                            .slice(0, 4)
                            .map((ex) => `${ex.name} (${ex.sets}x${ex.reps})`)
                            .join(' · ')}
                        </div>
                      </div>
                    )}

                    <div className="flex gap-2 pt-1">
                      <button
                        onClick={() => navigate(`/members/${result.member!.id}`)}
                        className="btn-secondary px-3.5 py-2 text-xs cursor-pointer"
                      >
                        Abrir Ficha / Cobrar →
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Column: 1-Click Day Pass + Today's Feed */}
        <div className="lg:col-span-4 space-y-4">
          {/* 1-Click Anonymous Day Pass */}
          <form onSubmit={handleDayPass} className="card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-display font-bold text-sm">
                <Ticket className="w-4 h-4" style={{ color: gym?.primaryColor }} />
                Visita Rápida / Pase Diario
              </div>
              <span className="font-bold text-sm" style={{ color: gym?.primaryColor }}>
                {formatMoney(feed?.dayPassPrice ?? gym?.dayPassPrice ?? 15000, sym, loc)}
              </span>
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              Registra una entrada ocasional sin crear ficha completa. Suma directo a caja e imprime ticket.
            </p>
            <input
              value={visitorName}
              onChange={(e) => setVisitorName(e.target.value)}
              placeholder="Nombre visitante (opcional)"
              className="input-field text-xs"
            />
            <div className="flex gap-2">
              <select
                value={dayPassMethod}
                onChange={(e) => setDayPassMethod(e.target.value)}
                className="input-field text-xs flex-1"
              >
                {(gym?.paymentMethods || ['Efectivo', 'Nequi', 'Daviplata', 'Tarjeta']).map((pm) => (
                  <option key={pm} value={pm}>
                    {pm}
                  </option>
                ))}
              </select>
              <button type="submit" className="btn-primary px-4 py-2 text-xs shrink-0 cursor-pointer">
                Cobrar Visita
              </button>
            </div>
          </form>

          {/* Today stats & feed */}
          <div className="card p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-display font-bold text-sm">Ingresos de Hoy</h3>
              <div className="flex gap-2 text-[11px]">
                <span className="text-emerald-400 font-bold">✓ {feed?.stats.grantedCount ?? 0}</span>
                <span className="text-red-400 font-bold">✕ {feed?.stats.deniedCount ?? 0}</span>
              </div>
            </div>
            <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
              {(feed?.logs || []).length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] text-center py-6">Sin registros hoy.</p>
              ) : (
                feed!.logs.map((l) => (
                  <div
                    key={l.id}
                    className="p-2.5 rounded-xl bg-[var(--bg-surface-2)] flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {l.access_granted ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      ) : (
                        <XCircle className="w-4 h-4 text-red-400 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="font-semibold truncate">{l.visitor_name}</div>
                        <div className="text-[10px] text-[var(--text-muted)] truncate">
                          {l.access_granted ? l.check_in_method : l.denial_reason}
                        </div>
                      </div>
                    </div>
                    <span className="text-[10px] font-mono text-[var(--text-muted)] shrink-0">
                      {formatDateTime(l.checked_in_at).slice(11)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      <ThermalReceiptModal receipt={receipt} onClose={() => setReceipt(null)} />
    </div>
  );
}
