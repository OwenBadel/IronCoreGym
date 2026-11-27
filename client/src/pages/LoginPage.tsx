import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Dumbbell,
  Crown,
  Shield,
  Users,
  Store,
  Lock,
  User,
  ArrowRight,
  Sparkles,
  CheckCircle2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

const DEMO_ACCOUNTS = [
  {
    label: 'Dueño Plataforma (Super Admin)',
    desc: 'Gestiona múltiples gimnasios, vende y genera licencias',
    username: 'superadmin',
    pass: 'Admin123*',
    badge: 'SAAS OWNER',
    color: '#f59e0b',
    icon: Crown,
  },
  {
    label: 'Titan Fit Club — Admin PRO',
    desc: 'Gimnasio completo (Lime Neon · POS · Rutinas · QR)',
    username: 'admin',
    pass: 'Gym123*',
    badge: 'PLAN PRO',
    color: '#a3e635',
    icon: Dumbbell,
  },
  {
    label: 'Titan Fit Club — Recepción',
    desc: 'Permisos anti-robo (sin eliminar ni anular pagos)',
    username: 'recepcion',
    pass: 'Gym123*',
    badge: 'RBAC STAFF',
    color: '#38bdf8',
    icon: Shield,
  },
  {
    label: 'Titan Fit Club — Entrenador',
    desc: 'Rutinas, clases grupales y evaluación corporal',
    username: 'coach',
    pass: 'Gym123*',
    badge: 'COACH',
    color: '#a78bfa',
    icon: Users,
  },
  {
    label: 'PowerBarrio Gym — Admin Barrio',
    desc: 'Segundo gimnasio aislado (Tema Naranja · Plan Barrio)',
    username: 'barrio',
    pass: 'Gym123*',
    badge: 'MULTI-GYM',
    color: '#f97316',
    icon: Store,
  },
];

export function LoginPage() {
  const { login } = useAuth();
  const { toast } = useTheme();
  const navigate = useNavigate();
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('Gym123*');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const submitLogin = async (u: string, p: string) => {
    setError('');
    setLoading(true);
    try {
      const { user } = await login(u, p);
      toast(`Bienvenido(a), ${user.fullName}`);
      if (user.isSuperadmin) {
        navigate('/platform');
      } else if (user.permissions.modules.length === 1 && user.permissions.modules[0] === 'kiosk') {
        navigate('/kiosk');
      } else {
        navigate('/');
      }
    } catch (err) {
      setError((err as Error).message || 'Error al iniciar sesión');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitLogin(username, password);
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-[#070a0f] text-white">
      {/* Left Hero Panel */}
      <div className="lg:col-span-6 p-8 lg:p-14 flex flex-col justify-between relative overflow-hidden border-b lg:border-b-0 lg:border-r border-white/10">
        <div
          className="absolute -top-32 -left-32 w-96 h-96 rounded-full blur-3xl opacity-20 pointer-events-none"
          style={{ background: '#a3e635' }}
        />
        <div
          className="absolute -bottom-32 -right-32 w-96 h-96 rounded-full blur-3xl opacity-15 pointer-events-none"
          style={{ background: '#10b981' }}
        />

        <div className="relative z-10">
          <div className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-lime-400/10 border border-lime-400/25 text-lime-300 text-xs font-semibold mb-8">
            <Sparkles className="w-3.5 h-3.5" />
            Plataforma Multi-Gimnasio White-Label + Licenciamiento
          </div>

          <div className="flex items-center gap-3 mb-4">
            <div className="w-12 h-12 rounded-2xl bg-lime-400 text-black flex items-center justify-center shadow-lg shadow-lime-400/20">
              <Dumbbell className="w-6 h-6" />
            </div>
            <div>
              <h1 className="font-display text-3xl font-bold tracking-tight">IronCore GymOS</h1>
              <p className="text-xs text-slate-400">ERP Integral para Gimnasios · Local y SaaS</p>
            </div>
          </div>

          <p className="text-slate-300 text-base leading-relaxed max-w-lg mt-5">
            Administra gimnasios de barrio o cadenas fitness desde un solo software personalizable sin tocar código:
            <strong className="text-white"> logo, colores, precios, licencias firmadas, control de acceso QR, POS, caja, rutinas y WhatsApp.</strong>
          </p>

          <div className="grid sm:grid-cols-2 gap-3 mt-8 max-w-lg">
            {[
              'Marca Blanca editable en vivo sin código',
              'Consola Dueño + Generador de Licencias',
              'Kiosco QR / RFID con restricción horaria',
              'POS, Inventario, Abonos y Corte de Caja',
              'Rutinas, Clases Grupales y Evaluación Física',
              'Carnet Digital QR y Mini-Web por Gimnasio',
            ].map((feat) => (
              <div key={feat} className="flex items-center gap-2 text-xs text-slate-300">
                <CheckCircle2 className="w-4 h-4 text-lime-400 shrink-0" />
                <span>{feat}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="relative z-10 mt-10 pt-6 border-t border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
          <span>Demo lista con 2 gimnasios aislados (Titan Fit & PowerBarrio)</span>
          <a
            href="/portal/titan-fit"
            target="_blank"
            rel="noreferrer"
            className="text-lime-400 hover:underline font-medium"
          >
            Ver Mini-Web Demo (/portal/titan-fit) →
          </a>
        </div>
      </div>

      {/* Right Login + Quick Demo Switcher */}
      <div className="lg:col-span-6 p-6 sm:p-10 lg:p-14 flex items-center justify-center">
        <div className="w-full max-w-md space-y-6">
          <div>
            <h2 className="font-display text-2xl font-bold">Iniciar Sesión</h2>
            <p className="text-sm text-slate-400 mt-1">
              Ingresa tus credenciales o prueba cualquier perfil con un clic.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 card p-6">
            {error && (
              <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/35 text-red-300 text-xs font-medium">
                {error}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Usuario o Correo
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="input-field pl-9"
                  placeholder="superadmin, admin, barrio..."
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Contraseña
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="input-field pl-9"
                  placeholder="••••••••"
                  required
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full py-2.5 text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <span>{loading ? 'Ingresando...' : 'Entrar al Sistema'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {/* 1-Click Role Tester */}
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2.5">
              Acceso Rápido de Demostración (1 Clic)
            </div>
            <div className="space-y-2">
              {DEMO_ACCOUNTS.map((acc) => {
                const Icon = acc.icon;
                return (
                  <button
                    key={acc.username}
                    type="button"
                    disabled={loading}
                    onClick={() => {
                      setUsername(acc.username);
                      setPassword(acc.pass);
                      submitLogin(acc.username, acc.pass);
                    }}
                    className="w-full text-left p-3 rounded-xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.07] hover:border-white/25 transition flex items-center gap-3 cursor-pointer"
                  >
                    <div
                      className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
                      style={{ background: `${acc.color}22`, color: acc.color }}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-white truncate">{acc.label}</span>
                        <span
                          className="text-[10px] font-bold px-1.5 py-0.5 rounded"
                          style={{ background: `${acc.color}25`, color: acc.color }}
                        >
                          {acc.badge}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">{acc.desc}</div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-500 shrink-0" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
