import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { SuperAdminPage } from './pages/SuperAdminPage';
import { DashboardPage } from './pages/DashboardPage';
import { KioskPage } from './pages/KioskPage';
import { MembersPage } from './pages/MembersPage';
import { MemberDetailPage } from './pages/MemberDetailPage';
import { PlansPage } from './pages/PlansPage';
import { PosPage } from './pages/PosPage';
import { InventoryPage } from './pages/InventoryPage';
import { CashPage } from './pages/CashPage';
import { TrainingPage } from './pages/TrainingPage';
import { ClassesPage } from './pages/ClassesPage';
import { AssessmentsPage } from './pages/AssessmentsPage';
import { MarketingPage } from './pages/MarketingPage';
import { StaffRolesPage } from './pages/StaffRolesPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';
import { PublicGymPortalPage, PublicMemberPassPage } from './pages/PublicPortalPage';

function ProtectedShell({ children, requireGym = true }: { children: React.ReactNode; requireGym?: boolean }) {
  const { user, gym, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-app)] text-[var(--text-secondary)] text-sm">
        Iniciando IronCore GymOS...
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (requireGym && user.isSuperadmin && !gym) {
    return <Navigate to="/platform" replace />;
  }
  return <Layout>{children}</Layout>;
}

function AppRoutes() {
  const { user } = useAuth();
  return (
    <Routes>
      {/* Public White-Label Mini-Site & Member Digital QR Pass */}
      <Route path="/portal/:slug" element={<PublicGymPortalPage />} />
      <Route path="/carnet/:qrToken" element={<PublicMemberPassPage />} />

      {/* Auth */}
      <Route
        path="/login"
        element={user ? <Navigate to={user.isSuperadmin ? '/platform' : '/'} replace /> : <LoginPage />}
      />

      {/* Platform Super Admin Console */}
      <Route
        path="/platform"
        element={
          <ProtectedShell requireGym={false}>
            <SuperAdminPage />
          </ProtectedShell>
        }
      />

      {/* Tenant Gym Modules */}
      <Route path="/" element={<ProtectedShell><DashboardPage /></ProtectedShell>} />
      <Route path="/kiosk" element={<ProtectedShell><KioskPage /></ProtectedShell>} />
      <Route path="/members" element={<ProtectedShell><MembersPage /></ProtectedShell>} />
      <Route path="/members/:id" element={<ProtectedShell><MemberDetailPage /></ProtectedShell>} />
      <Route path="/plans" element={<ProtectedShell><PlansPage /></ProtectedShell>} />
      <Route path="/pos" element={<ProtectedShell><PosPage /></ProtectedShell>} />
      <Route path="/inventory" element={<ProtectedShell><InventoryPage /></ProtectedShell>} />
      <Route path="/cash" element={<ProtectedShell><CashPage /></ProtectedShell>} />
      <Route path="/training" element={<ProtectedShell><TrainingPage /></ProtectedShell>} />
      <Route path="/classes" element={<ProtectedShell><ClassesPage /></ProtectedShell>} />
      <Route path="/assessments" element={<ProtectedShell><AssessmentsPage /></ProtectedShell>} />
      <Route path="/marketing" element={<ProtectedShell><MarketingPage /></ProtectedShell>} />
      <Route path="/staff" element={<ProtectedShell><StaffRolesPage /></ProtectedShell>} />
      <Route path="/reports" element={<ProtectedShell><ReportsPage /></ProtectedShell>} />
      <Route path="/settings" element={<ProtectedShell><SettingsPage /></ProtectedShell>} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ThemeProvider>
          <AppRoutes />
        </ThemeProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
