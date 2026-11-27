import type { DatabaseSync } from 'node:sqlite';

export const ALL_MODULES = [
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
] as const;

export type GymModule = (typeof ALL_MODULES)[number];

export const DEFAULT_WHATSAPP_TEMPLATES = {
  welcome:
    '¡Hola {nombre}! Bienvenido(a) a {gimnasio} 💪. Tu plan {plan} está activo hasta el {vencimiento}. Tu código de acceso es {codigo}.',
  expiring:
    'Hola {nombre} 👋, te recordamos desde {gimnasio} que tu plan {plan} vence el {vencimiento}. ¡Renueva a tiempo y no pierdas tu ritmo!',
  expired:
    'Hola {nombre}, en {gimnasio} te extrañamos 🏋️. Tu membresía {plan} venció el {vencimiento}. Escríbenos para reactivarla con un beneficio especial.',
  birthday:
    '🎉 ¡Feliz cumpleaños {nombre}! Todo el equipo de {gimnasio} te desea un año lleno de salud, fuerza y metas cumplidas 💪🎂.',
  debt:
    'Hola {nombre}, desde {gimnasio} te recordamos que tienes un saldo pendiente de {saldo} en tu plan {plan}. Puedes abonarlo en recepción o por transferencia.',
};

export const DEFAULT_PAYMENT_METHODS = [
  'Efectivo',
  'Nequi',
  'Daviplata',
  'Transferencia',
  'Tarjeta',
];

export const DEFAULT_OPENING_HOURS = [
  { day: 1, label: 'Lunes', open: '05:30', close: '21:30', closed: false },
  { day: 2, label: 'Martes', open: '05:30', close: '21:30', closed: false },
  { day: 3, label: 'Miércoles', open: '05:30', close: '21:30', closed: false },
  { day: 4, label: 'Jueves', open: '05:30', close: '21:30', closed: false },
  { day: 5, label: 'Viernes', open: '05:30', close: '21:00', closed: false },
  { day: 6, label: 'Sábado', open: '07:00', close: '16:00', closed: false },
  { day: 0, label: 'Domingo', open: '08:00', close: '13:00', closed: false },
];

export const SYSTEM_CASH_CONCEPTS: Array<{ name: string; type: 'INCOME' | 'EXPENSE' }> = [
  { name: 'Pago de Membresía', type: 'INCOME' },
  { name: 'Venta de Productos (POS)', type: 'INCOME' },
  { name: 'Visita Diaria / Pase Libre', type: 'INCOME' },
  { name: 'Abono a Saldo Pendiente', type: 'INCOME' },
  { name: 'Compra a Proveedores', type: 'EXPENSE' },
  { name: 'Anulación / Reembolso', type: 'EXPENSE' },
  { name: 'Nómina e Instructores', type: 'EXPENSE' },
  { name: 'Arriendo y Servicios', type: 'EXPENSE' },
];

