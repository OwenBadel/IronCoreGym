import { DatabaseSync } from 'node:sqlite';
import { getDb, closeDb } from './connection.js';
import {
  initSchema,
  DEFAULT_OPENING_HOURS,
  DEFAULT_PAYMENT_METHODS,
  DEFAULT_WHATSAPP_TEMPLATES,
  SYSTEM_CASH_CONCEPTS,
} from './schema.js';
import { hashPassword, generateSignedLicenseKey, randomToken } from '../lib/crypto.js';
import { addDaysISO, todayISO, computeTierDefaults } from '../lib/helpers.js';

export const ROLE_PRESETS = {
  Administrador: {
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
    can_delete: true,
    can_void_payments: true,
    can_apply_discounts: true,
    can_view_financials: true,
    can_manage_settings: true,
    can_manage_cash_close: true,
  },
  Recepción: {
    modules: ['dashboard', 'kiosk', 'members', 'pos', 'cash', 'classes', 'marketing'],
    can_delete: false,
    can_void_payments: false,
    can_apply_discounts: false,
    can_view_financials: false,
    can_manage_settings: false,
    can_manage_cash_close: true,
  },
  Entrenador: {
    modules: ['dashboard', 'members', 'training', 'classes', 'assessments'],
    can_delete: false,
    can_void_payments: false,
    can_apply_discounts: false,
    can_view_financials: false,
    can_manage_settings: false,
    can_manage_cash_close: false,
  },
  'Solo Kiosco': {
    modules: ['kiosk'],
    can_delete: false,
    can_void_payments: false,
    can_apply_discounts: false,
    can_view_financials: false,
    can_manage_settings: false,
    can_manage_cash_close: false,
  },
};

export function createDefaultRolesAndConcepts(db: DatabaseSync, gymId: number): Record<string, number> {
  const roleIds: Record<string, number> = {};
  const insertRole = db.prepare(
    `INSERT OR IGNORE INTO roles (gym_id, name, description, is_system, permissions_json)
     VALUES (?, ?, ?, 1, ?)`
  );
  const descriptions: Record<string, string> = {
    Administrador: 'Acceso total al gimnasio, finanzas, configuración y personal.',
    Recepción: 'Atención a socios, cobros POS, control de acceso y turnos de caja (sin eliminar ni anular).',
    Entrenador: 'Gestión de rutinas, clases grupales y evaluaciones físicas de socios.',
    'Solo Kiosco': 'Pantalla dedicada exclusivamente al registro de entradas y visitas.',
  };

  for (const [name, perms] of Object.entries(ROLE_PRESETS)) {
    insertRole.run(gymId, name, descriptions[name] || '', JSON.stringify(perms));
    const row = db
      .prepare('SELECT id FROM roles WHERE gym_id = ? AND name = ?')
      .get(gymId, name) as { id: number };
    roleIds[name] = row.id;
  }

  const insertConcept = db.prepare(
    `INSERT OR IGNORE INTO cash_concepts (gym_id, name, type, is_system) VALUES (?, ?, ?, 1)`
  );
  for (const c of SYSTEM_CASH_CONCEPTS) {
    insertConcept.run(gymId, c.name, c.type);
  }
  return roleIds;
}

const GLOBAL_EXERCISES = [
  ['Press de Banca Plano', 'Pecho', 'Barra', 'Intermedio', 'Mantén escápulas retraídas, baja controlado al pecho y empuja explosivo.'],
  ['Press Inclinado con Mancuernas', 'Pecho', 'Mancuernas', 'Principiante', 'Banco a 30°, controla la fase excéntrica de 2-3 segundos.'],
  ['Aperturas en Polea (Crossover)', 'Pecho', 'Polea', 'Intermedio', 'Codos semiflexionados, enfoca la contracción en el centro del pecho.'],
  ['Fondos en Paralelas', 'Pecho', 'Peso corporal', 'Avanzado', 'Inclina ligeramente el torso adelante para mayor énfasis pectoral.'],
  ['Dominadas Pronas', 'Espalda', 'Barra fija', 'Intermedio', 'Inicia deprimiendo escápulas y sube el pecho hacia la barra.'],
  ['Jalón al Pecho en Polea', 'Espalda', 'Máquina / Polea', 'Principiante', 'Lleva la barra a la parte superior del pecho sin balancear el torso.'],
  ['Remo con Barra Pendlay', 'Espalda', 'Barra', 'Intermedio', 'Espalda neutra paralela al suelo, tracciona hacia el abdomen bajo.'],
  ['Remo Sentado en Polea Baja', 'Espalda', 'Polea', 'Principiante', 'Pecho erguido, junta las escápulas al final del recorrido.'],
  ['Sentadilla Libre con Barra', 'Pierna', 'Barra', 'Intermedio', 'Rodillas alineadas con punteras, profundidad paralela o mayor.'],
  ['Prensa de Piernas 45°', 'Pierna', 'Máquina', 'Principiante', 'No bloquees rodillas arriba y evita despegar la zona lumbar.'],
  ['Peso Muerto Rumano', 'Pierna', 'Barra / Mancuernas', 'Intermedio', 'Bisagra de cadera manteniendo la barra pegada a las piernas.'],
  ['Hip Thrust con Barra', 'Glúteo', 'Barra', 'Intermedio', 'Empuja con talones y sostén 1 segundo la extensión máxima de cadera.'],
  ['Zancadas Búlgaras', 'Pierna', 'Mancuernas', 'Avanzado', 'Torso ligeramente inclinado, controla la estabilidad de rodilla.'],
  ['Extensión de Cuádriceps', 'Pierna', 'Máquina', 'Principiante', 'Pausa de 1 segundo arriba para máxima contracción del cuádriceps.'],
  ['Curl Femoral Acostado', 'Pierna', 'Máquina', 'Principiante', 'Cadera apoyada en el banco durante todo el movimiento.'],
  ['Press Militar con Barra', 'Hombro', 'Barra', 'Intermedio', 'Core firme y glúteos activos, empuja verticalmente sobre la cabeza.'],
  ['Elevaciones Laterales', 'Hombro', 'Mancuernas', 'Principiante', 'Eleva en plano escapular hasta altura de hombros sin impulso.'],
  ['Face Pull en Polea', 'Hombro', 'Polea', 'Principiante', 'Tira de la cuerda hacia la frente rotando externamente los hombros.'],
  ['Curl de Bíceps con Barra Z', 'Bíceps', 'Barra Z', 'Principiante', 'Codos pegados al costado sin balancear la espalda baja.'],
  ['Curl Martillo con Mancuernas', 'Bíceps', 'Mancuernas', 'Principiante', 'Agarre neutro controlado para trabajar braquial y antebrazo.'],
  ['Extensión de Tríceps en Polea', 'Tríceps', 'Polea', 'Principiante', 'Extiende completamente los codos manteniendo hombros inmóviles.'],
  ['Press Francés con Barra Z', 'Tríceps', 'Barra Z', 'Intermedio', 'Baja controlado detrás de la frente manteniendo codos cerrados.'],
  ['Plancha Abdominal Isométrica', 'Core', 'Peso corporal', 'Principiante', 'Alinea hombros, cadera y tobillos contrayendo abdomen y glúteos.'],
  ['Crunch en Polea Alta', 'Core', 'Polea', 'Intermedio', 'Flexiona la columna vertebral llevando costillas hacia la pelvis.'],
];

