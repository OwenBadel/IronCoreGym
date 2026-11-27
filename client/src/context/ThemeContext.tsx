import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { CheckCircle2, AlertTriangle, XCircle, Info, X } from 'lucide-react';
import { getContrastForeground } from '../utils/format';
import { useAuth } from './AuthContext';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

interface ToastItem {
  id: number;
  type: ToastType;
  message: string;
}

interface ThemeContextValue {
  mode: 'dark' | 'light';
  toggleMode: () => void;
  applyBrandPreview: (primary: string, secondary: string, mode?: 'dark' | 'light') => void;
  toast: (message: string, type?: ToastType) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const { gym } = useAuth();
  const [mode, setMode] = useState<'dark' | 'light'>('dark');
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const applyBrandPreview = useCallback(
    (primary: string, secondary: string, nextMode?: 'dark' | 'light') => {
      const root = document.documentElement;
      root.style.setProperty('--brand-primary', primary || '#a3e635');
      root.style.setProperty('--brand-primary-fg', getContrastForeground(primary || '#a3e635'));
      root.style.setProperty('--brand-secondary', secondary || '#10b981');
      if (nextMode) {
        setMode(nextMode);
        root.classList.toggle('light', nextMode === 'light');
        root.classList.toggle('dark', nextMode === 'dark');
      }
    },
    []
  );

  useEffect(() => {
    if (gym) {
      applyBrandPreview(gym.primaryColor, gym.secondaryColor, gym.themeMode);
      document.title = `${gym.name} — Gestión de Gimnasio`;
    } else {
      applyBrandPreview('#a3e635', '#10b981', 'dark');
      document.title = 'IronCore GymOS — Plataforma Multi-Gimnasio';
    }
  }, [gym, applyBrandPreview]);

  const toggleMode = () => {
    const next = mode === 'dark' ? 'light' : 'dark';
    setMode(next);
    document.documentElement.classList.toggle('light', next === 'light');
    document.documentElement.classList.toggle('dark', next === 'dark');
  };

  const toast = useCallback((message: string, type: ToastType = 'success') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  return (
    <ThemeContext.Provider value={{ mode, toggleMode, applyBrandPreview, toast }}>
      {children}
      {/* Toast stack */}
      <div className="fixed bottom-4 right-4 z-[90] flex flex-col gap-2 max-w-sm w-full pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto flex items-center gap-3 px-4 py-3 rounded-xl shadow-2xl border backdrop-blur-md text-sm font-medium animate-[fadeIn_0.2s_ease]"
            style={{
              background: 'var(--bg-surface)',
              borderColor:
                t.type === 'success'
                  ? 'rgba(163,230,53,0.4)'
                  : t.type === 'error'
                    ? 'rgba(239,68,68,0.45)'
                    : t.type === 'warning'
                      ? 'rgba(245,158,11,0.45)'
                      : 'var(--border-strong)',
            }}
          >
            {t.type === 'success' && <CheckCircle2 className="w-5 h-5 text-lime-400 shrink-0" />}
            {t.type === 'error' && <XCircle className="w-5 h-5 text-red-400 shrink-0" />}
            {t.type === 'warning' && <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />}
            {t.type === 'info' && <Info className="w-5 h-5 text-sky-400 shrink-0" />}
            <span className="flex-1 text-[var(--text-primary)]">{t.message}</span>
            <button
              onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}
