const TOKEN_KEY = 'ironcore_token';
const ACTIVE_GYM_KEY = 'ironcore_active_gym_id';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export function getStoredActiveGymId(): number | null {
  const v = localStorage.getItem(ACTIVE_GYM_KEY);
  return v ? Number(v) : null;
}

export function setStoredActiveGymId(id: number | null): void {
  if (id !== null) localStorage.setItem(ACTIVE_GYM_KEY, String(id));
  else localStorage.removeItem(ACTIVE_GYM_KEY);
}

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function apiFetch<T = Record<string, unknown>>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    gymIdOverride?: number | null;
    skipAuth?: boolean;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (!options.skipAuth) {
    const token = getStoredToken();
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const gymId = options.gymIdOverride !== undefined ? options.gymIdOverride : getStoredActiveGymId();
    if (gymId) headers['X-Gym-Id'] = String(gymId);
  }

  const res = await fetch(path, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (res.status === 204) return {} as T;
  const text = await res.text();
  let data: unknown = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = { error: text };
  }

  if (!res.ok) {
    const errObj = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
    throw new ApiError(
      String(errObj.error || `Error HTTP ${res.status}`),
      res.status,
      errObj.code ? String(errObj.code) : undefined
    );
  }
  return data as T;
}

export async function downloadWithAuth(path: string, filename: string): Promise<void> {
  const headers: Record<string, string> = {};
  const token = getStoredToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const gymId = getStoredActiveGymId();
  if (gymId) headers['X-Gym-Id'] = String(gymId);

  const res = await fetch(path, { headers });
  if (!res.ok) throw new Error('Error al exportar archivo.');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
