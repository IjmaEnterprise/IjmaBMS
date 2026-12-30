export interface PortalEnv {
  KHATA_SNAPSHOTS: KVNamespace;
  PORTAL_SYNC_SECRET: string;
}

export interface SnapshotShop {
  name: string;
  tagline: string;
  phone: string;
  address: string;
}

export interface SnapshotCustomer {
  name: string;
  shop: string;
  phone: string;
  address: string;
}

export interface SnapshotSummary {
  opening_due: number;
  total_purchased: number;
  total_paid: number;
  returns_total: number;
  current_due: number;
  advance_amount: number;
  memo_count: number;
  unpaid_memo_count: number;
  payment_count: number;
}

export interface SnapshotMemoItem {
  product_name: string;
  qty: number;
  unit: string;
  unit_price: number;
  discount_pct: number;
  line_total: number;
}

export interface SnapshotMemo {
  memo_no: string;
  date: string;
  subtotal: number;
  less_commission: number;
  delivery_cost: number;
  net_total: number;
  paid_at_memo: number;
  later_paid: number;
  total_paid: number;
  bill_due: number;
  payment_status: 'paid' | 'partial' | 'unpaid';
  items: SnapshotMemoItem[];
}

export interface SnapshotTransaction {
  date: string;
  kind: 'opening' | 'memo' | 'payment' | 'return';
  ref: string;
  detail: string;
  billed: number;
  paid: number;
  running_balance: number;
}

export interface CustomerPublicSnapshot {
  version: 1;
  synced_at: string;
  shop: SnapshotShop;
  customer: SnapshotCustomer;
  summary: SnapshotSummary;
  memos: SnapshotMemo[];
  transactions: SnapshotTransaction[];
}

// --- Universal Isolated Portal Document Snapshots ---
export type UniversalDocType =
  | 'supplier'
  | 'sale_memo'
  | 'purchase_memo'
  | 'capital_source'
  | 'fund_holder';

export interface PurchaseLineItemSnapshot {
  product_name: string;
  qty: number;
  unit: string;
  unit_price: number;
  discount_pct: number;
  net_value: number;
  line_final_cost: number;
}

export interface LinkedPaymentSnapshot {
  paid_at: string;
  amount: number;
  account_name: string;
  note: string;
}

export interface SupplierKhataSnapshot {
  version: 1;
  doc_type: 'supplier';
  synced_at: string;
  shop: SnapshotShop;
  supplier: SnapshotCustomer;
  summary: SnapshotSummary;
  memos: Array<{
    memo_no: string;
    date: string;
    subtotal: number;
    group_discount_total: number;
    extra_deduction_1_label: string;
    extra_deduction_1_amount: number;
    extra_deduction_2_label: string;
    extra_deduction_2_amount: number;
    transport_cost: number;
    final_payable: number;
    paid_at_memo: number;
    later_paid: number;
    total_paid: number;
    bill_due: number;
    payment_status: 'paid' | 'partial' | 'unpaid';
    notes: string;
    items: PurchaseLineItemSnapshot[];
  }>;
  transactions: SnapshotTransaction[];
}

export interface SaleMemoSnapshot {
  version: 1;
  doc_type: 'sale_memo';
  synced_at: string;
  shop: SnapshotShop;
  customer: SnapshotCustomer;
  memo: {
    memo_no: string;
    date: string;
    subtotal: number;
    less_commission: number;
    delivery_cost: number;
    net_total: number;
    paid_at_memo: number;
    later_paid: number;
    total_paid: number;
    bill_due: number;
    payment_status: 'paid' | 'partial' | 'unpaid';
    notes: string;
    items: SnapshotMemoItem[];
    linked_payments: LinkedPaymentSnapshot[];
  };
}

export interface PurchaseMemoSnapshot {
  version: 1;
  doc_type: 'purchase_memo';
  synced_at: string;
  shop: SnapshotShop;
  supplier: SnapshotCustomer;
  memo: {
    memo_no: string;
    date: string;
    subtotal: number;
    group_discount_total: number;
    extra_deduction_1_label: string;
    extra_deduction_1_amount: number;
    extra_deduction_2_label: string;
    extra_deduction_2_amount: number;
    transport_cost: number;
    final_payable: number;
    paid_at_memo: number;
    later_paid: number;
    total_paid: number;
    bill_due: number;
    payment_status: 'paid' | 'partial' | 'unpaid';
    notes: string;
    items: PurchaseLineItemSnapshot[];
    linked_payments: LinkedPaymentSnapshot[];
  };
}

export interface CapitalSourceSnapshot {
  version: 1;
  doc_type: 'capital_source';
  synced_at: string;
  shop: SnapshotShop;
  source: {
    name: string;
    target_amount: number | null;
  };
  summary: {
    total_injected: number;
    entry_count: number;
    first_date: string;
    last_date: string;
  };
  entries: Array<{
    date: string;
    account_name: string;
    note: string;
    amount: number;
    running_total: number;
  }>;
}

export interface FundHolderSnapshot {
  version: 1;
  doc_type: 'fund_holder';
  synced_at: string;
  shop: SnapshotShop;
  holder: {
    name: string;
    phone: string;
    holder_type: string;
    note: string;
  };
  summary: {
    total_in: number;
    total_out: number;
    remaining_liability: number;
    tx_count: number;
    status: 'active' | 'settled';
  };
  transactions: Array<{
    date: string;
    direction: 'in' | 'out';
    account_name: string;
    note: string;
    amount_in: number;
    amount_out: number;
    running_balance: number;
  }>;
}

export type UniversalPublicSnapshot =
  | SupplierKhataSnapshot
  | SaleMemoSnapshot
  | PurchaseMemoSnapshot
  | CapitalSourceSnapshot
  | FundHolderSnapshot;
