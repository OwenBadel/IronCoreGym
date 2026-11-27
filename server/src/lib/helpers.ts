export function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function nowLocalSQLite(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
}

export function addDaysISO(dateISO: string, days: number): string {
  const [y, m, d] = dateISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function addDurationISO(
  startDateISO: string,
  durationType: string,
  durationValue: number
): string {
  const [y, m, d] = startDateISO.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const val = Math.max(1, durationValue || 1);
  if (durationType === 'DAYS') {
    dt.setDate(dt.getDate() + val);
  } else if (durationType === 'WEEKS') {
    dt.setDate(dt.getDate() + val * 7);
  } else if (durationType === 'MONTHS') {
    dt.setMonth(dt.getMonth() + val);
  } else if (durationType === 'SESSIONS') {
    dt.setDate(dt.getDate() + Math.max(30, val * 7));
  } else {
    dt.setMonth(dt.getMonth() + val);
  }
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function daysBetweenISO(fromISO: string, toISO: string): number {
  const [y1, m1, d1] = fromISO.split('-').map(Number);
  const [y2, m2, d2] = toISO.split('-').map(Number);
  const a = new Date(y1, m1 - 1, d1).getTime();
  const b = new Date(y2, m2 - 1, d2).getTime();
  return Math.round((b - a) / 86_400_000);
}

export function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'gym';
}

export interface ScheduleWindow {
  day: number; // 0=Dom .. 6=Sab
  start: string; // HH:MM
  end: string; // HH:MM
}

export function checkScheduleRestriction(
  restrictions: ScheduleWindow[],
  now = new Date()
): { allowed: boolean; reason?: string } {
  if (!restrictions || restrictions.length === 0) {
    return { allowed: true };
  }
  const day = now.getDay();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const currentHHMM = `${hh}:${mm}`;

  const matchingWindows = restrictions.filter((r) => r.day === day);
  if (matchingWindows.length === 0) {
    const dayNames = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
    return {
      allowed: false,
      reason: `Tu plan no habilita acceso los días ${dayNames[day]}.`,
    };
  }
  const inside = matchingWindows.some(
    (w) => currentHHMM >= w.start && currentHHMM <= w.end
  );
  if (!inside) {
    const slots = matchingWindows.map((w) => `${w.start}-${w.end}`).join(', ');
    return {
      allowed: false,
      reason: `Fuera de horario permitido para tu plan (${slots}).`,
    };
  }
  return { allowed: true };
}

export function computeTierDefaults(tier: 'BARRIO' | 'PRO' | 'ENTERPRISE') {
  if (tier === 'BARRIO') {
    return {
      maxMembers: 200,
      maxStaff: 4,
      monthlyFeeCop: 79000,
      modules: [
        'dashboard',
        'kiosk',
        'members',
        'plans',
        'pos',
        'inventory',
        'cash',
        'staff',
        'reports',
        'settings',
      ],
    };
  }
  if (tier === 'PRO') {
    return {
      maxMembers: 1000,
      maxStaff: 15,
      monthlyFeeCop: 149000,
      modules: [
        'dashboard',
        'kiosk',
        'members',
        'plans',
        'pos',
        'inventory',
        'cash',
        'training',
        'classes',
        'assessments',
        'marketing',
        'staff',
        'reports',
        'settings',
        'portal',
      ],
    };
  }
  return {
    maxMembers: 10000,
    maxStaff: 100,
    monthlyFeeCop: 289000,
    modules: [
      'dashboard',
      'kiosk',
      'members',
      'plans',
      'pos',
      'inventory',
      'cash',
      'training',
      'classes',
      'assessments',
      'marketing',
      'staff',
      'reports',
      'settings',
      'portal',
    ],
  };
}

export function calculateChurnRisk(
  daysSinceLastCheckin: number | null,
  checkinsLast30Days: number,
  daysUntilExpiry: number | null
): { level: 'LOW' | 'MEDIUM' | 'HIGH'; score: number; label: string } {
  let risk = 15;
  if (daysSinceLastCheckin === null || daysSinceLastCheckin > 21) risk += 45;
  else if (daysSinceLastCheckin > 10) risk += 25;
  else if (daysSinceLastCheckin > 5) risk += 10;

  if (checkinsLast30Days <= 2) risk += 25;
  else if (checkinsLast30Days <= 6) risk += 10;

  if (daysUntilExpiry !== null && daysUntilExpiry <= 5) risk += 15;

  const score = Math.min(100, Math.max(0, risk));
  if (score >= 65) return { level: 'HIGH', score, label: 'Riesgo Alto' };
  if (score >= 38) return { level: 'MEDIUM', score, label: 'Riesgo Medio' };
  return { level: 'LOW', score, label: 'Fidelizado' };
}
