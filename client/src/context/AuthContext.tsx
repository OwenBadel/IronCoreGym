import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  apiFetch,
  getStoredToken,
  setStoredToken,
  setStoredActiveGymId,
} from '../api/client';
import type { AuthUser, GymConfig, GymSummaryItem } from '../types';

interface AuthContextValue {
  user: AuthUser | null;
  gym: GymConfig | null;
  gyms: GymSummaryItem[];
  loading: boolean;
  login: (username: string, password: string) => Promise<{ user: AuthUser; gym: GymConfig | null }>;
  logout: () => void;
  refreshSession: (overrideGymId?: number | null) => Promise<void>;
  switchGym: (gymId: number | null) => Promise<void>;
  updateLocalGym: (updated: GymConfig) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [gym, setGym] = useState<GymConfig | null>(null);
  const [gyms, setGyms] = useState<GymSummaryItem[]>([]);
  const [loading, setLoading] = useState(true);

  const refreshSession = useCallback(async (overrideGymId?: number | null) => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setGym(null);
      setGyms([]);
      setLoading(false);
      return;
    }
    try {
      const data = await apiFetch<{
        user: AuthUser;
        gym: GymConfig | null;
        gyms: GymSummaryItem[];
      }>('/api/auth/me', { gymIdOverride: overrideGymId });
      setUser(data.user);
      setGym(data.gym);
      setGyms(data.gyms || []);
    } catch {
      setStoredToken(null);
      setStoredActiveGymId(null);
      setUser(null);
      setGym(null);
      setGyms([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  const login = async (username: string, password: string) => {
    const data = await apiFetch<{
      token: string;
      user: AuthUser;
      gym: GymConfig | null;
      gyms: GymSummaryItem[];
    }>('/api/auth/login', {
      method: 'POST',
      body: { username, password },
      skipAuth: true,
    });
    setStoredToken(data.token);
    if (data.user.isSuperadmin) {
      setStoredActiveGymId(null);
    } else if (data.gym) {
      setStoredActiveGymId(data.gym.id);
    }
    setUser(data.user);
    setGym(data.gym);
    setGyms(data.gyms || []);
    return { user: data.user, gym: data.gym };
  };

  const logout = () => {
    setStoredToken(null);
    setStoredActiveGymId(null);
    setUser(null);
    setGym(null);
    setGyms([]);
  };

  const switchGym = async (gymId: number | null) => {
    setStoredActiveGymId(gymId);
    await refreshSession(gymId);
  };

  const updateLocalGym = (updated: GymConfig) => {
    setGym(updated);
    setGyms((prev) =>
      prev.map((g) =>
        g.id === updated.id
          ? {
              ...g,
              name: updated.name,
              slug: updated.slug,
              city: updated.city,
              primaryColor: updated.primaryColor,
              licensePlan: updated.licensePlan,
              licenseStatus: updated.licenseStatus,
              logoUrl: updated.logoUrl,
            }
          : g
      )
    );
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        gym,
        gyms,
        loading,
        login,
        logout,
        refreshSession,
        switchGym,
        updateLocalGym,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
