import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users,
  ScanLine,
  ShoppingBag,
  Wallet,
  Dumbbell,
  BarChart3,
  TrendingUp,
  AlertTriangle,
  Cake,
  MessageCircle,
  Clock,
  CheckCircle2,
  XCircle,
  Sparkles,
  Package,
  ArrowUpRight,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { buildWhatsAppUrl, formatDateTime, formatMoney } from '../utils/format';

interface DashboardData {
  healthScore: number;
  dailySummary: {
    checkinsToday: number;
    checkinsYesterday: number;
    paymentsCountToday: number;
    revenueToday: number;
    expiringNext5Days: number;
    expiredCount: number;
    birthdaysToday: number;
    lowStockCount: number;
    hasOpenCashShift: boolean;
  };
  kpis: {
    totalMembers: number;
    activeMembers: number;
    expiringCount: number;
    expiredCount: number;
    checkinsToday: number;
    totalDebt: number;
    revenueToday: number;
    revenueThisMonth: number;
    expenseThisMonth: number;
    revenueGrowthPct: number;
    netMarginPct: number;
    npsScore: number | null;
    churnRatePct: number;
    avgTicket: number;
  };
  revenueBySource: Array<{ name: string; value: number }>;
  monthlyRevenue: Array<{ ym: string; income: number; expense: number }>;
  hourlyAttendance: Array<{ hour: string; count: number }>;
  attentionMembers: Array<{
    id: number;
    memberCode: string;
    fullName: string;
    phone: string;
    planName: string;
    reason: string;
    severity: string;
    detail: string;
    balanceDue: number;
  }>;
  upcomingBirthdays: Array<{
    id: number;
    fullName: string;
    phone: string;
    dayMonth: string;
    daysUntil: number;
    isToday: boolean;
  }>;
  recentPayments: Array<{
    id: number;
    receipt_number: string;
    customer_name: string;
    sale_type: string;
    total: number;
    amount_paid: number;
    created_at: string;
  }>;
  recentCheckins: Array<{
    id: number;
    visitor_name: string;
    member_code?: string;
    check_in_method: string;
    access_granted: number;
    denial_reason: string;
    checked_in_at: string;
  }>;
}

