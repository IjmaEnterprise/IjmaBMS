export type Role = 'admin' | 'manager' | 'accounts' | 'sales';

export type BoolPermKey =
  | 'page_dashboard'
  | 'page_sales'
  | 'page_purchases'
  | 'page_returns'
  | 'page_mobile'
  | 'page_products'
  | 'page_customers'
  | 'page_expenses'
  | 'page_cash'
  | 'page_capital'
  | 'page_reports'
  | 'page_settings'
  | 'tab_sales_memo'
  | 'tab_sales_counter'
  | 'tab_sales_drafts'
  | 'tab_khata_customers'
  | 'tab_khata_suppliers'
  | 'tab_khata_technicians'
  | 'tab_capital_balance'
  | 'tab_capital_sources'
  | 'tab_capital_funds'
  | 'tab_reports_monthly'
  | 'tab_reports_growth'
  | 'tab_reports_analytics'
  | 'tab_reports_ledger'
  | 'tab_reports_opening'
  | 'tab_settings_shop'
  | 'tab_settings_pricing'
  | 'tab_settings_accounts'
  | 'tab_settings_catalog'
  | 'tab_settings_users'
  | 'tab_settings_shared'
  | 'tab_settings_controls'
  | 'view_profit'
  | 'view_cost'
  | 'view_cash_balance'
  | 'edit_price_margin'
  | 'manage_discount'
  | 'edit_delete_records'
  | 'share_links';

export type UserPermissions = Record<BoolPermKey, boolean> & {
  allowed_account_ids: number[] | null;
};

export const ALL_BOOL_PERM_KEYS: BoolPermKey[] = [
  'page_dashboard',
  'page_sales',
  'page_purchases',
  'page_returns',
  'page_mobile',
  'page_products',
  'page_customers',
  'page_expenses',
  'page_cash',
  'page_capital',
  'page_reports',
  'page_settings',
  'tab_sales_memo',
  'tab_sales_counter',
  'tab_sales_drafts',
  'tab_khata_customers',
  'tab_khata_suppliers',
  'tab_khata_technicians',
  'tab_capital_balance',
  'tab_capital_sources',
  'tab_capital_funds',
  'tab_reports_monthly',
  'tab_reports_growth',
  'tab_reports_analytics',
  'tab_reports_ledger',
  'tab_reports_opening',
  'tab_settings_shop',
  'tab_settings_pricing',
  'tab_settings_accounts',
  'tab_settings_catalog',
  'tab_settings_users',
  'tab_settings_shared',
  'tab_settings_controls',
  'view_profit',
  'view_cost',
  'view_cash_balance',
  'edit_price_margin',
  'manage_discount',
  'edit_delete_records',
  'share_links',
];

function makeBase(val: boolean): UserPermissions {
  const out = { allowed_account_ids: null } as Record<string, unknown>;
  for (const k of ALL_BOOL_PERM_KEYS) out[k] = val;
  return out as UserPermissions;
}

