import React, { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  ScanLine,
  Users,
  CreditCard,
  ShoppingBag,
  Package,
  Wallet,
  Dumbbell,
  CalendarDays,
  Activity,
  MessageSquareHeart,
  ShieldCheck,
  BarChart3,
  Settings,
  Crown,
  LogOut,
  Sun,
  Moon,
  Menu,
  X,
  Search,
  CheckCircle2,
  ExternalLink,
  ArrowLeft,
  Building2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

interface NavItem {
  to: string;
  label: string;
  module: string;
  icon: React.ComponentType<{ className?: string }>;
  group: 'Operación' | 'Comercial & Caja' | 'Fitness' | 'Administración';
}

const GYM_NAV: NavItem[] = [
  { to: '/', label: 'Dashboard', module: 'dashboard', icon: LayoutDashboard, group: 'Operación' },
  { to: '/kiosk', label: 'Control Acceso', module: 'kiosk', icon: ScanLine, group: 'Operación' },
  { to: '/members', label: 'Socios', module: 'members', icon: Users, group: 'Operación' },
  { to: '/plans', label: 'Planes y Tarifas', module: 'plans', icon: CreditCard, group: 'Comercial & Caja' },
  { to: '/pos', label: 'Punto de Venta', module: 'pos', icon: ShoppingBag, group: 'Comercial & Caja' },
  { to: '/inventory', label: 'Inventario', module: 'inventory', icon: Package, group: 'Comercial & Caja' },
  { to: '/cash', label: 'Caja y Cortes', module: 'cash', icon: Wallet, group: 'Comercial & Caja' },
  { to: '/training', label: 'Rutinas & Ejercicios', module: 'training', icon: Dumbbell, group: 'Fitness' },
  { to: '/classes', label: 'Clases Grupales', module: 'classes', icon: CalendarDays, group: 'Fitness' },
  { to: '/assessments', label: 'Evaluación Física', module: 'assessments', icon: Activity, group: 'Fitness' },
  { to: '/marketing', label: 'Marketing & NPS', module: 'marketing', icon: MessageSquareHeart, group: 'Administración' },
  { to: '/staff', label: 'Personal y Roles', module: 'staff', icon: ShieldCheck, group: 'Administración' },
  { to: '/reports', label: 'Reportes', module: 'reports', icon: BarChart3, group: 'Administración' },
  { to: '/settings', label: 'Marca & Licencia', module: 'settings', icon: Settings, group: 'Administración' },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const { user, gym, gyms, logout, switchGym } = useAuth();
  const { mode, toggleMode } = useTheme();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [quickSearch, setQuickSearch] = useState('');

  if (!user) return null;

  const isPlatformMode = user.isSuperadmin && !gym;
  const enabledByLicense = gym?.enabledModules || [];
  const allowedByRole = user.permissions?.modules || [];

  const visibleNav = GYM_NAV.filter((item) => {
    if (item.module === 'settings') return user.isSuperadmin || user.permissions?.can_manage_settings || allowedByRole.includes('settings');
    if (user.isSuperadmin) return true;
    const licOk = enabledByLicense.length === 0 || enabledByLicense.includes(item.module);
    const roleOk = allowedByRole.includes(item.module);
    return licOk && roleOk;
  });

  const groups: Array<NavItem['group']> = ['Operación', 'Comercial & Caja', 'Fitness', 'Administración'];

  const handleQuickSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickSearch.trim()) return;
    navigate(`/members?q=${encodeURIComponent(quickSearch.trim())}`);
    setQuickSearch('');
  };

  return (
    <div className="min-h-screen flex bg-[var(--bg-app)] text-[var(--text-primary)]">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-64 shrink-0 border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] flex flex-col transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Brand Header */}
        <div className="px-4 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            {gym?.logoUrl ? (
              <img
                src={gym.logoUrl}
                alt={gym.name}
                className="w-10 h-10 rounded-xl object-cover bg-white/95 p-0.5 shrink-0 border border-[var(--border-strong)]"
              />
            ) : (
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center font-display font-bold text-base shrink-0 shadow-lg"
                style={{
                  background: 'var(--brand-primary)',
                  color: 'var(--brand-primary-fg)',
                }}
              >
                {isPlatformMode ? <Crown className="w-5 h-5" /> : (gym?.name || 'IC').slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <div className="font-display font-bold text-sm truncate">
                {isPlatformMode ? 'IronCore GymOS' : gym?.name}
              </div>
              <div className="text-[11px] text-[var(--text-muted)] truncate flex items-center gap-1.5">
                {isPlatformMode ? (
                  <span className="text-amber-400 font-semibold">Consola Dueño SaaS</span>
                ) : (
                  <>
                    <span
                      className="inline-block w-1.5 h-1.5 rounded-full"
                      style={{ background: gym?.licenseStatus === 'ACTIVE' || gym?.licenseStatus === 'TRIAL' ? '#22c55e' : '#ef4444' }}
                    />
                    <span>Plan {gym?.licensePlan}</span>
                  </>
                )}
              </div>
            </div>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1 text-[var(--text-muted)]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
          {user.isSuperadmin && (
            <div>
              <div className="px-2.5 mb-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-400/90">
                Plataforma & Licencias
              </div>
              <button
                onClick={async () => {
                  await switchGym(null);
                  navigate('/platform');
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-semibold transition cursor-pointer ${
                  isPlatformMode
                    ? 'bg-[var(--brand-primary)] text-[var(--brand-primary-fg)] shadow-md'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Crown className="w-4 h-4 shrink-0" />
                <span>Mis Gimnasios & Licencias</span>
              </button>
            </div>
          )}

          {isPlatformMode ? (
            <div>
              <div className="px-2.5 mb-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Acceso Rápido a Clientes
              </div>
              <div className="space-y-1">
                {gyms.map((g) => (
                  <button
                    key={g.id}
                    onClick={async () => {
                      await switchGym(g.id);
                      navigate('/');
                      setSidebarOpen(false);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] transition cursor-pointer text-left"
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ background: g.primaryColor }}
                    />
                    <span className="truncate flex-1">{g.name}</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-surface-2)] border border-[var(--border-subtle)]">
                      {g.licensePlan}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            groups.map((grp) => {
              const items = visibleNav.filter((i) => i.group === grp);
              if (items.length === 0) return null;
              return (
                <div key={grp}>
                  <div className="px-2.5 mb-1 text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    {grp}
                  </div>
                  <div className="space-y-0.5">
                    {items.map((item) => {
                      const Icon = item.icon;
                      return (
                        <NavLink
                          key={item.to}
                          to={item.to}
                          end={item.to === '/'}
                          onClick={() => setSidebarOpen(false)}
                          className={({ isActive }) =>
                            `flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13.5px] font-medium transition ${
                              isActive
                                ? 'bg-[var(--brand-primary)] text-[var(--brand-primary-fg)] font-bold shadow-sm'
                                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
                            }`
                          }
                        >
                          <Icon className="w-4 h-4 shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </NavLink>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}

          {!isPlatformMode && gym && (
            <div className="pt-2 border-t border-[var(--border-subtle)]">
              <a
                href={`/portal/${gym.slug}`}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
              >
                <ExternalLink className="w-4 h-4 shrink-0" />
                <span>Ver Mini-Web Pública</span>
              </a>
            </div>
          )}
        </nav>

        {/* User Footer */}
        <div className="p-3 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-2)]/60">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-bold truncate">{user.fullName}</div>
              <div className="text-[11px] text-[var(--text-muted)] truncate">{user.roleName}</div>
            </div>
            <button
              onClick={() => {
                logout();
                navigate('/login');
              }}
              title="Cerrar sesión"
              className="p-2 rounded-lg text-[var(--text-muted)] hover:text-red-400 hover:bg-red-500/10 transition cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Wrapper */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Super Admin Support Mode Banner */}
        {user.isSuperadmin && gym && (
          <div className="px-4 py-2 bg-amber-500/15 border-b border-amber-500/30 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-amber-300 font-medium">
              <Building2 className="w-4 h-4" />
              <span>
                Modo Dueño/Soporte: administrando <strong>{gym.name}</strong> ({gym.city} · Licencia {gym.licensePlan})
              </span>
            </div>
            <button
              onClick={async () => {
                await switchGym(null);
                navigate('/platform');
              }}
              className="px-2.5 py-1 rounded-lg bg-amber-500 text-black font-bold hover:brightness-110 flex items-center gap-1 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Volver a Consola Plataforma
            </button>
          </div>
        )}

        {/* Top Header */}
        <header className="sticky top-0 z-30 h-16 px-4 lg:px-6 border-b border-[var(--border-subtle)] bg-[var(--bg-app)]/85 backdrop-blur-md flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-1 max-w-md">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg hover:bg-[var(--bg-surface)]"
            >
              <Menu className="w-5 h-5" />
            </button>
            {!isPlatformMode && (
              <form onSubmit={handleQuickSearch} className="relative flex-1">
                <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={quickSearch}
                  onChange={(e) => setQuickSearch(e.target.value)}
                  placeholder="Buscar socio por nombre, código o cédula..."
                  className="input-field pl-9 py-2 text-xs sm:text-sm"
                />
              </form>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            {!isPlatformMode && (
              <button
                onClick={() => navigate('/kiosk')}
                className="btn-primary px-3.5 py-2 text-xs sm:text-sm flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span className="hidden sm:inline">Marcar Ingreso</span>
              </button>
            )}
            <button
              onClick={toggleMode}
              title={mode === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              className="p-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] text-[var(--text-secondary)] cursor-pointer"
            >
              {mode === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Page Container */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
