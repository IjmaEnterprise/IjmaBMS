export type Role = 'admin' | 'manager' | 'accounts' | 'sales';

export type BoolPermKey =
  // Sidebar Menus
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
  // Sales Sub-Tabs
  | 'tab_sales_memo'
  | 'tab_sales_counter'
  | 'tab_sales_drafts'
  // Khata Sub-Tabs
  | 'tab_khata_customers'
  | 'tab_khata_suppliers'
  | 'tab_khata_technicians'
  // Capital & Balance Sub-Tabs
  | 'tab_capital_balance'
  | 'tab_capital_sources'
  | 'tab_capital_funds'
  // Reports Sub-Tabs
  | 'tab_reports_monthly'
  | 'tab_reports_growth'
  | 'tab_reports_analytics'
  | 'tab_reports_ledger'
  | 'tab_reports_opening'
  // Settings Sub-Tabs
  | 'tab_settings_shop'
  | 'tab_settings_pricing'
  | 'tab_settings_accounts'
  | 'tab_settings_catalog'
  | 'tab_settings_users'
  | 'tab_settings_shared'
  | 'tab_settings_controls'
  // Sensitive Financial Visibility
  | 'view_profit'
  | 'view_cost'
  | 'view_cash_balance'
  // Pricing, Margin & High-Risk Actions
  | 'edit_price_margin'
  | 'manage_discount'
  | 'edit_delete_records'
  | 'share_links';

export type UserPermissions = Record<BoolPermKey, boolean> & {
  /** null = all active accounts permitted; number[] = strictly restricted to listed account IDs */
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
    view_profit: false, // Owner can enable per manager
    view_cost: true,    // Managers can see Cost/WAC on Products & Sales Memo by default
    view_cash_balance: true,
    edit_price_margin: false, // Owner can enable per manager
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

export function resolvePermissions(role: Role, rawJson?: string | null): UserPermissions {
  if (role === 'admin') {
    return { ...ROLE_PRESETS.admin, allowed_account_ids: null };
  }
  const base = { ...(ROLE_PRESETS[role] || ROLE_PRESETS.sales) };
  if (!rawJson) return base;
  try {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return base;
    for (const key of ALL_BOOL_PERM_KEYS) {
      if (typeof parsed[key] === 'boolean') {
        base[key] = parsed[key] as boolean;
      }
    }
    if (parsed.allowed_account_ids === null) {
      base.allowed_account_ids = null;
    } else if (Array.isArray(parsed.allowed_account_ids)) {
      const clean = parsed.allowed_account_ids
        .map((v) => Number(v))
        .filter((n) => Number.isInteger(n) && n > 0);
      base.allowed_account_ids = Array.from(new Set(clean));
    }
  } catch {
    // Fallback to role defaults if malformed
  }
  return base;
}

export function sanitizePermissionsInput(role: Role, input: unknown): UserPermissions {
  if (role === 'admin') {
    return { ...ROLE_PRESETS.admin, allowed_account_ids: null };
  }
  const base = { ...(ROLE_PRESETS[role] || ROLE_PRESETS.sales) };
  if (!input || typeof input !== 'object') return base;
  const obj = input as Record<string, unknown>;
  for (const key of ALL_BOOL_PERM_KEYS) {
    if (typeof obj[key] === 'boolean') {
      base[key] = obj[key] as boolean;
    }
  }
  if (obj.allowed_account_ids === null || obj.allowed_account_ids === undefined) {
    base.allowed_account_ids = null;
  } else if (Array.isArray(obj.allowed_account_ids)) {
    const clean = obj.allowed_account_ids
      .map((v) => Number(v))
      .filter((n) => Number.isInteger(n) && n > 0);
    base.allowed_account_ids = Array.from(new Set(clean));
  }
  return base;
}

export function hasPerm(
  user: { role: Role; permissions?: UserPermissions } | undefined,
  perm: BoolPermKey
): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  const perms = user.permissions || ROLE_PRESETS[user.role] || ROLE_PRESETS.sales;
  return Boolean(perms[perm]);
}

export function isAccountAllowed(
  user: { role: Role; permissions?: UserPermissions } | undefined,
  accountId: number | null | undefined
): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  const aid = Number(accountId || 0);
  if (!aid) return true;
  const allowed = user.permissions?.allowed_account_ids;
  if (allowed === null || allowed === undefined) return true;
  return allowed.includes(aid);
}