export function seedIfEmpty(db: DatabaseSync): void {
  initSchema(db);

  const existingPlatform = db.prepare('SELECT id FROM platform_settings WHERE id = 1').get();
  if (!existingPlatform) {
    const catalog = [
      {
        tier: 'BARRIO',
        name: 'Plan Barrio',
        monthlyCop: 79000,
        annualCop: 790000,
        lifetimeCop: 1890000,
        maxMembers: 200,
        maxStaff: 4,
        description: 'Ideal para gimnasios de barrio: Socios, Control de Acceso, POS, Inventario y Corte de Caja.',
      },
      {
        tier: 'PRO',
        name: 'Plan Pro Fitness',
        monthlyCop: 149000,
        annualCop: 1490000,
        lifetimeCop: 3490000,
        maxMembers: 1000,
        maxStaff: 15,
        description: 'Todo lo del Plan Barrio + Rutinas, Clases Grupales, Evaluación Física, WhatsApp Marketing y Portal QR.',
      },
      {
        tier: 'ENTERPRISE',
        name: 'Plan Enterprise / Cadena',
        monthlyCop: 289000,
        annualCop: 2890000,
        lifetimeCop: 6500000,
        maxMembers: 10000,
        maxStaff: 100,
        description: 'Capacidad ilimitada, marca blanca completa, soporte prioritario y analítica avanzada.',
      },
    ];
    db.prepare(
      `INSERT INTO platform_settings (id, platform_name, platform_tagline, owner_name, owner_email, support_whatsapp, default_trial_days, plans_catalog_json)
       VALUES (1, 'IronCore GymOS', 'Plataforma Multi-Gimnasio White-Label con Licenciamiento', 'Dueño Plataforma', 'owner@ironcore.app', '573001112233', 14, ?)`
    ).run(JSON.stringify(catalog));
  }

  // Ensure global exercise library is seeded
  const exCount = (db.prepare('SELECT COUNT(*) as c FROM exercises WHERE gym_id IS NULL').get() as { c: number }).c;
  if (exCount === 0) {
    const insEx = db.prepare(
      `INSERT INTO exercises (gym_id, name, muscle_group, equipment, difficulty, instructions) VALUES (NULL, ?, ?, ?, ?, ?)`
    );
    for (const [name, mg, eq, diff, inst] of GLOBAL_EXERCISES) {
      insEx.run(name, mg, eq, diff, inst);
    }
  }

  // Skip demo tenants if already populated
  const userCount = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
  if (userCount > 0) return;

  const today = todayISO();
  const proDefaults = computeTierDefaults('PRO');
  const barrioDefaults = computeTierDefaults('BARRIO');

  // 1. Create Super Admin
  db.prepare(
    `INSERT INTO users (gym_id, role_id, username, email, password_hash, full_name, phone, is_superadmin, is_active)
     VALUES (NULL, NULL, 'superadmin', 'owner@ironcore.app', ?, 'Carlos Dueño (Plataforma)', '3001112233', 1, 1)`
  ).run(hashPassword('Admin123*'));

  // 2. Create Demo Gym #1: Titan Fit Club (PRO, Neon Lime)
  const exp1 = addDaysISO(today, 330);
  const key1 = generateSignedLicenseKey({
    tier: 'PRO',
    cycle: 'ANUAL',
    maxMembers: proDefaults.maxMembers,
    maxStaff: proDefaults.maxStaff,
    expiresAt: exp1,
  });

  const gym1Res = db
    .prepare(
      `INSERT INTO gyms (
        slug, name, slogan, nit_tax_id, phone, whatsapp, email, address, city, country, instagram,
        primary_color, secondary_color, theme_mode, currency_code, currency_symbol, locale,
        day_pass_price, opening_hours_json, payment_methods_json, receipt_header, receipt_footer,
        whatsapp_templates_json, license_plan, license_status, license_key, license_expires_at,
        max_members, max_staff, enabled_modules_json, monthly_fee_cop
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      'titan-fit',
      'Titan Fit Club',
      'Fuerza, disciplina y resultados reales',
      '901.482.310-4',
      '312 456 7890',
      '573124567890',
      'hola@titanfitclub.co',
      'Cra 15 # 82-45, Chapinero',
      'Bogotá',
      'Colombia',
      '@titanfitclub.co',
      '#a3e635',
      '#10b981',
      'dark',
      'COP',
      '$',
      'es-CO',
      15000,
      JSON.stringify(DEFAULT_OPENING_HOURS),
      JSON.stringify(DEFAULT_PAYMENT_METHODS),
      'TITAN FIT CLUB — ¡Entrena al máximo nivel!',
      'Gracias por tu pago. Presenta tu QR en recepción para ingresar.',
      JSON.stringify(DEFAULT_WHATSAPP_TEMPLATES),
      'PRO',
      'ACTIVE',
      key1,
      exp1,
      proDefaults.maxMembers,
      proDefaults.maxStaff,
      JSON.stringify(proDefaults.modules),
      149000
    );
  const gym1Id = Number(gym1Res.lastInsertRowid);

  db.prepare(
    `INSERT INTO licenses (license_key, gym_id, plan_tier, billing_cycle, price_paid, max_members, max_staff, enabled_modules_json, expires_at, activated_at, status, notes)
     VALUES (?, ?, 'PRO', 'ANUAL', 1490000, ?, ?, ?, ?, datetime('now'), 'ACTIVE', 'Licencia anual Titan Fit Club')`
  ).run(key1, gym1Id, proDefaults.maxMembers, proDefaults.maxStaff, JSON.stringify(proDefaults.modules), exp1);

  const g1Roles = createDefaultRolesAndConcepts(db, gym1Id);

  // Add custom concept for Gym 1
  db.prepare(`INSERT INTO cash_concepts (gym_id, name, type, is_system) VALUES (?, 'Alquiler de Toalla / Locker', 'INCOME', 0)`).run(gym1Id);
  db.prepare(`INSERT INTO cash_concepts (gym_id, name, type, is_system) VALUES (?, 'Mantenimiento de Máquinas', 'EXPENSE', 0)`).run(gym1Id);

  // Staff for Gym 1
  const admin1Id = Number(
    db
      .prepare(
        `INSERT INTO users (gym_id, role_id, username, email, password_hash, full_name, phone, specialty)
         VALUES (?, ?, 'admin', 'admin@titanfitclub.co', ?, 'Andrés Morales', '3124567890', 'Dirección General')`
      )
      .run(gym1Id, g1Roles['Administrador'], hashPassword('Gym123*')).lastInsertRowid
  );
  const recep1Id = Number(
    db
      .prepare(
        `INSERT INTO users (gym_id, role_id, username, email, password_hash, full_name, phone, specialty)
         VALUES (?, ?, 'recepcion', 'recepcion@titanfitclub.co', ?, 'Valentina Ruiz', '3157789900', 'Atención al Cliente')`
      )
      .run(gym1Id, g1Roles['Recepción'], hashPassword('Gym123*')).lastInsertRowid
  );
  const coach1Id = Number(
    db
      .prepare(
        `INSERT INTO users (gym_id, role_id, username, email, password_hash, full_name, phone, specialty)
         VALUES (?, ?, 'coach', 'laura@titanfitclub.co', ?, 'Laura Gómez', '3189001122', 'Fuerza e Hipertrofia')`
      )
      .run(gym1Id, g1Roles['Entrenador'], hashPassword('Gym123*')).lastInsertRowid
  );
  db.prepare(
    `INSERT INTO users (gym_id, role_id, username, email, password_hash, full_name, phone, specialty)
     VALUES (?, ?, 'kiosco', 'kiosco@titanfitclub.co', ?, 'Terminal Recepción', '', 'Control de Acceso')`
  ).run(gym1Id, g1Roles['Solo Kiosco'], hashPassword('Gym123*'));

  // Plans for Gym 1
  const morningRestrictions = [1, 2, 3, 4, 5].map((day) => ({
    day,
    start: '06:00',
    end: '12:00',
  }));
  const insPlan = db.prepare(
    `INSERT INTO membership_plans (gym_id, name, description, duration_type, duration_value, price, enrollment_fee, sessions_limit, schedule_restrictions_json, color, is_featured)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const pMensual = Number(insPlan.run(gym1Id, 'Mensualidad Full', 'Acceso ilimitado todos los días + zona de pesas, cardio y clases.', 'MONTHS', 1, 95000, 0, null, '[]', '#a3e635', 1).lastInsertRowid);
  const pEstudiantil = Number(insPlan.run(gym1Id, 'Estudiantil Mañanas', 'Tarifa especial para estudiantes de Lunes a Viernes de 6:00 AM a 12:00 PM.', 'MONTHS', 1, 68000, 0, null, JSON.stringify(morningRestrictions), '#38bdf8', 0).lastInsertRowid);
  const pQuincenal = Number(insPlan.run(gym1Id, 'Plan Quincenal', 'Acceso completo por 15 días calendario.', 'WEEKS', 2, 55000, 0, null, '[]', '#a78bfa', 0).lastInsertRowid);
  const pTrimestral = Number(insPlan.run(gym1Id, 'Trimestral Pro', '3 meses de acceso total + 2 evaluaciones físicas incluidas.', 'MONTHS', 3, 250000, 0, null, '[]', '#10b981', 1).lastInsertRowid);
  const pAnual = Number(insPlan.run(gym1Id, 'Anual VIP', '12 meses ilimitados, congelamiento gratis y rutina personalizada.', 'MONTHS', 12, 890000, 0, null, '[]', '#f59e0b', 0).lastInsertRowid);
  const pTiquetera = Number(insPlan.run(gym1Id, 'Tiquetera 12 Sesiones', 'Válida por 60 días para entrenar a tu propio ritmo.', 'SESSIONS', 12, 120000, 0, 12, '[]', '#ec4899', 0).lastInsertRowid);

  // Build birthday dates around today so birthday alerts shine immediately!
  const todayMonthDay = today.slice(5); // MM-DD
  const in3DaysMD = addDaysISO(today, 3).slice(5);
  const in7DaysMD = addDaysISO(today, 7).slice(5);

  const demoMembers = [
    { code: '1001', doc: '1020741852', fn: 'Mateo', ln: 'Vargas', phone: '573001234561', email: 'mateo.v@gmail.com', bday: `1996-${todayMonthDay}`, gender: 'M', goal: 'Hipertrofia', planId: pMensual, planName: 'Mensualidad Full', start: addDaysISO(today, -12), end: addDaysISO(today, 18), price: 95000, paid: 95000, checkins: 9 },
    { code: '1002', doc: '1032456789', fn: 'Sofía', ln: 'Castillo', phone: '573109876542', email: 'sofia.c@gmail.com', bday: `1998-${in3DaysMD}`, gender: 'F', goal: 'Tonificación', planId: pTrimestral, planName: 'Trimestral Pro', start: addDaysISO(today, -35), end: addDaysISO(today, 55), price: 250000, paid: 250000, checkins: 14 },
    { code: '1003', doc: '1018992341', fn: 'Daniel', ln: 'Rojas', phone: '573145678903', email: 'drojas@gmail.com', bday: '1994-05-14', gender: 'M', goal: 'Fuerza máxima', planId: pMensual, planName: 'Mensualidad Full', start: addDaysISO(today, -27), end: addDaysISO(today, 3), price: 95000, paid: 95000, checkins: 11 }, // Expiring in 3 days!
    { code: '1004', doc: '1026554433', fn: 'Camila', ln: 'Herrera', phone: '573203334455', email: 'cami.h@gmail.com', bday: `2001-${in7DaysMD}`, gender: 'F', goal: 'Pérdida de grasa', planId: pEstudiantil, planName: 'Estudiantil Mañanas', start: addDaysISO(today, -10), end: addDaysISO(today, 20), price: 68000, paid: 40000, checkins: 6 }, // Debt 28,000 + Morning restriction!
    { code: '1005', doc: '79854123', fn: 'Julián', ln: 'Mendoza', phone: '573112223344', email: 'jmendoza@gmail.com', bday: '1989-08-22', gender: 'M', goal: 'Salud general', planId: pMensual, planName: 'Mensualidad Full', start: addDaysISO(today, -38), end: addDaysISO(today, -8), price: 95000, paid: 95000, checkins: 1 }, // Expired!
    { code: '1006', doc: '1015443322', fn: 'Valentina', ln: 'Ospina', phone: '573167778899', email: 'valen.o@gmail.com', bday: '1999-03-19', gender: 'F', goal: 'Glúteo y fuerza', planId: pAnual, planName: 'Anual VIP', start: addDaysISO(today, -90), end: addDaysISO(today, 275), price: 890000, paid: 890000, checkins: 16 },
    { code: '1007', doc: '1022334455', fn: 'Santiago', ln: 'Peña', phone: '573014445566', email: 'santi.p@gmail.com', bday: '1997-01-10', gender: 'M', goal: 'Hipertrofia', planId: pTrimestral, planName: 'Trimestral Pro', start: addDaysISO(today, -20), end: addDaysISO(today, 70), price: 250000, paid: 180000, checkins: 8 }, // Debt 70,000!
    { code: '1008', doc: '1019001122', fn: 'Mariana', ln: 'Duarte', phone: '573156667788', email: 'mduarte@gmail.com', bday: '1995-09-02', gender: 'F', goal: 'Resistencia', planId: pMensual, planName: 'Mensualidad Full', start: addDaysISO(today, -28), end: addDaysISO(today, 2), price: 95000, paid: 95000, checkins: 7 }, // Expiring in 2 days!
    { code: '1009', doc: '80112233', fn: 'Sebastián', ln: 'Giraldo', phone: '573198889900', email: 'sgiraldo@gmail.com', bday: '1991-04-28', gender: 'M', goal: 'Acondicionamiento', planId: pTiquetera, planName: 'Tiquetera 12 Sesiones', start: addDaysISO(today, -15), end: addDaysISO(today, 45), price: 120000, paid: 120000, checkins: 5, sessions: 12 },
    { code: '1010', doc: '1030556677', fn: 'Nicolás', ln: 'Pardo', phone: '573059990011', email: 'npardo@gmail.com', bday: '2000-07-11', gender: 'M', goal: 'Pérdida de grasa', planId: pQuincenal, planName: 'Plan Quincenal', start: addDaysISO(today, -19), end: addDaysISO(today, -5), price: 55000, paid: 55000, checkins: 0 }, // Expired!
    { code: '1011', doc: '1014223344', fn: 'Isabella', ln: 'Cárdenas', phone: '573131112244', email: 'isa.cardenas@gmail.com', bday: '1997-06-30', gender: 'F', goal: 'Fuerza funcional', planId: pMensual, planName: 'Mensualidad Full', start: addDaysISO(today, -18), end: addDaysISO(today, 12), price: 95000, paid: 95000, checkins: 1 }, // Active but low attendance = HIGH CHURN RISK!
    { code: '1012', doc: '1025667788', fn: 'Felipe', ln: 'Arango', phone: '573174445599', email: 'farango@gmail.com', bday: '1993-02-14', gender: 'M', goal: 'Hipertrofia', planId: pMensual, planName: 'Mensualidad Full', start: addDaysISO(today, -5), end: addDaysISO(today, 25), price: 95000, paid: 95000, checkins: 4 },
  ];

  const insMember = db.prepare(
    `INSERT INTO members (gym_id, member_code, qr_token, document_id, first_name, last_name, email, phone, birth_date, gender, goal, assigned_trainer_id, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE')`
  );
  const insSub = db.prepare(
    `INSERT INTO member_subscriptions (gym_id, member_id, plan_id, plan_name_snapshot, start_date, end_date, sessions_total, sessions_used, total_price, amount_paid, balance_due, status, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insAtt = db.prepare(
    `INSERT INTO attendance_logs (gym_id, member_id, subscription_id, visitor_name, check_in_method, access_granted, had_debt_warning, checked_in_at, created_by)
     VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)`
  );

  const memberIds: number[] = [];
  for (const m of demoMembers) {
    const qrToken = `TF-${m.code}-${randomToken(4).toUpperCase()}`;
    const mId = Number(
      insMember.run(gym1Id, m.code, qrToken, m.doc, m.fn, m.ln, m.email, m.phone, m.bday, m.gender, m.goal, coach1Id).lastInsertRowid
    );
    memberIds.push(mId);
    const due = Math.max(0, m.price - m.paid);
    const subStatus = m.end < today ? 'EXPIRED' : 'ACTIVE';
    const subId = Number(
      insSub.run(
        gym1Id,
        mId,
        m.planId,
        m.planName,
        m.start,
        m.end,
        m.sessions ?? null,
        m.sessions ? Math.min(m.checkins, m.sessions) : 0,
        m.price,
        m.paid,
        due,
        subStatus,
        admin1Id
      ).lastInsertRowid
    );

    // Historical attendance spread across recent days
    for (let i = 0; i < m.checkins; i++) {
      const daysAgo = i === 0 && subStatus === 'ACTIVE' && m.checkins >= 4 ? 0 : Math.min(28, i * 2 + 1);
      const dt = addDaysISO(today, -daysAgo);
      const hour = 6 + ((mId + i * 3) % 14);
      const ts = `${dt} ${String(hour).padStart(2, '0')}:${String((i * 17) % 60).padStart(2, '0')}:00`;
      insAtt.run(gym1Id, mId, subId, `${m.fn} ${m.ln}`, i % 2 === 0 ? 'QR' : 'CODE', due > 0 ? 1 : 0, ts, recep1Id);
    }
  }

  // Products for Gym 1
  const insProd = db.prepare(
    `INSERT INTO products (gym_id, barcode, sku, name, category, cost_price, sale_price, stock, min_stock)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const prodData = [
    ['7701001', 'SUP-01', 'Scoop Proteína Whey Gold', 'Suplementos', 4500, 9500, 38, 10],
    ['7701002', 'BEB-01', 'Agua Mineral 600ml', 'Bebidas', 1200, 3500, 54, 15],
    ['7701003', 'BEB-02', 'Bebida Hidratante Electrolitos', 'Bebidas', 3200, 6500, 24, 10],
    ['7701004', 'SUP-02', 'Pre-Entreno Shot Energizante', 'Suplementos', 4000, 8500, 18, 8],
    ['7701005', 'SNK-01', 'Barra de Proteína 20g', 'Snacks', 5500, 11000, 3, 8], // Low stock!
    ['7701006', 'ACC-01', 'Guantes de Entrenamiento Pro', 'Accesorios', 22000, 48000, 12, 4],
    ['7701007', 'ACC-02', 'Straps de Levantamiento', 'Accesorios', 18000, 38000, 9, 4],
    ['7701008', 'ACC-03', 'Toalla Deportiva Microfibra', 'Accesorios', 14000, 32000, 4, 5], // Low stock!
  ];
  for (const p of prodData) {
    insProd.run(gym1Id, ...p);
  }

  // Open Cash Shift for Today + Historical Sales & Cash Movements (last 5 months + today)
  const shift1Id = Number(
    db
      .prepare(
        `INSERT INTO cash_shifts (gym_id, opened_by, opened_at, opening_cash, expected_cash, status, notes)
         VALUES (?, ?, ?, 200000, 200000, 'OPEN', 'Turno mañana recepción')`
      )
      .run(gym1Id, recep1Id, `${today} 06:00:00`).lastInsertRowid
  );

  const insSale = db.prepare(
    `INSERT INTO sales (gym_id, receipt_number, member_id, customer_name, sale_type, subtotal, total, amount_paid, balance_due, payment_methods_json, status, cash_shift_id, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'PAID', ?, ?, ?)`
  );
  const insMov = db.prepare(
    `INSERT INTO cash_movements (gym_id, cash_shift_id, concept_name, type, payment_method, amount, reference_type, reference_id, notes, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  // Historical monthly revenue so 6-month charts look awesome
  const monthlySeries = [
    { daysAgo: 150, memRev: 2650000, posRev: 480000, exp: 920000 },
    { daysAgo: 120, memRev: 2980000, posRev: 540000, exp: 950000 },
    { daysAgo: 90, memRev: 3320000, posRev: 610000, exp: 1020000 },
    { daysAgo: 60, memRev: 3680000, posRev: 690000, exp: 1080000 },
    { daysAgo: 30, memRev: 4120000, posRev: 760000, exp: 1140000 },
  ];
  monthlySeries.forEach((m, idx) => {
    const dt = `${addDaysISO(today, -m.daysAgo)} 14:30:00`;
    const s1 = Number(insSale.run(gym1Id, `TF-HIST-M${idx + 1}`, memberIds[0], 'Cierre Mensualidades', 'MEMBERSHIP', m.memRev, m.memRev, m.memRev, JSON.stringify([{ method: 'Transferencia', amount: m.memRev }]), null, admin1Id, dt).lastInsertRowid);
    insMov.run(gym1Id, null, 'Pago de Membresía', 'INCOME', 'Transferencia', m.memRev, 'SALE', s1, 'Consolidado mensual', admin1Id, dt);
    const s2 = Number(insSale.run(gym1Id, `TF-HIST-P${idx + 1}`, null, 'Ventas Barra POS', 'POS', m.posRev, m.posRev, m.posRev, JSON.stringify([{ method: 'Efectivo', amount: m.posRev }]), null, recep1Id, dt).lastInsertRowid);
    insMov.run(gym1Id, null, 'Venta de Productos (POS)', 'INCOME', 'Efectivo', m.posRev, 'SALE', s2, 'Consolidado POS', recep1Id, dt);
    insMov.run(gym1Id, null, 'Arriendo y Servicios', 'EXPENSE', 'Transferencia', m.exp, 'MANUAL', null, 'Gastos fijos del mes', admin1Id, dt);
  });

  // Current month & today transactions
  const currentTx = [
    { daysAgo: 12, memberIdx: 0, name: 'Mateo Vargas', type: 'MEMBERSHIP', concept: 'Pago de Membresía', method: 'Nequi', amount: 95000, shift: null },
    { daysAgo: 10, memberIdx: 1, name: 'Sofía Castillo', type: 'MEMBERSHIP', concept: 'Pago de Membresía', method: 'Transferencia', amount: 250000, shift: null },
    { daysAgo: 5, memberIdx: 11, name: 'Felipe Arango', type: 'MEMBERSHIP', concept: 'Pago de Membresía', method: 'Efectivo', amount: 95000, shift: null },
    { daysAgo: 3, memberIdx: 6, name: 'Santiago Peña', type: 'MEMBERSHIP', concept: 'Pago de Membresía', method: 'Daviplata', amount: 180000, shift: null },
    { daysAgo: 2, memberIdx: 3, name: 'Camila Herrera', type: 'MEMBERSHIP', concept: 'Pago de Membresía', method: 'Efectivo', amount: 40000, shift: null },
    { daysAgo: 0, memberIdx: 8, name: 'Sebastián Giraldo', type: 'MEMBERSHIP', concept: 'Pago de Membresía', method: 'Efectivo', amount: 120000, shift: shift1Id },
    { daysAgo: 0, memberIdx: 0, name: 'Mateo Vargas', type: 'POS', concept: 'Venta de Productos (POS)', method: 'Efectivo', amount: 19500, shift: shift1Id },
    { daysAgo: 0, memberIdx: null, name: 'Visitante Pase Diario', type: 'DAY_PASS', concept: 'Visita Diaria / Pase Libre', method: 'Nequi', amount: 15000, shift: shift1Id },
    { daysAgo: 0, memberIdx: 1, name: 'Sofía Castillo', type: 'POS', concept: 'Venta de Productos (POS)', method: 'Nequi', amount: 48000, shift: shift1Id },
  ];
  currentTx.forEach((tx, idx) => {
    const dt = `${addDaysISO(today, -tx.daysAgo)} ${String(8 + idx).padStart(2, '0')}:15:00`;
    const mId = tx.memberIdx !== null ? memberIds[tx.memberIdx] : null;
    const sId = Number(
      insSale.run(
        gym1Id,
        `TF-2026-${String(100 + idx)}`,
        mId,
        tx.name,
        tx.type,
        tx.amount,
        tx.amount,
        tx.amount,
        JSON.stringify([{ method: tx.method, amount: tx.amount }]),
        tx.shift,
        recep1Id,
        dt
      ).lastInsertRowid
    );
    insMov.run(gym1Id, tx.shift, tx.concept, 'INCOME', tx.method, tx.amount, 'SALE', sId, tx.name, recep1Id, dt);
  });
  // Today's small cash expense
  insMov.run(gym1Id, shift1Id, 'Mantenimiento de Máquinas', 'EXPENSE', 'Efectivo', 35000, 'MANUAL', null, 'Lubricante poleas y paños', admin1Id, `${today} 09:40:00`);

  // Routines for Gym 1
  const r1Blocks = [
    {
      dayName: 'Día 1 — Empuje (Pecho, Hombro, Tríceps)',
      exercises: [
        { name: 'Press de Banca Plano', sets: 4, reps: '8-10', rest: '90s', notes: 'Control excéntrico' },
        { name: 'Press Inclinado con Mancuernas', sets: 3, reps: '10-12', rest: '75s', notes: 'Banco 30°' },
        { name: 'Elevaciones Laterales', sets: 4, reps: '12-15', rest: '60s', notes: 'Sin impulso' },
        { name: 'Extensión de Tríceps en Polea', sets: 3, reps: '12-15', rest: '60s', notes: 'Pausa abajo' },
      ],
    },
    {
      dayName: 'Día 2 — Tirón (Espalda y Bíceps)',
      exercises: [
        { name: 'Jalón al Pecho en Polea', sets: 4, reps: '10-12', rest: '90s', notes: 'Agarre prono' },
        { name: 'Remo Sentado en Polea Baja', sets: 4, reps: '10-12', rest: '75s', notes: 'Retracción escapular' },
        { name: 'Face Pull en Polea', sets: 3, reps: '15', rest: '60s', notes: 'Salud de hombro' },
        { name: 'Curl de Bíceps con Barra Z', sets: 3, reps: '10-12', rest: '60s', notes: 'Estricto' },
      ],
    },
    {
      dayName: 'Día 3 — Tren Inferior Completo',
      exercises: [
        { name: 'Sentadilla Libre con Barra', sets: 4, reps: '6-8', rest: '120s', notes: 'Profundidad paralela' },
        { name: 'Peso Muerto Rumano', sets: 4, reps: '8-10', rest: '90s', notes: 'Bisagra limpia' },
        { name: 'Hip Thrust con Barra', sets: 3, reps: '10-12', rest: '90s', notes: 'Sostén 1s arriba' },
        { name: 'Plancha Abdominal Isométrica', sets: 3, reps: '45s', rest: '45s', notes: 'Core activo' },
      ],
    },
  ];
  const r1Id = Number(
    db
      .prepare(
        `INSERT INTO routines (gym_id, name, goal, level, days_per_week, description, blocks_json, created_by)
         VALUES (?, 'Hipertrofia Push / Pull / Legs', 'Hipertrofia', 'Intermedio', 3, 'Programa balanceado de 3 a 6 días enfocado en ganancia de masa muscular.', ?, ?)`
      )
      .run(gym1Id, JSON.stringify(r1Blocks), coach1Id).lastInsertRowid
  );
  const r2Blocks = [
    {
      dayName: 'Full Body A — Glúteo & Core',
      exercises: [
        { name: 'Hip Thrust con Barra', sets: 4, reps: '10-12', rest: '90s', notes: 'Carga progresiva' },
        { name: 'Zancadas Búlgaras', sets: 3, reps: '10 c/u', rest: '75s', notes: 'Mancuernas' },
        { name: 'Jalón al Pecho en Polea', sets: 3, reps: '12', rest: '60s', notes: 'Controlado' },
        { name: 'Crunch en Polea Alta', sets: 3, reps: '15', rest: '45s', notes: 'Exhala al contraer' },
      ],
    },
  ];
  const r2Id = Number(
    db
      .prepare(
        `INSERT INTO routines (gym_id, name, goal, level, days_per_week, description, blocks_json, created_by)
         VALUES (?, 'Tonificación Femenina & Glúteo', 'Tonificación', 'Principiante', 4, 'Enfoque en fuerza de tren inferior, postura y gasto calórico.', ?, ?)`
      )
      .run(gym1Id, JSON.stringify(r2Blocks), coach1Id).lastInsertRowid
  );

  db.prepare(`INSERT INTO member_routines (gym_id, member_id, routine_id, assigned_by, notes) VALUES (?, ?, ?, ?, 'Subir peso 2.5kg cada 2 semanas')`).run(gym1Id, memberIds[0], r1Id, coach1Id);
  db.prepare(`INSERT INTO member_routines (gym_id, member_id, routine_id, assigned_by, notes) VALUES (?, ?, ?, ?, 'Énfasis en técnica de cadera')`).run(gym1Id, memberIds[1], r2Id, coach1Id);
  db.prepare(`INSERT INTO member_routines (gym_id, member_id, routine_id, assigned_by, notes) VALUES (?, ?, ?, ?, 'Mantener constancia 4x semana')`).run(gym1Id, memberIds[2], r1Id, coach1Id);

  // Group Classes for Gym 1
  const insClass = db.prepare(
    `INSERT INTO group_classes (gym_id, name, category, trainer_id, trainer_name, day_of_week, start_time, end_time, room, capacity, color)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const c1 = Number(insClass.run(gym1Id, 'Funcional HIIT', 'Funcional', coach1Id, 'Laura Gómez', 1, '07:00', '08:00', 'Zona Funcional', 18, '#a3e635').lastInsertRowid);
  const c2 = Number(insClass.run(gym1Id, 'Spinning Power', 'Cardio', coach1Id, 'Laura Gómez', 1, '18:30', '19:30', 'Salón Cycling', 20, '#38bdf8').lastInsertRowid);
  insClass.run(gym1Id, 'Glúteo & Core', 'Fuerza', coach1Id, 'Laura Gómez', 2, '19:00', '20:00', 'Salón Principal', 22, '#f472b6');
  insClass.run(gym1Id, 'CrossTraining WOD', 'Cross', coach1Id, 'Laura Gómez', 3, '07:00', '08:00', 'Box Funcional', 16, '#f97316');
  insClass.run(gym1Id, 'Zumba Fitness', 'Baile', coach1Id, 'Laura Gómez', 4, '18:00', '19:00', 'Salón Principal', 25, '#a78bfa');
  insClass.run(gym1Id, 'Yoga & Movilidad', 'Bienestar', coach1Id, 'Laura Gómez', 5, '08:00', '09:00', 'Salón Zen', 15, '#10b981');
  insClass.run(gym1Id, 'Super Sábado Bootcamp', 'Funcional', coach1Id, 'Laura Gómez', 6, '09:00', '10:30', 'Terraza Fit', 30, '#eab308');

  db.prepare(`INSERT INTO class_bookings (gym_id, class_id, member_id, class_date, status) VALUES (?, ?, ?, ?, 'BOOKED')`).run(gym1Id, c1, memberIds[0], today);
  db.prepare(`INSERT INTO class_bookings (gym_id, class_id, member_id, class_date, status) VALUES (?, ?, ?, ?, 'BOOKED')`).run(gym1Id, c1, memberIds[1], today);
  db.prepare(`INSERT INTO class_bookings (gym_id, class_id, member_id, class_date, status) VALUES (?, ?, ?, ?, 'BOOKED')`).run(gym1Id, c2, memberIds[5], today);

  // Physical Assessments history for Mateo & Sofía
  const insAss = db.prepare(
    `INSERT INTO physical_assessments (gym_id, member_id, assessed_by, assessed_at, weight_kg, height_cm, bmi, body_fat_pct, muscle_mass_kg, chest_cm, waist_cm, hip_cm, arm_cm, thigh_cm, bmr, whr, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  insAss.run(gym1Id, memberIds[0], coach1Id, addDaysISO(today, -60), 82.4, 178, 26.0, 21.5, 36.2, 101, 88, 99, 34.5, 57, 1825, 0.89, 'Evaluación inicial de ingreso');
  insAss.run(gym1Id, memberIds[0], coach1Id, addDaysISO(today, -30), 80.1, 178, 25.3, 19.2, 37.1, 102, 85, 98, 35.2, 58, 1802, 0.87, 'Excelente reducción de cintura');
  insAss.run(gym1Id, memberIds[0], coach1Id, addDaysISO(today, -2), 78.6, 178, 24.8, 17.4, 38.0, 103.5, 82, 97, 36.0, 59, 1787, 0.85, 'Recomposición corporal sobresaliente');
  insAss.run(gym1Id, memberIds[1], coach1Id, addDaysISO(today, -30), 61.5, 165, 22.6, 24.5, 25.1, 88, 70, 96, 27.5, 54, 1380, 0.73, 'Inicio plan tonificación');
  insAss.run(gym1Id, memberIds[1], coach1Id, addDaysISO(today, -1), 60.8, 165, 22.3, 22.8, 26.0, 88.5, 68, 97.5, 28.0, 55, 1373, 0.70, 'Aumento de masa magra y glúteo');

  // NPS Surveys
  const insNps = db.prepare(`INSERT INTO nps_surveys (gym_id, member_id, score, comment) VALUES (?, ?, ?, ?)`);
  insNps.run(gym1Id, memberIds[0], 10, 'Las máquinas siempre impecables y el check-in QR es súper rápido.');
  insNps.run(gym1Id, memberIds[1], 9, 'Me encantan las clases de funcional y el seguimiento de Laura.');
  insNps.run(gym1Id, memberIds[2], 9, 'Muy buen ambiente para entrenar.');
  insNps.run(gym1Id, memberIds[5], 10, 'El mejor gym de la zona.');
  insNps.run(gym1Id, memberIds[6], 7, 'A las 6pm se llena un poco la zona de mancuernas.');

  // 3. Create Demo Gym #2: PowerBarrio Gym (Plan BARRIO, Orange Accent — proves multi-tenant!)
  const exp2 = addDaysISO(today, 25);
  const key2 = generateSignedLicenseKey({
    tier: 'BARRIO',
    cycle: 'MENSUAL',
    maxMembers: barrioDefaults.maxMembers,
    maxStaff: barrioDefaults.maxStaff,
    expiresAt: exp2,
  });
  const gym2Res = db
    .prepare(
      `INSERT INTO gyms (
        slug, name, slogan, nit_tax_id, phone, whatsapp, email, address, city, country,
        primary_color, secondary_color, theme_mode, currency_code, currency_symbol, locale,
        day_pass_price, opening_hours_json, payment_methods_json, receipt_header, receipt_footer,
        whatsapp_templates_json, license_plan, license_status, license_key, license_expires_at,
        max_members, max_staff, enabled_modules_json, monthly_fee_cop
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      'power-barrio',
      'PowerBarrio Gym',
      'Tu gimnasio de confianza en el barrio',
      '1037654321-1',
      '304 998 7766',
      '573049987766',
      'contacto@powerbarrio.co',
      'Calle 45 # 72-18, Laureles',
      'Medellín',
      'Colombia',
      '#f97316',
      '#eab308',
      'dark',
      'COP',
      '$',
      'es-CO',
      10000,
      JSON.stringify(DEFAULT_OPENING_HOURS),
      JSON.stringify(['Efectivo', 'Nequi', 'Daviplata', 'Bancolombia']),
      'POWERBARRIO GYM — ¡Fuerza de Barrio!',
      '¡Gracias por apoyar tu gym local!',
      JSON.stringify(DEFAULT_WHATSAPP_TEMPLATES),
      'BARRIO',
      'ACTIVE',
      key2,
      exp2,
      barrioDefaults.maxMembers,
      barrioDefaults.maxStaff,
      JSON.stringify(barrioDefaults.modules),
      79000
    );
  const gym2Id = Number(gym2Res.lastInsertRowid);
  db.prepare(
    `INSERT INTO licenses (license_key, gym_id, plan_tier, billing_cycle, price_paid, max_members, max_staff, enabled_modules_json, expires_at, activated_at, status, notes)
     VALUES (?, ?, 'BARRIO', 'MENSUAL', 79000, ?, ?, ?, ?, datetime('now'), 'ACTIVE', 'Licencia mensual gimnasio de barrio')`
  ).run(key2, gym2Id, barrioDefaults.maxMembers, barrioDefaults.maxStaff, JSON.stringify(barrioDefaults.modules), exp2);

  const g2Roles = createDefaultRolesAndConcepts(db, gym2Id);
  const admin2Id = Number(
    db
      .prepare(
        `INSERT INTO users (gym_id, role_id, username, email, password_hash, full_name, phone)
         VALUES (?, ?, 'barrio', 'dueno@powerbarrio.co', ?, 'Jorge Restrepo', '3049987766')`
      )
      .run(gym2Id, g2Roles['Administrador'], hashPassword('Gym123*')).lastInsertRowid
  );
  const p2Mensual = Number(
    db
      .prepare(
        `INSERT INTO membership_plans (gym_id, name, description, duration_type, duration_value, price, color, is_featured)
         VALUES (?, 'Mensualidad Barrio', 'Acceso total al gimnasio todo el mes.', 'MONTHS', 1, 65000, '#f97316', 1)`
      )
      .run(gym2Id).lastInsertRowid
  );
  const g2Mem1 = Number(
    db
      .prepare(
        `INSERT INTO members (gym_id, member_code, qr_token, document_id, first_name, last_name, phone, goal, status)
         VALUES (?, '2001', ?, '1036112233', 'Esteban', 'Quintero', '573051112233', 'Fuerza', 'ACTIVE')`
      )
      .run(gym2Id, `PB-2001-${randomToken(4).toUpperCase()}`).lastInsertRowid
  );
  db.prepare(
    `INSERT INTO member_subscriptions (gym_id, member_id, plan_id, plan_name_snapshot, start_date, end_date, total_price, amount_paid, balance_due, status, created_by)
     VALUES (?, ?, ?, 'Mensualidad Barrio', ?, ?, 65000, 65000, 0, 'ACTIVE', ?)`
  ).run(gym2Id, g2Mem1, p2Mensual, addDaysISO(today, -6), addDaysISO(today, 24), admin2Id);

  // Also issue 1 spare PRO license ready to be redeemed by any gym!
  const spareExp = addDaysISO(today, 365);
  const spareKey = generateSignedLicenseKey({
    tier: 'PRO',
    cycle: 'ANUAL',
    maxMembers: proDefaults.maxMembers,
    maxStaff: proDefaults.maxStaff,
    expiresAt: spareExp,
  });
  db.prepare(
    `INSERT INTO licenses (license_key, gym_id, plan_tier, billing_cycle, price_paid, max_members, max_staff, enabled_modules_json, expires_at, status, notes)
     VALUES (?, NULL, 'PRO', 'ANUAL', 1490000, ?, ?, ?, ?, 'ISSUED', 'Clave disponible para venta / upgrade de gimnasio')`
  ).run(spareKey, proDefaults.maxMembers, proDefaults.maxStaff, JSON.stringify(proDefaults.modules), spareExp);
}

// Allow running directly via `npm run seed`
const isDirect = process.argv[1]?.endsWith('seed.ts') || process.argv[1]?.endsWith('seed.js');
if (isDirect) {
  const db = getDb();
  seedIfEmpty(db);
  console.log('✅ Base de datos IronCore GymOS inicializada con datos de demostración.');
  closeDb();
}
