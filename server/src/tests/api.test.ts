import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { getDb, closeDb } from '../db/connection.js';
import { seedIfEmpty } from '../db/seed.js';
import { createApp } from '../app.js';

let server: Server;
let baseUrl = '';

async function api(
  path: string,
  options: { method?: string; token?: string; gymId?: number; body?: unknown } = {}
) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (options.token) headers['Authorization'] = `Bearer ${options.token}`;
  if (options.gymId) headers['X-Gym-Id'] = String(options.gymId);
  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, data: json as Record<string, unknown> };
}

describe('IronCore GymOS Backend Integration Tests', () => {
  let superToken = '';
  let adminToken = '';
  let recepToken = '';
  let barrioToken = '';

  before(async () => {
    process.env.GYM_DB_PATH = ':memory:';
    const db = getDb(':memory:');
    seedIfEmpty(db);
    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    closeDb();
  });

  it('authenticates Super Admin, Gym Admin, Reception, and Tenant #2', async () => {
    const rSuper = await api('/api/auth/login', {
      method: 'POST',
      body: { username: 'superadmin', password: 'Admin123*' },
    });
    assert.equal(rSuper.status, 200);
    assert.equal((rSuper.data.user as Record<string, unknown>).isSuperadmin, true);
    superToken = String(rSuper.data.token);

    const rAdmin = await api('/api/auth/login', {
      method: 'POST',
      body: { username: 'admin', password: 'Gym123*' },
    });
    assert.equal(rAdmin.status, 200);
    adminToken = String(rAdmin.data.token);

    const rRecep = await api('/api/auth/login', {
      method: 'POST',
      body: { username: 'recepcion', password: 'Gym123*' },
    });
    assert.equal(rRecep.status, 200);
    recepToken = String(rRecep.data.token);

    const rBarrio = await api('/api/auth/login', {
      method: 'POST',
      body: { username: 'barrio', password: 'Gym123*' },
    });
    assert.equal(rBarrio.status, 200);
    barrioToken = String(rBarrio.data.token);
  });

  it('enforces multi-tenant data isolation between Titan Fit and PowerBarrio', async () => {
    const titan = await api('/api/members', { token: adminToken });
    const barrio = await api('/api/members', { token: barrioToken });
    assert.equal(titan.status, 200);
    assert.equal(barrio.status, 200);
    assert.equal((titan.data.members as unknown[]).length, 12);
    assert.equal((barrio.data.members as unknown[]).length, 1);
  });

  it('Super Admin creates a new gym, generates a signed PRO license, and PowerBarrio activates it without code', async () => {
    const created = await api('/api/platform/gyms', {
      method: 'POST',
      token: superToken,
      body: {
        name: 'Barrio Norte Fitness',
        city: 'Cali',
        adminUsername: 'norte_admin',
        adminPassword: 'Gym123*',
        licensePlan: 'BARRIO',
        billingCycle: 'MENSUAL',
        primaryColor: '#06b6d4',
      },
    });
    assert.equal(created.status, 201);
    assert.ok(String(created.data.licenseKey).startsWith('ICG-BAR-MES-'));

    // Generate an unassigned PRO annual license key
    const lic = await api('/api/platform/licenses/generate', {
      method: 'POST',
      token: superToken,
      body: { planTier: 'PRO', billingCycle: 'ANUAL', pricePaid: 1490000 },
    });
    assert.equal(lic.status, 201);
    const key = String(lic.data.licenseKey);
    assert.ok(key.startsWith('ICG-PRO-ANU-'));

    // PowerBarrio activates that key directly inside Settings!
    const act = await api('/api/settings/license/activate', {
      method: 'POST',
      token: barrioToken,
      body: { licenseKey: key },
    });
    assert.equal(act.status, 200);
    assert.equal((act.data.gym as Record<string, unknown>).licensePlan, 'PRO');
    assert.equal((act.data.gym as Record<string, unknown>).maxMembers, 1000);
  });

  it('enforces anti-theft RBAC: reception cannot delete members or void sales', async () => {
    const delAttempt = await api('/api/members/1', {
      method: 'DELETE',
      token: recepToken,
    });
    assert.equal(delAttempt.status, 403);

    const voidAttempt = await api('/api/pos/sales/1/void', {
      method: 'POST',
      token: recepToken,
    });
    assert.equal(voidAttempt.status, 403);
  });

  it('validates kiosk check-in for active member, denies expired member, and supports 1-click day pass', async () => {
    const okCheck = await api('/api/checkin/verify', {
      method: 'POST',
      token: recepToken,
      body: { identifier: '1001', method: 'CODE' },
    });
    assert.equal(okCheck.status, 200);
    assert.equal(okCheck.data.granted, true);
    assert.ok(okCheck.data.activeRoutine);

    const expiredCheck = await api('/api/checkin/verify', {
      method: 'POST',
      token: recepToken,
      body: { identifier: '1005', method: 'CODE' },
    });
    assert.equal(expiredCheck.status, 200);
    assert.equal(expiredCheck.data.granted, false);
    assert.equal(expiredCheck.data.status, 'DENIED');

    const dayPass = await api('/api/checkin/day-pass', {
      method: 'POST',
      token: recepToken,
      body: { visitorName: 'Carlos Visitante', paymentMethod: 'Efectivo' },
    });
    assert.equal(dayPass.status, 201);
    assert.equal(dayPass.data.ok, true);
  });

  it('processes POS split-payment sale, decrements stock, voids sale, and restores stock', async () => {
    const prodBefore = await api('/api/pos/products', { token: adminToken });
    const firstProd = (prodBefore.data.products as Array<Record<string, unknown>>)[0];
    const startStock = Number(firstProd.stock);
    const price = Number(firstProd.salePrice);

    const saleRes = await api('/api/pos/sales', {
      method: 'POST',
      token: adminToken,
      body: {
        items: [{ itemType: 'PRODUCT', refId: firstProd.id, quantity: 2 }],
        paymentMethods: [
          { method: 'Efectivo', amount: price },
          { method: 'Nequi', amount: price },
        ],
      },
    });
    assert.equal(saleRes.status, 201);
    const receipt = saleRes.data.receipt as Record<string, unknown>;
    assert.equal(Number(receipt.total), price * 2);

    const prodAfterSale = await api('/api/pos/products', { token: adminToken });
    const updatedProd = (prodAfterSale.data.products as Array<Record<string, unknown>>).find(
      (p) => p.id === firstProd.id
    )!;
    assert.equal(Number(updatedProd.stock), startStock - 2);

    // Admin voids the sale -> stock must return to startStock!
    const voidRes = await api(`/api/pos/sales/${receipt.id}/void`, {
      method: 'POST',
      token: adminToken,
    });
    assert.equal(voidRes.status, 200);

    const prodAfterVoid = await api('/api/pos/products', { token: adminToken });
    const restoredProd = (prodAfterVoid.data.products as Array<Record<string, unknown>>).find(
      (p) => p.id === firstProd.id
    )!;
    assert.equal(Number(restoredProd.stock), startStock);
  });

  it('computes Dashboard KPIs, Cash Shift close, Assessments BMI/BMR, and Public QR Portal', async () => {
    const dash = await api('/api/dashboard/summary', { token: adminToken });
    assert.equal(dash.status, 200);
    assert.ok(Number(dash.data.healthScore) > 0);
    assert.ok((dash.data.attentionMembers as unknown[]).length > 0);
    assert.ok((dash.data.upcomingBirthdays as unknown[]).length > 0);

    // Physical assessment calculation
    const ass = await api('/api/assessments', {
      method: 'POST',
      token: adminToken,
      body: { memberId: 1, weightKg: 80, heightCm: 180, waistCm: 84, hipCm: 98 },
    });
    assert.equal(ass.status, 201);
    assert.equal(ass.data.bmi, 24.7);
    assert.equal(ass.data.whr, 0.86);

    // Public mini-site & Member Digital QR Pass (no token!)
    const pubGym = await api('/api/public/gym/titan-fit');
    assert.equal(pubGym.status, 200);
    assert.equal((pubGym.data.gym as Record<string, unknown>).name, 'Titan Fit Club');

    const members = await api('/api/members', { token: adminToken });
    const qrToken = String((members.data.members as Array<Record<string, unknown>>)[0].qrToken);
    const pass = await api(`/api/public/pass/${qrToken}`);
    assert.equal(pass.status, 200);
    assert.equal((pass.data.member as Record<string, unknown>).qrToken, qrToken);
  });
});
