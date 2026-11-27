import { useEffect, useState, useCallback } from 'react';
import { BarChart3, Download, DollarSign, TrendingDown, TrendingUp, AlertCircle } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip } from 'recharts';
import { apiFetch, downloadWithAuth } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { formatDateShort, formatMoney } from '../utils/format';

interface ReportOverview {
  range: { from: string; to: string };
  financial: {
    totalIncome: number;
    totalExpense: number;
    netProfit: number;
    byMethod: Array<{ method: string; amount: number }>;
    byConcept: Array<{ concept: string; type: string; total: number; count: number }>;
  };
  dailyAttendance: Array<{ day: string; checkins: number }>;
  topProducts: Array<{ name: string; units: number; revenue: number }>;
  planDistribution: Array<{ plan: string; activeCount: number; value: number }>;
  inventorySummary: {
    skuCount: number;
    totalUnits: number;
    inventoryCostValue: number;
    inventoryRetailValue: number;
    lowStockCount: number;
  };
  debtList: Array<{
    id: number;
    member_id: number;
    member_code: string;
    first_name: string;
    last_name: string;
    phone: string;
    plan_name_snapshot: string;
    balance_due: number;
    end_date: string;
  }>;
}

export function ReportsPage() {
  const { gym } = useAuth();
  const { toast } = useTheme();
  const today = new Date().toISOString().slice(0, 10);
  const thirtyAgo = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);

  const [from, setFrom] = useState(thirtyAgo);
  const [to, setTo] = useState(today);
  const [data, setData] = useState<ReportOverview | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<ReportOverview>(`/api/reports/overview?from=${from}&to=${to}`);
      setData(res);
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }, [from, to, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleExportCsv = async () => {
    try {
      await downloadWithAuth(`/api/reports/export.csv?from=${from}&to=${to}`, `reporte_caja_${from}_${to}.csv`);
      toast('CSV descargado listo para Excel');
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  if (!data || !gym) return <div className="p-8 text-center text-[var(--text-muted)]">Generando reportes...</div>;

  const sym = gym.currencySymbol || '$';
  const loc = gym.locale || 'es-CO';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <BarChart3 className="w-6 h-6" style={{ color: gym.primaryColor }} />
            Reportes Gerenciales y Analítica
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Ingresos por método de pago, gastos, utilidad neta, asistencias diarias, cartera por cobrar e inventario.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input type="date" className="input-field w-36 text-xs" value={from} onChange={(e) => setFrom(e.target.value)} />
          <span className="text-xs text-[var(--text-muted)]">a</span>
          <input type="date" className="input-field w-36 text-xs" value={to} onChange={(e) => setTo(e.target.value)} />
          <button onClick={handleExportCsv} className="btn-primary px-4 py-2 text-xs flex items-center gap-1.5 cursor-pointer">
            <Download className="w-4 h-4" />
            Exportar Excel (CSV)
          </button>
        </div>
      </div>

      {/* Top Financial KPIs */}
      <div className="grid sm:grid-cols-3 gap-4">
        <div className="card p-5">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>Ingresos Totales</span>
            <TrendingUp className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="font-display text-3xl font-bold text-emerald-400 mt-1">
            {formatMoney(data.financial.totalIncome, sym, loc)}
          </div>
        </div>
        <div className="card p-5">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>Egresos / Gastos</span>
            <TrendingDown className="w-4 h-4 text-red-400" />
          </div>
          <div className="font-display text-3xl font-bold text-red-400 mt-1">
            {formatMoney(data.financial.totalExpense, sym, loc)}
          </div>
        </div>
        <div className="card p-5">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>Utilidad Neta del Periodo</span>
            <DollarSign className="w-4 h-4" style={{ color: gym.primaryColor }} />
          </div>
          <div className="font-display text-3xl font-bold mt-1" style={{ color: gym.primaryColor }}>
            {formatMoney(data.financial.netProfit, sym, loc)}
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid lg:grid-cols-2 gap-4">
        <div className="card p-5">
          <h3 className="font-display font-bold text-sm mb-3">Ingresos por Método de Pago</h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.financial.byMethod}>
                <XAxis dataKey="method" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                <Tooltip
                  contentStyle={{ background: '#11161f', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 10, fontSize: 12 }}
                  formatter={(v: number) => formatMoney(v, sym, loc)}
                />
                <Bar dataKey="amount" name="Recaudo" fill={gym.primaryColor} radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-5">
          <h3 className="font-display font-bold text-sm mb-3">Asistencias Diarias</h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.dailyAttendance}>
                <XAxis dataKey="day" tick={{ fill: '#94a3b8', fontSize: 10 }} tickFormatter={(d) => d.slice(5)} />
                <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} />
                <Tooltip contentStyle={{ background: '#11161f', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 10, fontSize: 12 }} />
                <Bar dataKey="checkins" name="Ingresos" fill="#38bdf8" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Bottom breakdowns */}
      <div className="grid lg:grid-cols-2 gap-4">
        <div className="card p-5 space-y-3">
          <h3 className="font-display font-bold text-sm">Distribución de Membresías Activas</h3>
          {data.planDistribution.map((p) => (
            <div key={p.plan} className="flex items-center justify-between p-2.5 rounded-xl bg-[var(--bg-surface-2)] text-xs">
              <span className="font-bold">{p.plan}</span>
              <span className="text-[var(--text-secondary)]">
                <strong>{p.activeCount} socios</strong> · {formatMoney(p.value, sym, loc)}
              </span>
            </div>
          ))}
        </div>

        <div className="card p-5 space-y-3">
          <h3 className="font-display font-bold text-sm flex items-center gap-1.5">
            <AlertCircle className="w-4 h-4 text-red-400" />
            Cartera Pendiente por Cobrar ({data.debtList.length})
          </h3>
          {data.debtList.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">¡Sin cartera vencida!</p>
          ) : (
            data.debtList.map((d) => (
              <div key={d.id} className="flex items-center justify-between p-2.5 rounded-xl bg-[var(--bg-surface-2)] text-xs">
                <div>
                  <div className="font-bold">{d.first_name} {d.last_name} (#{d.member_code})</div>
                  <div className="text-[11px] text-[var(--text-muted)]">{d.plan_name_snapshot} · Vence {formatDateShort(d.end_date)}</div>
                </div>
                <span className="font-bold text-red-400">{formatMoney(d.balance_due, sym, loc)}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
