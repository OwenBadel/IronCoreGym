export interface RolePermissions {
  modules: string[];
  can_delete: boolean;
  can_void_payments: boolean;
  can_apply_discounts: boolean;
  can_view_financials: boolean;
  can_manage_settings: boolean;
  can_manage_cash_close: boolean;
}

export interface AuthUser {
  id: number;
  username: string;
  fullName: string;
  email: string;
  isSuperadmin: boolean;
  gymId: number | null;
  roleName: string;
  permissions: RolePermissions;
}

export interface GymSummaryItem {
  id: number;
  slug: string;
  name: string;
  city: string;
  primaryColor: string;
  licensePlan: string;
  licenseStatus: string;
  logoUrl: string;
}

export interface OpeningHour {
  day: number;
  label: string;
  open: string;
  close: string;
  closed: boolean;
}

export interface GymConfig {
  id: number;
  slug: string;
  name: string;
  slogan: string;
  nitTaxId: string;
  phone: string;
  whatsapp: string;
  email: string;
  address: string;
  city: string;
  country: string;
  instagram: string;
  logoUrl: string;
  coverUrl: string;
  primaryColor: string;
  secondaryColor: string;
  themeMode: 'dark' | 'light';
  currencyCode: string;
  currencySymbol: string;
  locale: string;
  taxRate: number;
  dayPassPrice: number;
  openingHours: OpeningHour[];
  paymentMethods: string[];
  receiptHeader: string;
  receiptFooter: string;
  contractTerms: string;
  whatsappTemplates: Record<string, string>;
  licensePlan: 'BARRIO' | 'PRO' | 'ENTERPRISE';
  licenseStatus: 'ACTIVE' | 'TRIAL' | 'EXPIRED' | 'SUSPENDED';
  licenseKey: string;
  licenseExpiresAt: string | null;
  maxMembers: number;
  maxStaff: number;
  enabledModules: string[];
  monthlyFeeCop: number;
  isActive: boolean;
  membersCount?: number;
  staffCount?: number;
  gymMonthRevenue?: number;
}

export interface ReceiptData {
  id: number;
  receipt_number: string;
  customer_name: string;
  sale_type: string;
  subtotal: number;
  discount_amount?: number;
  tax_amount?: number;
  total: number;
  amount_paid: number;
  balance_due: number;
  paymentMethods: Array<{ method: string; amount: number }>;
  items: Array<{
    description: string;
    quantity: number;
    unit_price: number;
    total_price: number;
  }>;
  notes?: string;
  created_at: string;
}

export interface ScheduleWindow {
  day: number;
  start: string;
  end: string;
}
