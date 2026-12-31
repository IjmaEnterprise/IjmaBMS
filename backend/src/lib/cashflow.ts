const round2 = (n: number) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

export interface AccountInfo {
  id: number;
  name: string;
  type: string;
  is_active: number;
  opening_date?: string | null;
}

export interface CashBreakdown {
  capital_in: number;
  sales_cash_in: number;
  customer_due_in: number;
  purchase_return_in: number;
  supplier_commission_in: number;
  mobile_cash_in: number;
  card_cash_in: number;
  fund_deposit_in: number;
  purchases_paid_out: number;
  supplier_due_out: number;
  operating_expenses_out: number;
  fixed_assets_out: number;
  security_deposit_out: number;
  owner_drawings_out: number;
  sale_return_out: number;
  mobile_cash_out: number;
  card_cash_out: number;
  fund_return_out: number;
  reconciliation_adj: number;
  total_in: number;
  total_out: number;
  net_cash: number;
}

export interface ForwardLedgerResult {
  balances: Record<number, number>;
  accounts: Array<AccountInfo & { balance: number }>;
  cash_and_bank_total: number;
  mfs_total: number;
  all_liquid_total: number;
  cash_breakdown: CashBreakdown;
}

export interface LedgerEvents {
  accounts: AccountInfo[];
  capital: Array<{ account_id: number; amount: number }>;
  sales: Array<{ account_id: number; amount: number }>;
  purchases: Array<{ account_id: number; amount: number }>;
  expenses: Array<{ account_id: number; accounting_type: string; amount: number }>;
  party_payments: Array<{ account_id: number; party_type: string; amount: number }>;
  returns: Array<{ account_id: number; return_type: string; amount: number }>;
  mobile: Array<{
    tx_type: string;
    sub_type: string;
    account_id: number;
    source_account_id: number;
    amount: number;
    commission: number;
    fee_amount?: number;
    cash_amount: number;
  }>;
  cards: Array<{ account_id: number; tx_type: string; paid_amount: number }>;
  transfers: Array<{ account_id: number; direction: string; amount: number }>;
  reconciliations: Array<{ account_id: number; difference: number }>;
  fund_transactions?: Array<{ account_id: number; direction: string; amount: number }>;
  supplier_commissions?: Array<{ account_id: number; amount: number }>;
}

const isCashOrBank = (type: string) => type === 'cash' || type === 'bank';

/**
 * Pure deterministic Forward Cash Ledger calculation starting from ৳ 0.00 on Day 0.
 * Every Taka enters through Capital/Fund Sources and real dated cash transactions,
 * guaranteeing Assets = Liabilities + Equity and exact historical opening/closing balances.
 */
