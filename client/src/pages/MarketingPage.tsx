import React, { useEffect, useState, useCallback } from 'react';
import { MessageSquareHeart, MessageCircle, Star, Send } from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { buildWhatsAppUrl, formatMoney } from '../utils/format';

interface AudienceItem {
  id: number;
  fullName: string;
  phone: string;
  planName?: string;
  endDate?: string;
  balanceDue?: number;
  daysUntil?: number;
  message: string;
}

interface MarketingData {
  segments: {
    expiring: AudienceItem[];
    expired: AudienceItem[];
    withDebt: AudienceItem[];
    birthdays: AudienceItem[];
    inactive: AudienceItem[];
  };
  nps: {
    score: number | null;
    total: number;
    promoters: number;
    passives: number;
    detractors: number;
    responses: Array<{ id: number; score: number; comment: string; first_name?: string; last_name?: string }>;
  };
}

export function MarketingPage() {
  const { gym } = useAuth();
  const { toast } = useTheme();
  const [data, setData] = useState<MarketingData | null>(null);
  const [seg, setSeg] = useState<'expiring' | 'expired' | 'withDebt' | 'birthdays' | 'inactive'>('expiring');
  const [npsScoreInput, setNpsScoreInput] = useState(10);
  const [npsComment, setNpsComment] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<MarketingData>('/api/marketing/audiences');
      setData(res);
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const logWhatsApp = async (item: AudienceItem) => {
    try {
      await apiFetch('/api/marketing/campaigns/log', {
        method: 'POST',
        body: { campaignType: seg.toUpperCase(), recipientCount: 1, messageTemplate: item.message },
      });
    } catch {
      // non-fatal
    }
  };

  const handleAddNps = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/marketing/nps', {
        method: 'POST',
        body: { score: npsScoreInput, comment: npsComment },
      });
      toast('Encuesta NPS registrada');
      setNpsComment('');
      load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  if (!data || !gym) return <div className="p-8 text-center text-[var(--text-muted)]">Cargando fidelización y marketing...</div>;

  const list = data.segments[seg] || [];
  const sym = gym.currencySymbol || '$';

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold flex items-center gap-2">
          <MessageSquareHeart className="w-6 h-6" style={{ color: gym.primaryColor }} />
          Marketing WhatsApp, Recordatorios y NPS
        </h1>
        <p className="text-xs text-[var(--text-secondary)]">
          Recupera socios vencidos, cobra saldos y felicita cumpleaños con mensajes pre-personalizados en 1 clic.
        </p>
      </div>

      <div className="grid lg:grid-cols-12 gap-5">
        {/* WhatsApp Segments */}
        <div className="lg:col-span-8 space-y-4">
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'expiring', label: `Por vencer (${data.segments.expiring.length})` },
              { id: 'expired', label: `Vencidos (${data.segments.expired.length})` },
              { id: 'withDebt', label: `Con deuda (${data.segments.withDebt.length})` },
              { id: 'birthdays', label: `Cumpleaños (${data.segments.birthdays.length})` },
              { id: 'inactive', label: `Inactivos (${data.segments.inactive.length})` },
            ].map((s) => (
              <button
                key={s.id}
                onClick={() => setSeg(s.id as typeof seg)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                  seg === s.id ? 'bg-[var(--brand-primary)] text-[var(--brand-primary-fg)]' : 'card text-[var(--text-secondary)]'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          <div className="space-y-2.5">
            {list.length === 0 ? (
              <div className="card p-10 text-center text-xs text-[var(--text-muted)]">
                No hay socios en este segmento ahora mismo.
              </div>
            ) : (
              list.map((item) => (
                <div key={item.id} className="card p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-sm">{item.fullName}</div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        {item.planName || ''} {item.balanceDue ? `· Saldo: ${formatMoney(item.balanceDue, sym)}` : ''} {item.endDate ? `· Vence: ${item.endDate}` : ''}
                      </div>
                    </div>
                    <a
                      href={buildWhatsAppUrl(item.phone, item.message)}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => logWhatsApp(item)}
                      className="px-3.5 py-2 rounded-xl bg-emerald-500 text-black font-bold text-xs flex items-center gap-1.5 hover:brightness-110"
                    >
                      <MessageCircle className="w-4 h-4" />
                      Enviar WhatsApp
                    </a>
                  </div>
                  <div className="p-3 rounded-xl bg-[var(--bg-surface-2)] text-xs text-[var(--text-secondary)] italic">
                    "{item.message}"
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* NPS Card (inspired by Trainingym!) */}
        <div className="lg:col-span-4 space-y-4">
          <div className="card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-sm uppercase tracking-wider text-[var(--text-secondary)]">
                Net Promoter Score (NPS)
              </h3>
              <Star className="w-4 h-4 text-amber-400" />
            </div>
            <div className="text-center py-2">
              <div className="font-display text-5xl font-bold" style={{ color: gym.primaryColor }}>
                {data.nps.score !== null ? data.nps.score : '—'}
              </div>
              <div className="text-xs text-[var(--text-muted)] mt-1">{data.nps.total} encuestas registradas</div>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="p-2 rounded-lg bg-emerald-500/15 text-emerald-300">
                <div className="font-bold text-base">{data.nps.promoters}</div>
                <div className="text-[10px]">Promotores</div>
              </div>
              <div className="p-2 rounded-lg bg-amber-500/15 text-amber-300">
                <div className="font-bold text-base">{data.nps.passives}</div>
                <div className="text-[10px]">Pasivos</div>
              </div>
              <div className="p-2 rounded-lg bg-red-500/15 text-red-300">
                <div className="font-bold text-base">{data.nps.detractors}</div>
                <div className="text-[10px]">Detractores</div>
              </div>
            </div>

            <form onSubmit={handleAddNps} className="pt-3 border-t border-[var(--border-subtle)] space-y-2.5">
              <div className="text-xs font-bold">Registrar Feedback de Socio (0–10)</div>
              <input
                type="range"
                min={0}
                max={10}
                value={npsScoreInput}
                onChange={(e) => setNpsScoreInput(Number(e.target.value))}
                className="w-full"
              />
              <div className="text-center font-display font-bold text-lg">{npsScoreInput} / 10</div>
              <input
                className="input-field text-xs"
                placeholder="Comentario del cliente..."
                value={npsComment}
                onChange={(e) => setNpsComment(e.target.value)}
              />
              <button type="submit" className="btn-primary w-full py-2 text-xs flex items-center justify-center gap-1.5 cursor-pointer">
                <Send className="w-3.5 h-3.5" />
                Guardar Calificación
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
