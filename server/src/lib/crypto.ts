import crypto from 'node:crypto';

const JWT_SECRET = process.env.GYM_JWT_SECRET || 'ironcore-gymos-jwt-secret-change-in-prod-2026';
const LICENSE_SECRET = process.env.GYM_LICENSE_SECRET || 'ironcore-gymos-license-master-key-2026';

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, key] = stored.split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export interface AuthTokenPayload {
  sub: number;
  username: string;
  gymId: number | null;
  isSuperadmin: boolean;
  exp: number;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(input: string): string {
  const padLen = (4 - (input.length % 4)) % 4;
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(padLen);
  return Buffer.from(normalized, 'base64').toString('utf8');
}

export function signToken(payload: Omit<AuthTokenPayload, 'exp'>, ttlHours = 24 * 7): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const fullPayload: AuthTokenPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlHours * 3600,
  };
  const body = base64UrlEncode(JSON.stringify(fullPayload));
  const sig = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${header}.${body}`)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  return `${header}.${body}.${sig}`;
}

export function verifyToken(token: string): AuthTokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const expected = crypto
      .createHmac('sha256', JWT_SECRET)
      .update(`${header}.${body}`)
      .digest('base64')
      .replace(/=/g, '')
      .replace(/\+/g, '-')
      .replace(/\//g, '_');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const payload = JSON.parse(base64UrlDecode(body)) as AuthTokenPayload;
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

export interface LicenseKeySpec {
  tier: 'BARRIO' | 'PRO' | 'ENTERPRISE';
  cycle: 'TRIAL_14D' | 'MENSUAL' | 'ANUAL' | 'VITALICIA';
  maxMembers: number;
  maxStaff: number;
  expiresAt: string | null; // YYYY-MM-DD or null for lifetime
}

/**
 * Generates a human-friendly, cryptographically verifiable license key:
 * Format: ICG-{TIER}-{CYCLE_CODE}-{EXP_CODE}-{NONCE}-{HMAC8}
 * Works offline in neighborhood gyms AND online in SaaS multi-tenant mode!
 */
export function generateSignedLicenseKey(spec: LicenseKeySpec): string {
  const tierCode = spec.tier === 'BARRIO' ? 'BAR' : spec.tier === 'PRO' ? 'PRO' : 'ENT';
  const cycleMap: Record<LicenseKeySpec['cycle'], string> = {
    TRIAL_14D: 'T14',
    MENSUAL: 'MES',
    ANUAL: 'ANU',
    VITALICIA: 'VIT',
  };
  const cycleCode = cycleMap[spec.cycle];
  const expCode = spec.expiresAt ? spec.expiresAt.replace(/-/g, '') : '99991231';
  const nonce = crypto.randomBytes(3).toString('hex').toUpperCase();
  const base = `ICG-${tierCode}-${cycleCode}-${expCode}-${nonce}`;
  const sig = crypto
    .createHmac('sha256', LICENSE_SECRET)
    .update(base)
    .digest('hex')
    .slice(0, 8)
    .toUpperCase();
  return `${base}-${sig}`;
}

export function verifySignedLicenseKey(key: string): {
  valid: boolean;
  tier?: 'BARRIO' | 'PRO' | 'ENTERPRISE';
  cycle?: LicenseKeySpec['cycle'];
  expiresAt?: string | null;
  expired?: boolean;
} {
  const clean = key.trim().toUpperCase();
  const parts = clean.split('-');
  if (parts.length !== 6 || parts[0] !== 'ICG') return { valid: false };
  const [prefix, tierCode, cycleCode, expCode, nonce, sig] = parts;
  const base = `${prefix}-${tierCode}-${cycleCode}-${expCode}-${nonce}`;
  const expected = crypto
    .createHmac('sha256', LICENSE_SECRET)
    .update(base)
    .digest('hex')
    .slice(0, 8)
    .toUpperCase();
  if (sig !== expected) return { valid: false };

  const tierMap: Record<string, 'BARRIO' | 'PRO' | 'ENTERPRISE'> = {
    BAR: 'BARRIO',
    PRO: 'PRO',
    ENT: 'ENTERPRISE',
  };
  const cycleMap: Record<string, LicenseKeySpec['cycle']> = {
    T14: 'TRIAL_14D',
    MES: 'MENSUAL',
    ANU: 'ANUAL',
    VIT: 'VITALICIA',
  };
  const tier = tierMap[tierCode];
  const cycle = cycleMap[cycleCode];
  if (!tier || !cycle) return { valid: false };

  const expiresAt =
    expCode === '99991231'
      ? null
      : `${expCode.slice(0, 4)}-${expCode.slice(4, 6)}-${expCode.slice(6, 8)}`;
  const today = new Date().toISOString().slice(0, 10);
  const expired = expiresAt !== null && expiresAt < today;

  return { valid: true, tier, cycle, expiresAt, expired };
}

export function randomToken(bytes = 12): string {
  return crypto.randomBytes(bytes).toString('hex');
}