export function calculateForwardLedger(events: LedgerEvents): ForwardLedgerResult {
  const accMap = new Map<number, AccountInfo>();
  const balMap = new Map<number, number>();
  for (const a of events.accounts) {
    accMap.set(a.id, a);
    balMap.set(a.id, 0);
  }
  const addBal = (accId: number | null | undefined, delta: number) => {
    const id = accId && accMap.has(accId) ? accId : 1;
    balMap.set(id, (balMap.get(id) ?? 0) + Number(delta || 0));
  };
  const isCashBankAcc = (accId: number | null | undefined) => {
    const id = accId && accMap.has(accId) ? accId : 1;
    const acc = accMap.get(id);
    return acc ? isCashOrBank(acc.type) : true;
  };

  const b: CashBreakdown = {
    capital_in: 0,
    sales_cash_in: 0,
    customer_due_in: 0,
    purchase_return_in: 0,
    supplier_commission_in: 0,
    mobile_cash_in: 0,
    card_cash_in: 0,
    fund_deposit_in: 0,
    purchases_paid_out: 0,
    supplier_due_out: 0,
    operating_expenses_out: 0,
    fixed_assets_out: 0,
    security_deposit_out: 0,
    owner_drawings_out: 0,
    sale_return_out: 0,
    mobile_cash_out: 0,
    card_cash_out: 0,
    fund_return_out: 0,
    reconciliation_adj: 0,
    total_in: 0,
    total_out: 0,
    net_cash: 0,
  };

  for (const r of events.capital) {
    const amt = Number(r.amount || 0);
    addBal(r.account_id, amt);
    if (isCashBankAcc(r.account_id)) b.capital_in += amt;
  }

  for (const r of events.sales) {
    const amt = Number(r.amount || 0);
    addBal(r.account_id, amt);
    if (isCashBankAcc(r.account_id)) b.sales_cash_in += amt;
  }

  for (const r of events.purchases) {
    const amt = Number(r.amount || 0);
    addBal(r.account_id, -amt);
    if (isCashBankAcc(r.account_id)) b.purchases_paid_out += amt;
  }

  for (const r of events.expenses) {
    const amt = Number(r.amount || 0);
    if (r.accounting_type === 'owner_capital') {
      addBal(r.account_id, amt);
      if (isCashBankAcc(r.account_id)) b.capital_in += amt;
    } else {
      addBal(r.account_id, -amt);
      if (isCashBankAcc(r.account_id)) {
        if (r.accounting_type === 'fixed_asset') b.fixed_assets_out += amt;
        else if (r.accounting_type === 'security_deposit') b.security_deposit_out += amt;
        else if (r.accounting_type === 'owner_drawing') b.owner_drawings_out += amt;
        else b.operating_expenses_out += amt;
      }
    }
  }

  for (const r of events.party_payments) {
    const amt = Number(r.amount || 0);
    if (r.party_type === 'customer') {
      addBal(r.account_id, amt);
      if (isCashBankAcc(r.account_id)) b.customer_due_in += amt;
    } else {
      addBal(r.account_id, -amt);
      if (isCashBankAcc(r.account_id)) b.supplier_due_out += amt;
    }
  }

  for (const r of events.returns) {
    const amt = Number(r.amount || 0);
    if (r.return_type === 'purchase_return') {
      addBal(r.account_id, amt);
      if (isCashBankAcc(r.account_id)) b.purchase_return_in += amt;
    } else {
      addBal(r.account_id, -amt);
      if (isCashBankAcc(r.account_id)) b.sale_return_out += amt;
    }
  }

  for (const r of events.mobile) {
    const walletId = r.account_id;
    const cashId = r.source_account_id || 1;
    const amt = Number(r.amount || 0);
    const comm = Number(r.commission || 0);
    const cashAmt = Number(r.cash_amount || 0);

    if (r.tx_type === 'transfer' || r.sub_type === 'transfer') {
      // Fee (if any) is already logged in expenses; only move principal amount
      addBal(cashId, -amt);
      addBal(walletId, amt);
      if (isCashBankAcc(cashId) && !isCashBankAcc(walletId)) b.mobile_cash_out += amt;
      else if (!isCashBankAcc(cashId) && isCashBankAcc(walletId)) b.mobile_cash_in += amt;
    } else if (r.tx_type === 'load') {
      addBal(cashId, -cashAmt);
      addBal(walletId, amt);
      if (isCashBankAcc(cashId)) b.mobile_cash_out += cashAmt;
    } else if (r.tx_type === 'sale') {
      if (r.sub_type === 'cash_out') {
        addBal(cashId, -cashAmt);
        addBal(walletId, amt + comm);
        if (isCashBankAcc(cashId)) b.mobile_cash_out += cashAmt;
      } else {
        const simCashback = r.sub_type === 'recharge' ? Math.max(0, comm - Number(r.fee_amount || 0)) : 0;
        addBal(cashId, cashAmt);
        addBal(walletId, -Math.max(0, amt - simCashback));
        if (isCashBankAcc(cashId)) b.mobile_cash_in += cashAmt;
      }
    }
  }

  for (const r of events.cards) {
    const amt = Number(r.paid_amount || 0);
    if (r.tx_type === 'sell') {
      addBal(r.account_id, amt);
      if (isCashBankAcc(r.account_id)) b.card_cash_in += amt;
    } else {
      addBal(r.account_id, -amt);
      if (isCashBankAcc(r.account_id)) b.card_cash_out += amt;
    }
  }

  for (const r of events.transfers) {
    const amt = Number(r.amount || 0);
    if (r.direction === 'in') addBal(r.account_id, amt);
    else addBal(r.account_id, -amt);
  }

  for (const r of events.reconciliations) {
    const diff = Number(r.difference || 0);
    addBal(r.account_id, diff);
    if (isCashBankAcc(r.account_id)) b.reconciliation_adj += diff;
  }

  for (const r of events.supplier_commissions || []) {
    const amt = Number(r.amount || 0);
    if (amt <= 0) continue;
    addBal(r.account_id, amt);
    if (isCashBankAcc(r.account_id)) b.supplier_commission_in += amt;
  }

  for (const r of events.fund_transactions || []) {
    const amt = Number(r.amount || 0);
    if (amt <= 0) continue;
    if (r.direction === 'in') {
      addBal(r.account_id, amt);
      if (isCashBankAcc(r.account_id)) b.fund_deposit_in += amt;
    } else {
      addBal(r.account_id, -amt);
      if (isCashBankAcc(r.account_id)) b.fund_return_out += amt;
    }
  }

  const balances: Record<number, number> = {};
  const accountsOut: Array<AccountInfo & { balance: number }> = [];
  let cashBankTotal = 0;
  let mfsTotal = 0;

  for (const a of events.accounts) {
    const bal = round2(balMap.get(a.id) ?? 0);
    balances[a.id] = bal;
    accountsOut.push({ ...a, balance: bal });
    // Always include real balances in liquid totals even if a wallet is hidden in MFS UI (is_active = 0)
    if (isCashOrBank(a.type)) cashBankTotal += bal;
    else mfsTotal += bal;
  }

  b.capital_in = round2(b.capital_in);
  b.sales_cash_in = round2(b.sales_cash_in);
  b.customer_due_in = round2(b.customer_due_in);
  b.purchase_return_in = round2(b.purchase_return_in);
  b.supplier_commission_in = round2(b.supplier_commission_in);
  b.mobile_cash_in = round2(b.mobile_cash_in);
  b.card_cash_in = round2(b.card_cash_in);
  b.fund_deposit_in = round2(b.fund_deposit_in);
  b.purchases_paid_out = round2(b.purchases_paid_out);
  b.supplier_due_out = round2(b.supplier_due_out);
  b.operating_expenses_out = round2(b.operating_expenses_out);
  b.fixed_assets_out = round2(b.fixed_assets_out);
  b.security_deposit_out = round2(b.security_deposit_out);
  b.owner_drawings_out = round2(b.owner_drawings_out);
  b.sale_return_out = round2(b.sale_return_out);
  b.mobile_cash_out = round2(b.mobile_cash_out);
  b.card_cash_out = round2(b.card_cash_out);
  b.fund_return_out = round2(b.fund_return_out);
  b.reconciliation_adj = round2(b.reconciliation_adj);

  b.total_in = round2(
    b.capital_in +
      b.sales_cash_in +
      b.customer_due_in +
      b.purchase_return_in +
      b.supplier_commission_in +
      b.mobile_cash_in +
      b.card_cash_in +
      b.fund_deposit_in
  );
  b.total_out = round2(
    b.purchases_paid_out +
      b.supplier_due_out +
      b.operating_expenses_out +
      b.fixed_assets_out +
      b.security_deposit_out +
      b.owner_drawings_out +
      b.sale_return_out +
      b.mobile_cash_out +
      b.card_cash_out +
      b.fund_return_out
  );
  b.net_cash = round2(cashBankTotal);

  return {
    balances,
    accounts: accountsOut,
    cash_and_bank_total: round2(cashBankTotal),
    mfs_total: round2(mfsTotal),
    all_liquid_total: round2(cashBankTotal + mfsTotal),
    cash_breakdown: b,
  };
}