export function DashboardPage() {
  const { user, gym } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiFetch<DashboardData>('/api/dashboard/summary')
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [gym?.id]);

  if (loading || !data || !gym) {
    return (
      <div className="grid gap-4 animate-pulse">
        <div className="h-28 card" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 card" />
          ))}
        </div>
      </div>
    );
  }

  const sym = gym.currencySymbol || '$';
  const loc = gym.locale || 'es-CO';
  const donutColors = [gym.primaryColor || '#a3e635', '#10b981', '#38bdf8'];
  const totalSourceRev = data.revenueBySource.reduce((a, b) => a + b.value, 0);

  const quickActions = [
    { label: 'Socios', sub: 'Altas y fichas', icon: Users, to: '/members' },
    { label: 'Cobrar / POS', sub: 'Cuotas y tienda', icon: ShoppingBag, to: '/pos' },
    { label: 'Control Acceso', sub: 'Kiosco QR/RFID', icon: ScanLine, to: '/kiosk' },
    { label: 'Caja y Corte', sub: 'Ingresos / gastos', icon: Wallet, to: '/cash' },
    { label: 'Rutinas', sub: 'Crear y asignar', icon: Dumbbell, to: '/training' },
    { label: 'Reportes', sub: 'Analítica y CSV', icon: BarChart3, to: '/reports' },
  ];

  return (
    <div className="space-y-6">
      {/* HERO ROW: Greeting + Health Score */}
      <div className="grid lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 card-elevated p-5 sm:p-6 flex flex-col justify-between relative overflow-hidden">
          <div
            className="absolute -right-12 -top-12 w-52 h-52 rounded-full blur-3xl opacity-15 pointer-events-none"
            style={{ background: gym.primaryColor }}
          />
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h1 className="font-display text-2xl sm:text-3xl font-bold">
                Hola, {user?.fullName.split(' ')[0]} 👋
              </h1>
              <span className="text-xs px-3 py-1 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-secondary)]">
                {data.dailySummary.hasOpenCashShift ? '🟢 Caja abierta hoy' : '🟠 Caja sin abrir'}
              </span>
            </div>
            <p className="text-sm text-[var(--text-secondary)] mt-1">
              Gestiona <strong className="text-[var(--text-primary)]">{gym.name}</strong> de forma simple, rápida y en tiempo real.
            </p>
          </div>

          {/* Quick Actions 6-grid (inspired by Gestión Gym!) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 mt-5">
            {quickActions.map((qa) => {
              const Icon = qa.icon;
              return (
                <button
                  key={qa.to}
                  onClick={() => navigate(qa.to)}
                  className="p-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 hover:border-[var(--brand-primary)] hover:bg-[var(--bg-surface-hover)] transition text-left flex items-center gap-3 group cursor-pointer"
                >
                  <div
                    className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 transition group-hover:scale-105"
                    style={{ background: `${gym.primaryColor}20`, color: gym.primaryColor }}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate">{qa.label}</div>
                    <div className="text-[11px] text-[var(--text-muted)] truncate">{qa.sub}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Estado General / Gym Health Score (0-100) */}
        <div className="lg:col-span-4 card p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Estado General del Gym
              </span>
              <Sparkles className="w-4 h-4" style={{ color: gym.primaryColor }} />
            </div>
            <div className="flex items-baseline gap-2 mt-2">
              <span className="font-display text-5xl font-bold" style={{ color: gym.primaryColor }}>
                {data.healthScore}
              </span>
              <span className="text-lg text-[var(--text-muted)] font-semibold">/100</span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-[var(--bg-surface-2)] mt-3 overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{ width: `${data.healthScore}%`, background: gym.primaryColor }}
              />
            </div>
            <p className="text-xs text-[var(--text-secondary)] mt-3 leading-relaxed">
              {data.healthScore >= 80
                ? 'Excelente salud operativa: alta retención, cartera sana y flujo activo.'
                : 'Oportunidad de mejora: revisa los alumnos vencidos o con deuda pendiente.'}
            </p>
          </div>

          <div className="mt-4 pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between text-xs">
            <span className="text-[var(--text-secondary)] flex items-center gap-1">
              <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
              Crecimiento mes vs anterior
            </span>
            <span
              className={`font-bold ${
                data.kpis.revenueGrowthPct >= 0 ? 'text-emerald-400' : 'text-red-400'
              }`}
            >
              {data.kpis.revenueGrowthPct >= 0 ? '+' : ''}
              {data.kpis.revenueGrowthPct}%
            </span>
          </div>
        </div>
      </div>

      {/* KPI STRIP (6 Cards) */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
        <div className="card p-4">
          <div className="text-[11px] font-semibold text-[var(--text-muted)] uppercase">Socios Activos</div>
          <div className="font-display text-2xl font-bold mt-1">
            {data.kpis.activeMembers}
            <span className="text-xs font-normal text-[var(--text-muted)]"> / {data.kpis.totalMembers}</span>
          </div>
          <div className="text-[11px] text-emerald-400 mt-1">Retención {(100 - data.kpis.churnRatePct).toFixed(0)}%</div>
        </div>

        <div className="card p-4">
          <div className="text-[11px] font-semibold text-[var(--text-muted)] uppercase">Asistencias Hoy</div>
          <div className="font-display text-2xl font-bold mt-1" style={{ color: gym.primaryColor }}>
            {data.kpis.checkinsToday}
          </div>
          <div className="text-[11px] text-[var(--text-muted)] mt-1">
            Ayer: {data.dailySummary.checkinsYesterday} ingresos
          </div>
        </div>

        <div className="card p-4">
          <div className="text-[11px] font-semibold text-[var(--text-muted)] uppercase">Por Vencer (5d)</div>
          <div className="font-display text-2xl font-bold mt-1 text-amber-400">
            {data.kpis.expiringCount}
          </div>
          <div className="text-[11px] text-[var(--text-muted)] mt-1">
            Vencidas: <span className="text-red-400 font-semibold">{data.kpis.expiredCount}</span>
          </div>
        </div>

        <div className="card p-4">
          <div className="text-[11px] font-semibold text-[var(--text-muted)] uppercase">Cobrado Hoy</div>
          <div className="font-display text-2xl font-bold mt-1 text-emerald-400">
            {formatMoney(data.kpis.revenueToday, sym, loc)}
          </div>
          <div className="text-[11px] text-[var(--text-muted)] mt-1">
            {data.dailySummary.paymentsCountToday} movimientos hoy
          </div>
        </div>

        <div className="card p-4">
          <div className="text-[11px] font-semibold text-[var(--text-muted)] uppercase">Ingresos del Mes</div>
          <div className="font-display text-2xl font-bold mt-1">
            {formatMoney(data.kpis.revenueThisMonth, sym, loc)}
          </div>
          <div className="text-[11px] text-emerald-400 mt-1">Margen neto {data.kpis.netMarginPct}%</div>
        </div>

        <div className="card p-4">
          <div className="text-[11px] font-semibold text-[var(--text-muted)] uppercase">Saldo / Deuda</div>
          <div className="font-display text-2xl font-bold mt-1 text-red-400">
            {formatMoney(data.kpis.totalDebt, sym, loc)}
          </div>
          <div className="text-[11px] text-[var(--text-muted)] mt-1">
            NPS: {data.kpis.npsScore !== null ? <strong className="text-lime-400">{data.kpis.npsScore}</strong> : '—'}
          </div>
        </div>
      </div>

      {/* RESUMEN DEL DÍA + CHARTS */}
      <div className="grid lg:grid-cols-12 gap-4">
        {/* Daily Summary bullets */}
        <div className="lg:col-span-4 card p-5 space-y-3">
          <h2 className="font-display font-bold text-sm uppercase tracking-wider text-[var(--text-secondary)]">
            Resumen del Día
          </h2>
          <div className="space-y-2.5 text-sm">
            <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-[var(--bg-surface-2)]">
              <ScanLine className="w-4 h-4 mt-0.5 shrink-0" style={{ color: gym.primaryColor }} />
              <span className="text-xs leading-relaxed">
                Hoy ingresaron <strong>{data.dailySummary.checkinsToday} socios</strong> (frente a {data.dailySummary.checkinsYesterday} ayer).
              </span>
            </div>
            <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-[var(--bg-surface-2)]">
              <Wallet className="w-4 h-4 mt-0.5 text-emerald-400 shrink-0" />
              <span className="text-xs leading-relaxed">
                Se registraron <strong>{data.dailySummary.paymentsCountToday} cobros</strong> por un total de{' '}
                <strong className="text-emerald-400">{formatMoney(data.dailySummary.revenueToday, sym, loc)}</strong>.
              </span>
            </div>
            <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-[var(--bg-surface-2)]">
              <AlertTriangle className="w-4 h-4 mt-0.5 text-amber-400 shrink-0" />
              <span className="text-xs leading-relaxed">
                Hay <strong>{data.dailySummary.expiredCount} cuotas vencidas</strong> y{' '}
                <strong>{data.dailySummary.expiringNext5Days} vencen</strong> en los próximos 5 días.
              </span>
            </div>
            <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-[var(--bg-surface-2)]">
              <Cake className="w-4 h-4 mt-0.5 text-pink-400 shrink-0" />
              <span className="text-xs leading-relaxed">
                {data.dailySummary.birthdaysToday > 0 ? (
                  <>
                    🎉 ¡Hoy hay <strong>{data.dailySummary.birthdaysToday} cumpleaños</strong>! Envía tu saludo por WhatsApp.
                  </>
                ) : (
                  'No hay cumpleaños hoy. Revisa los próximos en el panel inferior.'
                )}
              </span>
            </div>
            {data.dailySummary.lowStockCount > 0 && (
              <button
                onClick={() => navigate('/inventory')}
                className="w-full flex items-start gap-2.5 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-left cursor-pointer"
              >
                <Package className="w-4 h-4 mt-0.5 text-amber-400 shrink-0" />
                <span className="text-xs text-amber-200">
                  <strong>{data.dailySummary.lowStockCount} productos</strong> con stock bajo en inventario. Revisar →
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Monthly Revenue Evolution */}
        <div className="lg:col-span-5 card p-5 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="font-display font-bold text-sm uppercase tracking-wider text-[var(--text-secondary)]">
                Evolución de Ingresos vs Gastos
              </h2>
              <p className="text-xs text-[var(--text-muted)]">Últimos 6 meses</p>
            </div>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.monthlyRevenue} margin={{ top: 5, right: 8, left: -15, bottom: 0 }}>
                <defs>
                  <linearGradient id="incGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={gym.primaryColor} stopOpacity={0.45} />
                    <stop offset="95%" stopColor={gym.primaryColor} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="ym" tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `${Math.round(v / 1000)}k`}
                />
                <Tooltip
                  contentStyle={{
                    background: '#11161f',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: 12,
                    fontSize: 12,
                  }}
                  formatter={(value: number) => formatMoney(value, sym, loc)}
                />
                <Area
                  type="monotone"
                  dataKey="income"
                  name="Ingresos"
                  stroke={gym.primaryColor}
                  strokeWidth={2.5}
                  fill="url(#incGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="expense"
                  name="Egresos"
                  stroke="#ef4444"
                  strokeWidth={2}
                  fill="transparent"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Revenue Origin Donut */}
        <div className="lg:col-span-3 card p-5 flex flex-col justify-between">
          <div>
            <h2 className="font-display font-bold text-sm uppercase tracking-wider text-[var(--text-secondary)]">
              Origen de Ingresos
            </h2>
            <p className="text-xs text-[var(--text-muted)]">Mes actual</p>
          </div>
          <div className="h-40 relative">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data.revenueBySource}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={45}
                  outerRadius={66}
                  paddingAngle={4}
                >
                  {data.revenueBySource.map((_, idx) => (
                    <Cell key={idx} fill={donutColors[idx % donutColors.length]} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    background: '#11161f',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: 10,
                    fontSize: 12,
                  }}
                  formatter={(v: number) => formatMoney(v, sym, loc)}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="font-display font-bold text-base">{data.kpis.netMarginPct}%</span>
              <span className="text-[10px] text-[var(--text-muted)]">Margen</span>
            </div>
          </div>
          <div className="space-y-1.5 text-xs">
            {data.revenueBySource.map((s, idx) => (
              <div key={s.name} className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ background: donutColors[idx % donutColors.length] }} />
                  {s.name}
                </span>
                <span className="font-semibold">
                  {totalSourceRev > 0 ? `${Math.round((s.value / totalSourceRev) * 100)}%` : '0%'}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* BOTTOM ACTIONABLE PANELS: Attention Members + Birthdays + Recent Activity */}
      <div className="grid lg:grid-cols-12 gap-4">
        {/* Attention Needed */}
        <div className="lg:col-span-5 card p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-display font-bold text-sm uppercase tracking-wider text-[var(--text-secondary)]">
              Alumnos que Requieren Atención
            </h2>
            <button
              onClick={() => navigate('/members?filter=DEBT')}
              className="text-xs font-semibold hover:underline flex items-center gap-0.5 cursor-pointer"
              style={{ color: gym.primaryColor }}
            >
              Ver todos <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-2">
            {data.attentionMembers.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-6 text-center">
                ¡Todo al día! Ningún socio requiere atención urgente.
              </p>
            ) : (
              data.attentionMembers.slice(0, 6).map((m) => (
                <div
                  key={`${m.id}-${m.reason}`}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[var(--bg-surface-2)] hover:bg-[var(--bg-surface-hover)] transition"
                >
                  <button
                    onClick={() => navigate(`/members/${m.id}`)}
                    className="text-left min-w-0 flex-1 cursor-pointer"
                  >
                    <div className="text-xs font-bold truncate">{m.fullName}</div>
                    <div className="text-[11px] text-[var(--text-muted)] truncate">
                      {m.planName} · {m.detail}
                    </div>
                  </button>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                      m.severity === 'danger'
                        ? 'bg-red-500/20 text-red-300'
                        : m.severity === 'warning'
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-sky-500/20 text-sky-300'
                    }`}
                  >
                    {m.reason}
                  </span>
                  {m.phone && (
                    <a
                      href={buildWhatsAppUrl(
                        m.phone,
                        `Hola ${m.fullName.split(' ')[0]} 👋, te escribimos desde ${gym.name} sobre tu membresía (${m.detail}). ¡Escríbenos para ayudarte!`
                      )}
                      target="_blank"
                      rel="noreferrer"
                      title="Enviar recordatorio WhatsApp"
                      className="p-1.5 rounded-lg bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/30"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        {/* Birthdays */}
        <div className="lg:col-span-3 card p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-display font-bold text-sm uppercase tracking-wider text-[var(--text-secondary)]">
              Próximos Cumpleaños
            </h2>
            <Cake className="w-4 h-4 text-pink-400" />
          </div>
          <div className="space-y-2.5">
            {data.upcomingBirthdays.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-6 text-center">
                Sin cumpleaños en los próximos 15 días.
              </p>
            ) : (
              data.upcomingBirthdays.map((b) => (
                <div
                  key={b.id}
                  className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                    b.isToday
                      ? 'bg-pink-500/15 border-pink-500/40'
                      : 'bg-[var(--bg-surface-2)] border-transparent'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate">{b.fullName}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {b.dayMonth} ·{' '}
                      <span className={b.isToday ? 'text-pink-300 font-bold' : ''}>
                        {b.isToday ? '🎉 ¡HOY!' : `En ${b.daysUntil} días`}
                      </span>
                    </div>
                  </div>
                  <a
                    href={buildWhatsAppUrl(
                      b.phone,
                      `🎉 ¡Feliz cumpleaños ${b.fullName.split(' ')[0]}! Todo el equipo de ${gym.name} te desea un año lleno de salud y fuerza 💪🎂.`
                    )}
                    target="_blank"
                    rel="noreferrer"
                    className="px-2.5 py-1.5 rounded-lg bg-emerald-500 text-black text-[11px] font-bold flex items-center gap-1 hover:brightness-110 shrink-0"
                  >
                    <MessageCircle className="w-3 h-3" />
                    Saludar
                  </a>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Recent Checkins & Payments */}
        <div className="lg:col-span-4 card p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-display font-bold text-sm uppercase tracking-wider text-[var(--text-secondary)]">
              Actividad en Vivo
            </h2>
            <Clock className="w-4 h-4 text-[var(--text-muted)]" />
          </div>
          <div className="space-y-2">
            {data.recentCheckins.slice(0, 4).map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between gap-2 text-xs p-2 rounded-lg bg-[var(--bg-surface-2)]"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {c.access_granted ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <XCircle className="w-4 h-4 text-red-400 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{c.visitor_name}</div>
                    <div className="text-[10px] text-[var(--text-muted)]">
                      {c.check_in_method} · {formatDateTime(c.checked_in_at)}
                    </div>
                  </div>
                </div>
                <span className="text-[10px] font-mono text-[var(--text-muted)]">
                  {c.member_code ? `#${c.member_code}` : 'VISITA'}
                </span>
              </div>
            ))}
            <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1.5">
              <div className="text-[10px] font-bold uppercase text-[var(--text-muted)]">Últimos Cobros</div>
              {data.recentPayments.slice(0, 3).map((p) => (
                <div key={p.id} className="flex items-center justify-between text-xs">
                  <span className="truncate text-[var(--text-secondary)]">{p.customer_name}</span>
                  <span className="font-bold text-emerald-400">{formatMoney(p.amount_paid, sym, loc)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
