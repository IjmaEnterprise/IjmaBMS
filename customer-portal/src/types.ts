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