/**
 * Loads all cash-affecting events from D1 up to `upToDate` (inclusive) OR strictly before `beforeDate` (exclusive),
 * or across all time if neither date filter is provided.
 */
export async function computeForwardCashLedger(
  db: D1Database,
  opts?: { upToDate?: string; beforeDate?: string }
): Promise<ForwardLedgerResult> {
  const cmp = opts?.beforeDate ? '<' : opts?.upToDate ? '<=' : null;
  const boundDate = opts?.beforeDate ?? opts?.upToDate ?? null;
  const dateFilter = (col: string) => (cmp ? ` AND ${col} ${cmp} ?` : '');
  const whereDate = (col: string) => (cmp ? ` WHERE ${col} ${cmp} ?` : '');
  const bindOpt = boundDate ? [boundDate] : [];

  const [
    accountsRes,
    capRes,
    salesRes,
    purRes,
    expRes,
    payRes,
    retRes,
    mobRes,
    cardRes,
    trRes,
    recRes,
    fundRes,
    supCommRes,
  ] = await Promise.all([
    db
      .prepare('SELECT id, name, type, is_active, opening_date FROM accounts ORDER BY id ASC')
      .all<AccountInfo>(),
    db
      .prepare(`SELECT COALESCE(account_id, 1) as account_id, amount FROM capital_entries${whereDate('date')}`)
      .bind(...bindOpt)
      .all<{ account_id: number; amount: number }>()
      .catch(() => ({ results: [] as Array<{ account_id: number; amount: number }> })),
    db
      .prepare(`SELECT COALESCE(account_id, 1) as account_id, paid_amount as amount FROM sales WHERE paid_amount > 0${dateFilter('date')}`)
      .bind(...bindOpt)
      .all<{ account_id: number; amount: number }>(),
    db
      .prepare(`SELECT COALESCE(account_id, 1) as account_id, paid_amount as amount FROM purchases WHERE paid_amount > 0${dateFilter('date')}`)
      .bind(...bindOpt)
      .all<{ account_id: number; amount: number }>(),
    db
      .prepare(`SELECT COALESCE(account_id, 1) as account_id, COALESCE(accounting_type, 'operating_expense') as accounting_type, amount FROM expenses${whereDate('date')}`)
      .bind(...bindOpt)
      .all<{ account_id: number; accounting_type: string; amount: number }>(),
    db
      .prepare(
        `SELECT COALESCE(account_id, 1) as account_id, party_type, amount
         FROM party_payments
         WHERE payment_type != 'cash_paid'
           AND COALESCE(memo_type, '') NOT IN ('return', 'commission')${dateFilter("substr(COALESCE(NULLIF(paid_at, ''), created_at), 1, 10)")}`
      )
      .bind(...bindOpt)
      .all<{ account_id: number; party_type: string; amount: number }>(),
    db
      .prepare(`SELECT COALESCE(account_id, 1) as account_id, return_type, total_amount as amount FROM returns WHERE refund_method = 'cash_refund'${dateFilter('date')}`)
      .bind(...bindOpt)
      .all<{ account_id: number; return_type: string; amount: number }>()
      .catch(() => ({ results: [] as Array<{ account_id: number; return_type: string; amount: number }> })),
    db
      .prepare(
        `SELECT tx_type, COALESCE(sub_type, '') as sub_type, COALESCE(account_id, 1) as account_id, COALESCE(source_account_id, 1) as source_account_id, amount, COALESCE(commission, 0) as commission, COALESCE(fee_amount, 0) as fee_amount, COALESCE(cash_amount, 0) as cash_amount
         FROM mobile_transactions
         WHERE status = 'completed'
           AND COALESCE(sub_type, '') != 'reversal'${dateFilter('date')}`
      )
      .bind(...bindOpt)
      .all<{
        tx_type: string;
        sub_type: string;
        account_id: number;
        source_account_id: number;
        amount: number;
        commission: number;
        fee_amount: number;
        cash_amount: number;
      }>()
      .catch(() => ({
        results: [] as Array<{
          tx_type: string;
          sub_type: string;
          account_id: number;
          source_account_id: number;
          amount: number;
          commission: number;
          fee_amount: number;
          cash_amount: number;
        }>,
      })),
    db
      .prepare(`SELECT COALESCE(account_id, 1) as account_id, tx_type, paid_amount FROM card_transactions WHERE paid_amount > 0${dateFilter('date')}`)
      .bind(...bindOpt)
      .all<{ account_id: number; tx_type: string; paid_amount: number }>()
      .catch(() => ({ results: [] as Array<{ account_id: number; tx_type: string; paid_amount: number }> })),
    db
      .prepare(`SELECT COALESCE(account_id, 1) as account_id, direction, amount FROM account_transactions WHERE category = 'transfer'${dateFilter('date')}`)
      .bind(...bindOpt)
      .all<{ account_id: number; direction: string; amount: number }>()
      .catch(() => ({ results: [] as Array<{ account_id: number; direction: string; amount: number }> })),
    db
      .prepare(`SELECT COALESCE(account_id, 1) as account_id, difference FROM account_reconciliations${whereDate('date')}`)
      .bind(...bindOpt)
      .all<{ account_id: number; difference: number }>()
      .catch(() => ({ results: [] as Array<{ account_id: number; difference: number }> })),
    db
      .prepare(`SELECT COALESCE(account_id, 1) as account_id, direction, amount FROM fund_transactions${whereDate('date')}`)
      .bind(...bindOpt)
      .all<{ account_id: number; direction: string; amount: number }>()
      .catch(() => ({ results: [] as Array<{ account_id: number; direction: string; amount: number }> })),
    db
      .prepare(
        `SELECT COALESCE(account_id, 1) as account_id, amount
         FROM supplier_commissions
         WHERE settlement_mode = 'cash_received'${dateFilter('date')}`
      )
      .bind(...bindOpt)
      .all<{ account_id: number; amount: number }>()
      .catch(() => ({ results: [] as Array<{ account_id: number; amount: number }> })),
  ]);

  return calculateForwardLedger({
    accounts: accountsRes.results,
    capital: capRes.results,
    sales: salesRes.results,
    purchases: purRes.results,
    expenses: expRes.results,
    party_payments: payRes.results,
    returns: retRes.results,
    mobile: mobRes.results,
    cards: cardRes.results,
    transfers: trRes.results,
    reconciliations: recRes.results,
    fund_transactions: fundRes.results,
    supplier_commissions: supCommRes.results,
  });
}