export const ROLE_PRESETS: Record<Role, UserPermissions> = {
  admin: makeBase(true),
  manager: {
    ...makeBase(false),
    page_dashboard: true,
    page_sales: true,
    page_purchases: true,
    page_returns: true,
    page_mobile: true,
    page_products: true,
    page_customers: true,
    page_expenses: true,
    page_cash: true,
    page_capital: false,
    page_reports: true,
    page_settings: false,
    tab_sales_memo: true,
    tab_sales_counter: true,
    tab_sales_drafts: true,
    tab_khata_customers: true,
    tab_khata_suppliers: true,
    tab_khata_technicians: true,
    tab_capital_balance: false,
    tab_capital_sources: false,
    tab_capital_funds: false,
    tab_reports_monthly: true,
    tab_reports_growth: true,
    tab_reports_analytics: true,
    tab_reports_ledger: true,
    tab_reports_opening: false,
    view_profit: false,
    view_cost: true,
    view_cash_balance: true,
    edit_price_margin: false,
    manage_discount: true,
    edit_delete_records: true,
    share_links: true,
    allowed_account_ids: null,
  },
  accounts: {
    ...makeBase(false),
    page_dashboard: true,
    page_sales: true,
    page_purchases: true,
    page_returns: true,
    page_mobile: true,
    page_products: true,
    page_customers: true,
    page_expenses: true,
    page_cash: true,
    page_capital: true,
    page_reports: true,
    page_settings: false,
    tab_sales_memo: true,
    tab_sales_counter: true,
    tab_sales_drafts: true,
    tab_khata_customers: true,
    tab_khata_suppliers: true,
    tab_khata_technicians: true,
    tab_capital_balance: true,
    tab_capital_sources: true,
    tab_capital_funds: true,
    tab_reports_monthly: true,
    tab_reports_growth: true,
    tab_reports_analytics: true,
    tab_reports_ledger: true,
    tab_reports_opening: true,
    view_profit: true,
    view_cost: true,
    view_cash_balance: true,
    edit_price_margin: false,
    manage_discount: true,
    edit_delete_records: true,
    share_links: true,
    allowed_account_ids: null,
  },
  sales: {
    ...makeBase(false),
    page_dashboard: true,
    page_sales: true,
    page_purchases: false,
    page_returns: true,
    page_mobile: true,
    page_products: true,
    page_customers: true,
    page_expenses: false,
    page_cash: false,
    page_capital: false,
    page_reports: false,
    page_settings: false,
    tab_sales_memo: true,
    tab_sales_counter: true,
    tab_sales_drafts: true,
    tab_khata_customers: true,
    tab_khata_suppliers: false,
    tab_khata_technicians: true,
    view_profit: false,
    view_cost: false,
    view_cash_balance: false,
    edit_price_margin: false,
    manage_discount: false,
    edit_delete_records: false,
    share_links: true,
    allowed_account_ids: null,
  },
};

export const ROLE_LABELS: Record<Role, string> = {
  admin: 'Admin (Owner)',
  manager: 'Manager',
  accounts: 'Accounts',
  sales: 'Salesman',
};

export function hasPerm(
  user: { role: Role; permissions?: UserPermissions } | null | undefined,
  perm: BoolPermKey
): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  const p = user.permissions || ROLE_PRESETS[user.role] || ROLE_PRESETS.sales;
  return Boolean(p[perm]);
}

export function firstAllowedRoute(user: { role: Role; permissions?: UserPermissions } | null | undefined): string {
  const candidates: Array<{ perm: BoolPermKey; path: string }> = [
    { perm: 'page_dashboard', path: '/' },
    { perm: 'page_sales', path: '/sales' },
    { perm: 'page_purchases', path: '/purchases' },
    { perm: 'page_products', path: '/products' },
    { perm: 'page_customers', path: '/customers' },
    { perm: 'page_mobile', path: '/mobile-services' },
    { perm: 'page_returns', path: '/returns' },
    { perm: 'page_expenses', path: '/expenses' },
    { perm: 'page_cash', path: '/cash' },
    { perm: 'page_capital', path: '/balance-sheet' },
    { perm: 'page_reports', path: '/reports' },
    { perm: 'page_settings', path: '/settings' },
  ];
  for (const c of candidates) {
    if (hasPerm(user, c.perm)) return c.path;
  }
  return '/';
}

export function summarizePermissions(role: Role, perms?: UserPermissions): string {
  if (role === 'admin') return 'Full Owner Access';
  const p = perms || ROLE_PRESETS[role] || ROLE_PRESETS.sales;
  const pageKeys: BoolPermKey[] = [
    'page_dashboard', 'page_sales', 'page_purchases', 'page_returns',
    'page_mobile', 'page_products', 'page_customers', 'page_expenses',
    'page_cash', 'page_capital', 'page_reports', 'page_settings',
  ];
  const menuCount = pageKeys.filter((k) => p[k]).length;
  const parts: string[] = [`${menuCount} menus`];
  if (p.allowed_account_ids && p.allowed_account_ids.length > 0) {
    parts.push(`${p.allowed_account_ids.length} acct${p.allowed_account_ids.length === 1 ? '' : 's'}`);
  }
  parts.push(p.view_cost ? 'Cost ON' : 'No Cost');
  parts.push(p.view_profit ? 'Profit ON' : 'No Profit');
  parts.push(p.edit_price_margin ? 'Price Edit' : 'Price Locked');
  return parts.join(' · ');
}