export function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS platform_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      platform_name TEXT NOT NULL DEFAULT 'IronCore GymOS',
      platform_tagline TEXT NOT NULL DEFAULT 'Sistema Multi-Gimnasio White-Label',
      owner_name TEXT NOT NULL DEFAULT 'Administrador Plataforma',
      owner_email TEXT NOT NULL DEFAULT 'owner@ironcore.app',
      support_whatsapp TEXT NOT NULL DEFAULT '573001112233',
      default_trial_days INTEGER NOT NULL DEFAULT 14,
      plans_catalog_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS gyms (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      slogan TEXT NOT NULL DEFAULT 'Entrena sin límites',
      nit_tax_id TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      whatsapp TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT 'Bogotá',
      country TEXT NOT NULL DEFAULT 'Colombia',
      instagram TEXT NOT NULL DEFAULT '',
      logo_url TEXT NOT NULL DEFAULT '',
      cover_url TEXT NOT NULL DEFAULT '',
      primary_color TEXT NOT NULL DEFAULT '#a3e635',
      secondary_color TEXT NOT NULL DEFAULT '#10b981',
      theme_mode TEXT NOT NULL DEFAULT 'dark',
      currency_code TEXT NOT NULL DEFAULT 'COP',
      currency_symbol TEXT NOT NULL DEFAULT '$',
      locale TEXT NOT NULL DEFAULT 'es-CO',
      tax_rate REAL NOT NULL DEFAULT 0,
      day_pass_price REAL NOT NULL DEFAULT 15000,
      opening_hours_json TEXT NOT NULL DEFAULT '[]',
      payment_methods_json TEXT NOT NULL DEFAULT '[]',
      receipt_header TEXT NOT NULL DEFAULT '¡Gracias por entrenar con nosotros!',
      receipt_footer TEXT NOT NULL DEFAULT 'Conserva este ticket. No se hacen devoluciones después de 24h.',
      contract_terms TEXT NOT NULL DEFAULT 'El socio se compromete a respetar las normas de higiene, uso de toalla y cuidado de máquinas.',
      whatsapp_templates_json TEXT NOT NULL DEFAULT '{}',
      license_plan TEXT NOT NULL DEFAULT 'PRO',
      license_status TEXT NOT NULL DEFAULT 'ACTIVE',
      license_key TEXT NOT NULL DEFAULT '',
      license_expires_at TEXT,
      max_members INTEGER NOT NULL DEFAULT 500,
      max_staff INTEGER NOT NULL DEFAULT 15,
      enabled_modules_json TEXT NOT NULL DEFAULT '[]',
      monthly_fee_cop REAL NOT NULL DEFAULT 149000,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS licenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      license_key TEXT NOT NULL UNIQUE,
      gym_id INTEGER REFERENCES gyms(id) ON DELETE SET NULL,
      plan_tier TEXT NOT NULL DEFAULT 'PRO',
      billing_cycle TEXT NOT NULL DEFAULT 'MENSUAL',
      price_paid REAL NOT NULL DEFAULT 0,
      max_members INTEGER NOT NULL DEFAULT 500,
      max_staff INTEGER NOT NULL DEFAULT 15,
      enabled_modules_json TEXT NOT NULL DEFAULT '[]',
      issued_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT,
      activated_at TEXT,
      status TEXT NOT NULL DEFAULT 'ISSUED',
      notes TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS roles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      gym_id INTEGER NOT NULL REFERENCES gyms(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      is_system INTEGER NOT NULL DEFAULT 0,
      permissions_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(gym_id, name)
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      gym_id INTEGER REFERENCES gyms(id) ON DELETE CASCADE,
      role_id INTEGER REFERENCES roles(id) ON DELETE SET NULL,
      username TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      avatar_url TEXT NOT NULL DEFAULT '',
      specialty TEXT NOT NULL DEFAULT '',
      is_superadmin INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      last_login_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS membership_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      gym_id INTEGER NOT NULL REFERENCES gyms(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      duration_type TEXT NOT NULL DEFAULT 'MONTHS',
      duration_value INTEGER NOT NULL DEFAULT 1,
      price REAL NOT NULL DEFAULT 0,
      enrollment_fee REAL NOT NULL DEFAULT 0,
      sessions_limit INTEGER,
      schedule_restrictions_json TEXT NOT NULL DEFAULT '[]',
      color TEXT NOT NULL DEFAULT '#a3e635',
      is_featured INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS members (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      gym_id INTEGER NOT NULL REFERENCES gyms(id) ON DELETE CASCADE,
      member_code TEXT NOT NULL,
      qr_token TEXT NOT NULL UNIQUE,
      document_id TEXT NOT NULL DEFAULT '',
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      birth_date TEXT,
      gender TEXT NOT NULL DEFAULT 'NO_ESPECIFICA',
      address TEXT NOT NULL DEFAULT '',
      photo_url TEXT NOT NULL DEFAULT '',
      emergency_contact_name TEXT NOT NULL DEFAULT '',
      emergency_contact_phone TEXT NOT NULL DEFAULT '',
      medical_notes TEXT NOT NULL DEFAULT '',
      goal TEXT NOT NULL DEFAULT 'Acondicionamiento general',
      assigned_trainer_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(gym_id, member_code)
    );

    CREATE TABLE IF NOT EXISTS member_subscriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      gym_id INTEGER NOT NULL REFERENCES gyms(id) ON DELETE CASCADE,
      member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
      plan_id INTEGER REFERENCES membership_plans(id) ON DELETE SET NULL,
      plan_name_snapshot TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      sessions_total INTEGER,
      sessions_used INTEGER NOT NULL DEFAULT 0,
      total_price REAL NOT NULL DEFAULT 0,
      discount_amount REAL NOT NULL DEFAULT 0,
      amount_paid REAL NOT NULL DEFAULT 0,
      balance_due REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      freeze_until TEXT,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS attendance_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      gym_id INTEGER NOT NULL REFERENCES gyms(id) ON DELETE CASCADE,
      member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
      subscription_id INTEGER REFERENCES member_subscriptions(id) ON DELETE SET NULL,
      visitor_name TEXT NOT NULL DEFAULT '',
      check_in_method TEXT NOT NULL DEFAULT 'CODE',
      access_granted INTEGER NOT NULL DEFAULT 1,
      denial_reason TEXT NOT NULL DEFAULT '',
      had_debt_warning INTEGER NOT NULL DEFAULT 0,
      checked_in_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      gym_id INTEGER NOT NULL REFERENCES gyms(id) ON DELETE CASCADE,
      barcode TEXT NOT NULL DEFAULT '',
      sku TEXT NOT NULL DEFAULT '',
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Suplementos',
      cost_price REAL NOT NULL DEFAULT 0,
      sale_price REAL NOT NULL DEFAULT 0,
      stock INTEGER NOT NULL DEFAULT 0,
      min_stock INTEGER NOT NULL DEFAULT 5,
      image_url TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS product_purchases (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      gym_id INTEGER NOT NULL REFERENCES gyms(id) ON DELETE CASCADE,
      supplier_name TEXT NOT NULL DEFAULT 'Proveedor general',
      payment_method TEXT NOT NULL DEFAULT 'Efectivo',
      total_cost REAL NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      items_json TEXT NOT NULL DEFAULT '[]',
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS cash_concepts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      gym_id INTEGER NOT NULL REFERENCES gyms(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      is_system INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(gym_id, name)
    );

    CREATE TABLE IF NOT EXISTS cash_shifts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      gym_id INTEGER NOT NULL REFERENCES gyms(id) ON DELETE CASCADE,
      opened_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      closed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      opened_at TEXT NOT NULL DEFAULT (datetime('now')),
      closed_at TEXT,
      opening_cash REAL NOT NULL DEFAULT 0,
      expected_cash REAL NOT NULL DEFAULT 0,
      counted_cash REAL,
      difference REAL,
      totals_by_method_json TEXT NOT NULL DEFAULT '{}',
      total_income REAL NOT NULL DEFAULT 0,
      total_expense REAL NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'OPEN'
    );

    CREATE TABLE IF NOT EXISTS sales (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      gym_id INTEGER NOT NULL REFERENCES gyms(id) ON DELETE CASCADE,
      receipt_number TEXT NOT NULL,
      member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
      customer_name TEXT NOT NULL DEFAULT 'Cliente Ocasional',
      sale_type TEXT NOT NULL DEFAULT 'POS',
      subtotal REAL NOT NULL DEFAULT 0,
      discount_type TEXT NOT NULL DEFAULT 'AMOUNT',
      discount_value REAL NOT NULL DEFAULT 0,
      discount_amount REAL NOT NULL DEFAULT 0,
      tax_amount REAL NOT NULL DEFAULT 0,
      total REAL NOT NULL DEFAULT 0,
      amount_paid REAL NOT NULL DEFAULT 0,
      balance_due REAL NOT NULL DEFAULT 0,
      payment_methods_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'PAID',
      notes TEXT NOT NULL DEFAULT '',
      cash_shift_id INTEGER REFERENCES cash_shifts(id) ON DELETE SET NULL,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sale_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sale_id INTEGER NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
      item_type TEXT NOT NULL,
      item_ref_id INTEGER,
      description TEXT NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 1,
      unit_price REAL NOT NULL DEFAULT 0,
      total_price REAL NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS cash_movements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      gym_id INTEGER NOT NULL REFERENCES gyms(id) ON DELETE CASCADE,
      cash_shift_id INTEGER REFERENCES cash_shifts(id) ON DELETE SET NULL,
      concept_id INTEGER REFERENCES cash_concepts(id) ON DELETE SET NULL,
      concept_name TEXT NOT NULL,
      type TEXT NOT NULL,
      payment_method TEXT NOT NULL DEFAULT 'Efectivo',
      amount REAL NOT NULL DEFAULT 0,
      reference_type TEXT NOT NULL DEFAULT '',
      reference_id INTEGER,
      notes TEXT NOT NULL DEFAULT '',
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS exercises (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      gym_id INTEGER REFERENCES gyms(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      muscle_group TEXT NOT NULL,
      equipment TEXT NOT NULL DEFAULT 'Peso libre',
      difficulty TEXT NOT NULL DEFAULT 'Intermedio',
      instructions TEXT NOT NULL DEFAULT '',
      video_url TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS routines (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      gym_id INTEGER NOT NULL REFERENCES gyms(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      goal TEXT NOT NULL DEFAULT 'Hipertrofia',
      level TEXT NOT NULL DEFAULT 'Intermedio',
      days_per_week INTEGER NOT NULL DEFAULT 4,
      description TEXT NOT NULL DEFAULT '',
      blocks_json TEXT NOT NULL DEFAULT '[]',
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS member_routines (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      gym_id INTEGER NOT NULL REFERENCES gyms(id) ON DELETE CASCADE,
      member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
      routine_id INTEGER NOT NULL REFERENCES routines(id) ON DELETE CASCADE,
      assigned_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      start_date TEXT NOT NULL DEFAULT (date('now')),
      notes TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS group_classes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      gym_id INTEGER NOT NULL REFERENCES gyms(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Funcional',
      trainer_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      trainer_name TEXT NOT NULL DEFAULT '',
      day_of_week INTEGER NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      room TEXT NOT NULL DEFAULT 'Salón Principal',
      capacity INTEGER NOT NULL DEFAULT 20,
      color TEXT NOT NULL DEFAULT '#10b981',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS class_bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      gym_id INTEGER NOT NULL REFERENCES gyms(id) ON DELETE CASCADE,
      class_id INTEGER NOT NULL REFERENCES group_classes(id) ON DELETE CASCADE,
      member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
      class_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'BOOKED',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(class_id, member_id, class_date)
    );

    CREATE TABLE IF NOT EXISTS physical_assessments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      gym_id INTEGER NOT NULL REFERENCES gyms(id) ON DELETE CASCADE,
      member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
      assessed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      assessed_at TEXT NOT NULL DEFAULT (date('now')),
      weight_kg REAL NOT NULL,
      height_cm REAL NOT NULL,
      bmi REAL NOT NULL,
      body_fat_pct REAL,
      muscle_mass_kg REAL,
      chest_cm REAL,
      waist_cm REAL,
      hip_cm REAL,
      arm_cm REAL,
      thigh_cm REAL,
      bmr REAL,
      whr REAL,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS marketing_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      gym_id INTEGER NOT NULL REFERENCES gyms(id) ON DELETE CASCADE,
      channel TEXT NOT NULL DEFAULT 'WHATSAPP',
      campaign_type TEXT NOT NULL,
      recipient_count INTEGER NOT NULL DEFAULT 1,
      message_template TEXT NOT NULL,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS nps_surveys (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      gym_id INTEGER NOT NULL REFERENCES gyms(id) ON DELETE CASCADE,
      member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
      score INTEGER NOT NULL CHECK (score >= 0 AND score <= 10),
      comment TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      gym_id INTEGER REFERENCES gyms(id) ON DELETE CASCADE,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      user_name TEXT NOT NULL DEFAULT '',
      action TEXT NOT NULL,
      entity TEXT NOT NULL,
      entity_id TEXT NOT NULL DEFAULT '',
      details_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_members_gym ON members(gym_id);
    CREATE INDEX IF NOT EXISTS idx_subs_gym_member ON member_subscriptions(gym_id, member_id);
    CREATE INDEX IF NOT EXISTS idx_attendance_gym_date ON attendance_logs(gym_id, checked_in_at);
    CREATE INDEX IF NOT EXISTS idx_sales_gym_date ON sales(gym_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_cash_mov_gym_date ON cash_movements(gym_id, created_at);
  `);
}