/**
 * Single-pass SQL-aggregated Forward Cash Ledger split on `splitDate` (YYYY-MM-DD):
 * Aggregates cash events directly in SQLite (GROUP BY account/type/before-split),
 * returning ~30 compact rows instead of thousands of raw ledger rows, with zero DB writes.
 * Computes both `before` (strictly before `splitDate` = Today's Opening Cash) and
 * `all` (current live balances across all time) with 100% deterministic parity.
 */
export async function computeForwardCashLedgerSplit(
  db: D1Database,
  splitDate: string
): Promise<{ before: ForwardLedgerResult; all: ForwardLedgerResult }> {
  const [
    accountsRes,
    capRes,
    salesRes,
    purRes,
    expRes,
    payRes,
    retRes,
    mobRes,
    cardRes,
    trRes,
    recRes,
    fundRes,
    supCommRes,
  ] = await Promise.all([
    db
      .prepare('SELECT id, name, type, is_active, opening_date FROM accounts ORDER BY id ASC')
      .all<AccountInfo>(),
    db
      .prepare(
        `SELECT CASE WHEN date < ? THEN 1 ELSE 0 END as is_before,
                COALESCE(account_id, 1) as account_id,
                SUM(amount) as amount
         FROM capital_entries
         GROUP BY is_before, COALESCE(account_id, 1)`
      )
      .bind(splitDate)
      .all<{ is_before: number; account_id: number; amount: number }>()
      .catch(() => ({ results: [] as Array<{ is_before: number; account_id: number; amount: number }> })),
    db
      .prepare(
        `SELECT CASE WHEN date < ? THEN 1 ELSE 0 END as is_before,
                COALESCE(account_id, 1) as account_id,
                SUM(paid_amount) as amount
         FROM sales
         WHERE paid_amount > 0
         GROUP BY is_before, COALESCE(account_id, 1)`
      )
      .bind(splitDate)
      .all<{ is_before: number; account_id: number; amount: number }>(),
    db
      .prepare(
        `SELECT CASE WHEN date < ? THEN 1 ELSE 0 END as is_before,
                COALESCE(account_id, 1) as account_id,
                SUM(paid_amount) as amount
         FROM purchases
         WHERE paid_amount > 0
         GROUP BY is_before, COALESCE(account_id, 1)`
      )
      .bind(splitDate)
      .all<{ is_before: number; account_id: number; amount: number }>(),
    db
      .prepare(
        `SELECT CASE WHEN date < ? THEN 1 ELSE 0 END as is_before,
                COALESCE(account_id, 1) as account_id,
                COALESCE(accounting_type, 'operating_expense') as accounting_type,
                SUM(amount) as amount
         FROM expenses
         GROUP BY is_before, COALESCE(account_id, 1), COALESCE(accounting_type, 'operating_expense')`
      )
      .bind(splitDate)
      .all<{ is_before: number; account_id: number; accounting_type: string; amount: number }>(),
    db
      .prepare(
        `SELECT CASE WHEN substr(COALESCE(NULLIF(paid_at, ''), created_at), 1, 10) < ? THEN 1 ELSE 0 END as is_before,
                COALESCE(account_id, 1) as account_id,
                party_type,
                SUM(amount) as amount
         FROM party_payments
         WHERE payment_type != 'cash_paid'
           AND COALESCE(memo_type, '') NOT IN ('return', 'commission')
         GROUP BY is_before, COALESCE(account_id, 1), party_type`
      )
      .bind(splitDate)
      .all<{ is_before: number; account_id: number; party_type: string; amount: number }>(),
    db
      .prepare(
        `SELECT CASE WHEN date < ? THEN 1 ELSE 0 END as is_before,
                COALESCE(account_id, 1) as account_id,
                return_type,
                SUM(total_amount) as amount
         FROM returns
         WHERE refund_method = 'cash_refund'
         GROUP BY is_before, COALESCE(account_id, 1), return_type`
      )
      .bind(splitDate)
      .all<{ is_before: number; account_id: number; return_type: string; amount: number }>()
      .catch(() => ({ results: [] as Array<{ is_before: number; account_id: number; return_type: string; amount: number }> })),
    db
      .prepare(
        `SELECT CASE WHEN date < ? THEN 1 ELSE 0 END as is_before,
                tx_type,
                COALESCE(sub_type, '') as sub_type,
                COALESCE(account_id, 1) as account_id,
                COALESCE(source_account_id, 1) as source_account_id,
                SUM(amount) as amount,
                SUM(COALESCE(commission, 0)) as commission,
                SUM(COALESCE(fee_amount, 0)) as fee_amount,
                SUM(COALESCE(cash_amount, 0)) as cash_amount
         FROM mobile_transactions
         WHERE status = 'completed'
           AND COALESCE(sub_type, '') != 'reversal'
         GROUP BY is_before, tx_type, COALESCE(sub_type, ''), COALESCE(account_id, 1), COALESCE(source_account_id, 1)`
      )
      .bind(splitDate)
      .all<{
        is_before: number;
        tx_type: string;
        sub_type: string;
        account_id: number;
        source_account_id: number;
        amount: number;
        commission: number;
        fee_amount: number;
        cash_amount: number;
      }>()
      .catch(() => ({
        results: [] as Array<{
          is_before: number;
          tx_type: string;
          sub_type: string;
          account_id: number;
          source_account_id: number;
          amount: number;
          commission: number;
          fee_amount: number;
          cash_amount: number;
        }>,
      })),
    db
      .prepare(
        `SELECT CASE WHEN date < ? THEN 1 ELSE 0 END as is_before,
                COALESCE(account_id, 1) as account_id,
                tx_type,
                SUM(paid_amount) as paid_amount
         FROM card_transactions
         WHERE paid_amount > 0
         GROUP BY is_before, COALESCE(account_id, 1), tx_type`
      )
      .bind(splitDate)
      .all<{ is_before: number; account_id: number; tx_type: string; paid_amount: number }>()
      .catch(() => ({ results: [] as Array<{ is_before: number; account_id: number; tx_type: string; paid_amount: number }> })),
    db
      .prepare(
        `SELECT CASE WHEN date < ? THEN 1 ELSE 0 END as is_before,
                COALESCE(account_id, 1) as account_id,
                direction,
                SUM(amount) as amount
         FROM account_transactions
         WHERE category = 'transfer'
         GROUP BY is_before, COALESCE(account_id, 1), direction`
      )
      .bind(splitDate)
      .all<{ is_before: number; account_id: number; direction: string; amount: number }>()
      .catch(() => ({ results: [] as Array<{ is_before: number; account_id: number; direction: string; amount: number }> })),
    db
      .prepare(
        `SELECT CASE WHEN date < ? THEN 1 ELSE 0 END as is_before,
                COALESCE(account_id, 1) as account_id,
                SUM(difference) as difference
         FROM account_reconciliations
         GROUP BY is_before, COALESCE(account_id, 1)`
      )
      .bind(splitDate)
      .all<{ is_before: number; account_id: number; difference: number }>()
      .catch(() => ({ results: [] as Array<{ is_before: number; account_id: number; difference: number }> })),
    db
      .prepare(
        `SELECT CASE WHEN date < ? THEN 1 ELSE 0 END as is_before,
                COALESCE(account_id, 1) as account_id,
                direction,
                SUM(amount) as amount
         FROM fund_transactions
         WHERE amount > 0
         GROUP BY is_before, COALESCE(account_id, 1), direction`
      )
      .bind(splitDate)
      .all<{ is_before: number; account_id: number; direction: string; amount: number }>()
      .catch(() => ({ results: [] as Array<{ is_before: number; account_id: number; direction: string; amount: number }> })),
    db
      .prepare(
        `SELECT CASE WHEN date < ? THEN 1 ELSE 0 END as is_before,
                COALESCE(account_id, 1) as account_id,
                SUM(amount) as amount
         FROM supplier_commissions
         WHERE settlement_mode = 'cash_received' AND amount > 0
         GROUP BY is_before, COALESCE(account_id, 1)`
      )
      .bind(splitDate)
      .all<{ is_before: number; account_id: number; amount: number }>()
      .catch(() => ({ results: [] as Array<{ is_before: number; account_id: number; amount: number }> })),
  ]);

  const onlyBefore = <T extends { is_before: number }>(arr: T[]) => arr.filter((r) => r.is_before === 1);

  const all = calculateForwardLedger({
    accounts: accountsRes.results,
    capital: capRes.results,
    sales: salesRes.results,
    purchases: purRes.results,
    expenses: expRes.results,
    party_payments: payRes.results,
    returns: retRes.results,
    mobile: mobRes.results,
    cards: cardRes.results,
    transfers: trRes.results,
    reconciliations: recRes.results,
    fund_transactions: fundRes.results,
    supplier_commissions: supCommRes.results,
  });

  const before = calculateForwardLedger({
    accounts: accountsRes.results,
    capital: onlyBefore(capRes.results),
    sales: onlyBefore(salesRes.results),
    purchases: onlyBefore(purRes.results),
    expenses: onlyBefore(expRes.results),
    party_payments: onlyBefore(payRes.results),
    returns: onlyBefore(retRes.results),
    mobile: onlyBefore(mobRes.results),
    cards: onlyBefore(cardRes.results),
    transfers: onlyBefore(trRes.results),
    reconciliations: onlyBefore(recRes.results),
    fund_transactions: onlyBefore(fundRes.results),
    supplier_commissions: onlyBefore(supCommRes.results),
  });

  return { before, all };
}

/**
 * Syncs `accounts.opening_balance` in D1 to match the deterministic Forward Cash Ledger
 * so all live wallet checks and queries remain 100% consistent.
 */
export async function syncAccountBalances(db: D1Database): Promise<ForwardLedgerResult> {
  const ledger = await computeForwardCashLedger(db);
  const stmts = ledger.accounts.map((a) =>
    db.prepare('UPDATE accounts SET opening_balance = ? WHERE id = ?').bind(a.balance, a.id)
  );
  if (stmts.length > 0) {
    await db.batch(stmts);
  }
  return ledger;
}
