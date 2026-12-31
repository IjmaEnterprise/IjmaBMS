import type { ForwardLedgerResult } from './cashflow';

const round2 = (n: number) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

export interface CashBookEntry {
  id: string;
  date: string;
  category: string;
  sub_category?: string;
  ref: string;
  particulars: string;
  account_id: number;
  account_name: string;
  amount: number;
  route: string;
}

export interface CreditDueEntry {
  id: string;
  date: string;
  ref: string;
  party: string;
  bill: number;
  paid: number;
  due: number; // positive = new due added; negative = credit note (return due_adjust)
  is_return_credit?: boolean;
  route: string;
}

export interface DayProfitSummary {
  sales_revenue: number;
  sales_count: number;
  cogs: number;
  sale_return_revenue: number;
  sale_return_profit: number;
  product_gross_profit: number;
  mfs_profit: number;
  card_profit: number;
  supplier_commission_profit: number;
  total_gross_profit: number;
  operating_expenses: number;
  net_profit: number;
}

export interface PeriodProfitSummary extends DayProfitSummary {
  net_sales_revenue: number;
  gross_margin_pct: number;
  net_margin_pct: number;
  operating_expenses_by_category: Record<string, number>;
  excluded_fixed_assets: number;
  excluded_security_deposits: number;
  excluded_owner_drawings: number;
}

export interface ProfitEventInput {
  sales?: Array<{ date: string; net_total: number; total_profit: number }>;
  sale_returns?: Array<{ date: string; total_amount: number; qty: number; unit_cost: number }>;
  mfs?: Array<{ date: string; profit_amount: number }>;
  cards?: Array<{ date: string; profit_amount: number }>;
  supplier_commissions?: Array<{ date: string; amount: number; title?: string }>;
  expenses?: Array<{ date: string; category: string; accounting_type: string; amount: number }>;
}

export interface CashBookDay {
  date: string;
  opening_cash: number;
  cash_in: CashBookEntry[];
  cash_out: CashBookEntry[];
  total_in: number;
  total_out: number;
  closing_cash: number;
  is_balanced: boolean;
  due_sales: CreditDueEntry[];
  due_purchases: CreditDueEntry[];
  total_due_sales: number;
  total_due_purchases: number;
  in_by_category: Record<string, number>;
  out_by_category: Record<string, number>;
  profit: DayProfitSummary;
}

export interface CashBookResponse {
  from: string;
  to: string;
  account_id: number | null; // null = All Cash & Bank
  accounts: Array<{ id: number; name: string; type: string; balance: number }>;
  period_opening_cash: number;
  period_total_in: number;
  period_total_out: number;
  period_closing_cash: number;
  period_due_sales: number;
  period_due_purchases: number;
  in_by_category: Record<string, number>;
  out_by_category: Record<string, number>;
  period_profit: PeriodProfitSummary;
  days: CashBookDay[];
  reconciled_with_forward_ledger: boolean;
}

export function enumerateDateRange(from: string, to: string, maxDays = 366): string[] {
  const out: string[] = [];
  if (!from || !to || from > to) return out;
  const cur = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  if (Number.isNaN(cur.getTime()) || Number.isNaN(end.getTime())) return out;
  while (cur <= end && out.length < maxDays) {
    out.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return out;
}

export function buildCashBookDays(opts: {
  from: string;
  to: string;
  initialOpeningCash: number;
  cashInEntries: CashBookEntry[];
  cashOutEntries: CashBookEntry[];
  dueSalesEntries: CreditDueEntry[];
  duePurchasesEntries: CreditDueEntry[];
  profitEvents?: ProfitEventInput;
}): {
  days: CashBookDay[];
  period_opening_cash: number;
  period_total_in: number;
  period_total_out: number;
  period_closing_cash: number;
  period_due_sales: number;
  period_due_purchases: number;
  in_by_category: Record<string, number>;
  out_by_category: Record<string, number>;
  period_profit: PeriodProfitSummary;
} {
  const dates = enumerateDateRange(opts.from, opts.to);
  const inByDate = new Map<string, CashBookEntry[]>();
  const outByDate = new Map<string, CashBookEntry[]>();
  const dueSByDate = new Map<string, CreditDueEntry[]>();
  const duePByDate = new Map<string, CreditDueEntry[]>();
  const profitSalesByDate = new Map<string, Array<{ net_total: number; total_profit: number }>>();
  const profitRetByDate = new Map<string, Array<{ total_amount: number; qty: number; unit_cost: number }>>();
  const profitMfsByDate = new Map<string, number>();
  const profitCardByDate = new Map<string, number>();
  const profitSupCommByDate = new Map<string, number>();
  const profitOpexByDate = new Map<string, number>();
  const opexByCategory: Record<string, number> = {};
  let excludedFixedAssets = 0;
  let excludedSecurityDeposits = 0;
  let excludedOwnerDrawings = 0;

  for (const r of opts.cashInEntries) {
    if (!inByDate.has(r.date)) inByDate.set(r.date, []);
    inByDate.get(r.date)!.push(r);
  }
  for (const r of opts.cashOutEntries) {
    if (!outByDate.has(r.date)) outByDate.set(r.date, []);
    outByDate.get(r.date)!.push(r);
  }
  for (const r of opts.dueSalesEntries) {
    if (!dueSByDate.has(r.date)) dueSByDate.set(r.date, []);
    dueSByDate.get(r.date)!.push(r);
  }
  for (const r of opts.duePurchasesEntries) {
    if (!duePByDate.has(r.date)) duePByDate.set(r.date, []);
    duePByDate.get(r.date)!.push(r);
  }

  const pe = opts.profitEvents;
  if (pe) {
    for (const s of pe.sales || []) {
      if (!profitSalesByDate.has(s.date)) profitSalesByDate.set(s.date, []);
      profitSalesByDate.get(s.date)!.push(s);
    }
    for (const r of pe.sale_returns || []) {
      if (!profitRetByDate.has(r.date)) profitRetByDate.set(r.date, []);
      profitRetByDate.get(r.date)!.push(r);
    }
    for (const m of pe.mfs || []) {
      profitMfsByDate.set(m.date, round2((profitMfsByDate.get(m.date) || 0) + Number(m.profit_amount || 0)));
    }
    for (const c of pe.cards || []) {
      profitCardByDate.set(c.date, round2((profitCardByDate.get(c.date) || 0) + Number(c.profit_amount || 0)));
    }
    for (const sc of pe.supplier_commissions || []) {
      profitSupCommByDate.set(sc.date, round2((profitSupCommByDate.get(sc.date) || 0) + Number(sc.amount || 0)));
    }
    for (const e of pe.expenses || []) {
      const amt = round2(e.amount);
      if (amt <= 0) continue;
      if (e.accounting_type === 'fixed_asset') {
        excludedFixedAssets = round2(excludedFixedAssets + amt);
      } else if (e.accounting_type === 'security_deposit') {
        excludedSecurityDeposits = round2(excludedSecurityDeposits + amt);
      } else if (e.accounting_type === 'owner_drawing') {
        excludedOwnerDrawings = round2(excludedOwnerDrawings + amt);
      } else if (e.accounting_type === 'owner_capital') {
        // Capital injection is Equity, not P&L
      } else {
        profitOpexByDate.set(e.date, round2((profitOpexByDate.get(e.date) || 0) + amt));
        const cat = e.category || 'Operating Expense';
        opexByCategory[cat] = round2((opexByCategory[cat] || 0) + amt);
      }
    }
  }

  let running = round2(opts.initialOpeningCash);
  const periodOpening = running;
  let periodIn = 0;
  let periodOut = 0;
  let periodDueS = 0;
  let periodDueP = 0;
  const periodInCats: Record<string, number> = {};
  const periodOutCats: Record<string, number> = {};

  let pSalesRev = 0;
  let pSalesCount = 0;
  let pCogs = 0;
  let pSaleRetRev = 0;
  let pSaleRetProf = 0;
  let pProdGp = 0;
  let pMfsProf = 0;
  let pCardProf = 0;
  let pSupCommProf = 0;
  let pTotGp = 0;
  let pOpex = 0;
  let pNetProf = 0;

  const days: CashBookDay[] = [];

  for (const date of dates) {
    const dayIn = inByDate.get(date) || [];
    const dayOut = outByDate.get(date) || [];
    const dayDueS = dueSByDate.get(date) || [];
    const dayDueP = duePByDate.get(date) || [];

    const opening = running;
    const totalIn = round2(dayIn.reduce((s, r) => s + Number(r.amount || 0), 0));
    const totalOut = round2(dayOut.reduce((s, r) => s + Number(r.amount || 0), 0));
    const closing = round2(opening + totalIn - totalOut);
    const totalDueS = round2(dayDueS.reduce((s, r) => s + Number(r.due || 0), 0));
    const totalDueP = round2(dayDueP.reduce((s, r) => s + Number(r.due || 0), 0));

    const inCatMap: Record<string, number> = {};
    for (const r of dayIn) {
      inCatMap[r.category] = round2((inCatMap[r.category] || 0) + r.amount);
      periodInCats[r.category] = round2((periodInCats[r.category] || 0) + r.amount);
    }
    const outCatMap: Record<string, number> = {};
    for (const r of dayOut) {
      outCatMap[r.category] = round2((outCatMap[r.category] || 0) + r.amount);
      periodOutCats[r.category] = round2((periodOutCats[r.category] || 0) + r.amount);
    }

    // Accrual Profit & Loss for this day (strictly separate from physical cash!)
    const daySales = profitSalesByDate.get(date) || [];
    const dayRets = profitRetByDate.get(date) || [];
    const dSalesRev = round2(daySales.reduce((s, x) => s + Number(x.net_total || 0), 0));
    const dSalesGrossProf = round2(daySales.reduce((s, x) => s + Number(x.total_profit || 0), 0));
    const dCogs = round2(dSalesRev - dSalesGrossProf);
    const dRetRev = round2(dayRets.reduce((s, x) => s + Number(x.total_amount || 0), 0));
    const dRetProf = round2(
      dayRets.reduce((s, x) => s + (Number(x.total_amount || 0) - Number(x.qty || 0) * Number(x.unit_cost || 0)), 0)
    );
    const dProdGp = round2(dSalesGrossProf - dRetProf);
    const dMfsProf = round2(profitMfsByDate.get(date) || 0);
    const dCardProf = round2(profitCardByDate.get(date) || 0);
    const dSupCommProf = round2(profitSupCommByDate.get(date) || 0);
    const dTotGp = round2(dProdGp + dMfsProf + dCardProf + dSupCommProf);
    const dOpex = round2(profitOpexByDate.get(date) || 0);
    const dNetProf = round2(dTotGp - dOpex);

    const dayProfit: DayProfitSummary = {
      sales_revenue: dSalesRev,
      sales_count: daySales.length,
      cogs: dCogs,
      sale_return_revenue: dRetRev,
      sale_return_profit: dRetProf,
      product_gross_profit: dProdGp,
      mfs_profit: dMfsProf,
      card_profit: dCardProf,
      supplier_commission_profit: dSupCommProf,
      total_gross_profit: dTotGp,
      operating_expenses: dOpex,
      net_profit: dNetProf,
    };

    // Double-entry balance check: (OpeningDr + CashIn + ClosingOverdraftDr) === (OpeningOverdraftCr + CashOut + ClosingCr)
    const drSide = (opening >= 0 ? opening : 0) + totalIn + (closing < 0 ? Math.abs(closing) : 0);
    const crSide = (opening < 0 ? Math.abs(opening) : 0) + totalOut + (closing >= 0 ? closing : 0);

    days.push({
      date,
      opening_cash: opening,
      cash_in: dayIn,
      cash_out: dayOut,
      total_in: totalIn,
      total_out: totalOut,
      closing_cash: closing,
      is_balanced: Math.abs(drSide - crSide) < 0.01,
      due_sales: dayDueS,
      due_purchases: dayDueP,
      total_due_sales: totalDueS,
      total_due_purchases: totalDueP,
      in_by_category: inCatMap,
      out_by_category: outCatMap,
      profit: dayProfit,
    });

    periodIn = round2(periodIn + totalIn);
    periodOut = round2(periodOut + totalOut);
    periodDueS = round2(periodDueS + totalDueS);
    periodDueP = round2(periodDueP + totalDueP);

    pSalesRev = round2(pSalesRev + dSalesRev);
    pSalesCount += daySales.length;
    pCogs = round2(pCogs + dCogs);
    pSaleRetRev = round2(pSaleRetRev + dRetRev);
    pSaleRetProf = round2(pSaleRetProf + dRetProf);
    pProdGp = round2(pProdGp + dProdGp);
    pMfsProf = round2(pMfsProf + dMfsProf);
    pCardProf = round2(pCardProf + dCardProf);
    pSupCommProf = round2(pSupCommProf + dSupCommProf);
    pTotGp = round2(pTotGp + dTotGp);
    pOpex = round2(pOpex + dOpex);
    pNetProf = round2(pNetProf + dNetProf);

    running = closing;
  }

  const netSalesRev = round2(pSalesRev - pSaleRetRev);
  const grossMarginPct = netSalesRev > 0 ? round2((pTotGp / netSalesRev) * 100) : 0;
  const netMarginPct = netSalesRev > 0 ? round2((pNetProf / netSalesRev) * 100) : 0;

  return {
    days,
    period_opening_cash: periodOpening,
    period_total_in: periodIn,
    period_total_out: periodOut,
    period_closing_cash: running,
    period_due_sales: periodDueS,
    period_due_purchases: periodDueP,
    in_by_category: periodInCats,
    out_by_category: periodOutCats,
    period_profit: {
      sales_revenue: pSalesRev,
      sales_count: pSalesCount,
      cogs: pCogs,
      sale_return_revenue: pSaleRetRev,
      sale_return_profit: pSaleRetProf,
      product_gross_profit: pProdGp,
      mfs_profit: pMfsProf,
      card_profit: pCardProf,
      supplier_commission_profit: pSupCommProf,
      total_gross_profit: pTotGp,
      operating_expenses: pOpex,
      net_profit: pNetProf,
      net_sales_revenue: netSalesRev,
      gross_margin_pct: grossMarginPct,
      net_margin_pct: netMarginPct,
      operating_expenses_by_category: opexByCategory,
      excluded_fixed_assets: excludedFixedAssets,
      excluded_security_deposits: excludedSecurityDeposits,
      excluded_owner_drawings: excludedOwnerDrawings,
    },
  };
}

/**
 * Queries D1 and assembles the complete, CA-accurate Daily Cash & Credit Book
 * for any date range (`from`..`to`), optionally scoped to a specific Cash/Bank account.
 */
export async function getCashBookData(
  db: D1Database,
  opts: {
    from: string;
    to: string;
    accountId?: number | null;
    openingLedger: ForwardLedgerResult;
    closingLedger: ForwardLedgerResult;
  }
): Promise<CashBookResponse> {
  const from = opts.from;
  const to = opts.to;
  const filterAccId = opts.accountId && opts.accountId > 0 ? opts.accountId : null;
  const { openingLedger, closingLedger } = opts;

  const [salesRes, purRes, expRes, capRes, payRes, retRes, mobRes, cardRes, trRes, recRes, fundRes, supCommCashRes, supCommEarnedRes] =
    await Promise.all([
      db
        .prepare(
          `SELECT s.id, s.date, s.memo_no, s.net_total, s.paid_amount,
                  COALESCE(s.total_profit, 0) as total_profit,
                  COALESCE(s.account_id, 1) as account_id,
                  COALESCE(NULLIF(s.customer_name, ''), c.name, 'Walk-in') as customer_name
           FROM sales s
           LEFT JOIN customers c ON c.id = s.customer_id
           WHERE s.date >= ? AND s.date <= ?
           ORDER BY s.date ASC, s.id ASC`
        )
        .bind(from, to)
        .all<{ id: number; date: string; memo_no: string; net_total: number; paid_amount: number; total_profit: number; account_id: number; customer_name: string }>(),
      db
        .prepare(
          `SELECT p.id, p.date, p.memo_no, p.final_payable, p.paid_amount,
                  COALESCE(p.account_id, 1) as account_id,
                  COALESCE(NULLIF(p.supplier_name, ''), s.name, 'Supplier') as supplier_name
           FROM purchases p
           LEFT JOIN suppliers s ON s.id = p.supplier_id
           WHERE p.date >= ? AND p.date <= ?
           ORDER BY p.date ASC, p.id ASC`
        )
        .bind(from, to)
        .all<{ id: number; date: string; memo_no: string; final_payable: number; paid_amount: number; account_id: number; supplier_name: string }>(),
      db
        .prepare(
          `SELECT id, date, category, COALESCE(accounting_type, 'operating_expense') as accounting_type,
                  amount, COALESCE(account_id, 1) as account_id, COALESCE(note, '') as note
           FROM expenses
           WHERE date >= ? AND date <= ?
           ORDER BY date ASC, id ASC`
        )
        .bind(from, to)
        .all<{ id: number; date: string; category: string; accounting_type: string; amount: number; account_id: number; note: string }>(),
      db
        .prepare(
          `SELECT id, date, source, amount, COALESCE(account_id, 1) as account_id, COALESCE(note, '') as note
           FROM capital_entries
           WHERE date >= ? AND date <= ?
           ORDER BY date ASC, id ASC`
        )
        .bind(from, to)
        .all<{ id: number; date: string; source: string; amount: number; account_id: number; note: string }>()
        .catch(() => ({ results: [] as Array<{ id: number; date: string; source: string; amount: number; account_id: number; note: string }> })),
      db
        .prepare(
          `SELECT pp.id,
                  substr(COALESCE(NULLIF(pp.paid_at, ''), pp.created_at), 1, 10) as date,
                  pp.party_type, pp.party_id, pp.payment_type, pp.memo_no, pp.amount,
                  COALESCE(pp.account_id, 1) as account_id, COALESCE(pp.note, '') as note,
                  CASE WHEN pp.party_type = 'customer' THEN COALESCE(c.name, 'Customer') ELSE COALESCE(s.name, 'Supplier') END as party_name
           FROM party_payments pp
           LEFT JOIN customers c ON pp.party_type = 'customer' AND c.id = pp.party_id
           LEFT JOIN suppliers s ON pp.party_type = 'supplier' AND s.id = pp.party_id
           WHERE substr(COALESCE(NULLIF(pp.paid_at, ''), pp.created_at), 1, 10) >= ?
             AND substr(COALESCE(NULLIF(pp.paid_at, ''), pp.created_at), 1, 10) <= ?
             AND pp.payment_type != 'cash_paid'
             AND COALESCE(pp.memo_type, '') NOT IN ('return', 'commission')
           ORDER BY date ASC, pp.id ASC`
        )
        .bind(from, to)
        .all<{ id: number; date: string; party_type: string; party_id: number; payment_type: string; memo_no: string | null; amount: number; account_id: number; note: string; party_name: string }>(),
      db
        .prepare(
          `SELECT r.id, r.date, r.return_type, COALESCE(r.party_name, '') as party_name,
                  r.product_name, r.qty, r.total_amount, r.refund_method,
                  COALESCE(r.account_id, 1) as account_id,
                  COALESCE(NULLIF(v.cost_wac, 0), v.last_purchase_cost, r.unit_price, 0) as unit_cost
           FROM returns r
           LEFT JOIN variants v ON v.id = r.variant_id
           WHERE r.date >= ? AND r.date <= ?
           ORDER BY r.date ASC, r.id ASC`
        )
        .bind(from, to)
        .all<{ id: number; date: string; return_type: string; party_name: string; product_name: string; qty: number; total_amount: number; refund_method: string; account_id: number; unit_cost: number }>()
        .catch(() => ({ results: [] as Array<{ id: number; date: string; return_type: string; party_name: string; product_name: string; qty: number; total_amount: number; refund_method: string; account_id: number; unit_cost: number }> })),
      db
        .prepare(
          `SELECT id, date, tx_type, COALESCE(sub_type, '') as sub_type, account_name,
                  COALESCE(account_id, 1) as account_id, COALESCE(source_account_id, 1) as source_account_id,
                  amount, COALESCE(commission, 0) as commission, COALESCE(profit_amount, 0) as profit_amount,
                  COALESCE(cash_amount, 0) as cash_amount, COALESCE(note, '') as note
           FROM mobile_transactions
           WHERE date >= ? AND date <= ?
             AND status = 'completed'
             AND COALESCE(sub_type, '') != 'reversal'
           ORDER BY date ASC, id ASC`
        )
        .bind(from, to)
        .all<{ id: number; date: string; tx_type: string; sub_type: string; account_name: string; account_id: number; source_account_id: number; amount: number; commission: number; profit_amount: number; cash_amount: number; note: string }>()
        .catch(() => ({ results: [] as Array<{ id: number; date: string; tx_type: string; sub_type: string; account_name: string; account_id: number; source_account_id: number; amount: number; commission: number; profit_amount: number; cash_amount: number; note: string }> })),
      db
        .prepare(
          `SELECT ct.id, ct.date, ct.tx_type, ct.qty, ct.paid_amount,
                  COALESCE(ct.profit_amount, 0) as profit_amount,
                  COALESCE(ct.account_id, 1) as account_id,
                  COALESCE(rc.operator, '') as operator, COALESCE(rc.name, 'Card') as card_name
           FROM card_transactions ct
           LEFT JOIN recharge_cards rc ON rc.id = ct.card_id
           WHERE ct.date >= ? AND ct.date <= ?
           ORDER BY ct.date ASC, ct.id ASC`
        )
        .bind(from, to)
        .all<{ id: number; date: string; tx_type: string; qty: number; paid_amount: number; profit_amount: number; account_id: number; operator: string; card_name: string }>()
        .catch(() => ({ results: [] as Array<{ id: number; date: string; tx_type: string; qty: number; paid_amount: number; profit_amount: number; account_id: number; operator: string; card_name: string }> })),
      db
        .prepare(
          `SELECT id, date, COALESCE(account_id, 1) as account_id, direction, amount, COALESCE(note, '') as note
           FROM account_transactions
           WHERE date >= ? AND date <= ? AND category = 'transfer'
           ORDER BY date ASC, id ASC`
        )
        .bind(from, to)
        .all<{ id: number; date: string; account_id: number; direction: string; amount: number; note: string }>()
        .catch(() => ({ results: [] as Array<{ id: number; date: string; account_id: number; direction: string; amount: number; note: string }> })),
      db
        .prepare(
          `SELECT id, date, COALESCE(account_id, 1) as account_id, difference, COALESCE(reason, '') as reason
           FROM account_reconciliations
           WHERE date >= ? AND date <= ? AND difference != 0
           ORDER BY date ASC, id ASC`
        )
        .bind(from, to)
        .all<{ id: number; date: string; account_id: number; difference: number; reason: string }>()
        .catch(() => ({ results: [] as Array<{ id: number; date: string; account_id: number; difference: number; reason: string }> })),
      db
        .prepare(
          `SELECT ft.id, ft.date, ft.direction, ft.amount, COALESCE(ft.account_id, 1) as account_id,
                  COALESCE(ft.note, '') as note, COALESCE(fh.name, 'Member') as holder_name
           FROM fund_transactions ft
           LEFT JOIN fund_holders fh ON fh.id = ft.holder_id
           WHERE ft.date >= ? AND ft.date <= ?
           ORDER BY ft.date ASC, ft.id ASC`
        )
        .bind(from, to)
        .all<{ id: number; date: string; direction: string; amount: number; account_id: number; note: string; holder_name: string }>()
        .catch(() => ({ results: [] as Array<{ id: number; date: string; direction: string; amount: number; account_id: number; note: string; holder_name: string }> })),
      db
        .prepare(
          `SELECT sc.id, sc.date, sc.title, sc.amount, COALESCE(sc.account_id, 1) as account_id, COALESCE(sc.note, '') as note
           FROM supplier_commissions sc
           WHERE sc.settlement_mode = 'cash_received' AND sc.date >= ? AND sc.date <= ?
           ORDER BY sc.date ASC, sc.id ASC`
        )
        .bind(from, to)
        .all<{ id: number; date: string; title: string; amount: number; account_id: number; note: string }>()
        .catch(() => ({ results: [] as Array<{ id: number; date: string; title: string; amount: number; account_id: number; note: string }> })),
      db
        .prepare(
          `SELECT sc.id, sc.earned_date as date, sc.title, sc.amount
           FROM supplier_commissions sc
           WHERE sc.earned_date >= ? AND sc.earned_date <= ?
           ORDER BY sc.earned_date ASC, sc.id ASC`
        )
        .bind(from, to)
        .all<{ id: number; date: string; title: string; amount: number }>()
        .catch(() => ({ results: [] as Array<{ id: number; date: string; title: string; amount: number }> })),
    ]);

  const accNameMap = new Map<number, string>();
  const cashBankIds = new Set<number>();
  for (const a of openingLedger.accounts) {
    accNameMap.set(a.id, a.name);
    if (a.type === 'cash' || a.type === 'bank') {
      cashBankIds.add(a.id);
    }
  }

  const normalizeAccId = (accId: number | null | undefined) =>
    accId && accNameMap.has(accId) ? accId : 1;
  const inScope = (accId: number) => {
    const id = normalizeAccId(accId);
    return filterAccId ? id === filterAccId : cashBankIds.has(id);
  };
  const accLabel = (accId: number) => accNameMap.get(normalizeAccId(accId)) || 'Cash in Hand';

  const cashInEntries: CashBookEntry[] = [];
  const cashOutEntries: CashBookEntry[] = [];
  const dueSalesEntries: CreditDueEntry[] = [];
  const duePurchasesEntries: CreditDueEntry[] = [];

  // 1. Capital & Fund Sources
  for (const r of capRes.results) {
    if (!inScope(r.account_id) || Number(r.amount) <= 0) continue;
    cashInEntries.push({
      id: `cap-${r.id}`,
      date: r.date,
      category: 'Capital',
      ref: `CAP-${r.id}`,
      particulars: `${r.source}${r.note ? ` — ${r.note}` : ''}`,
      account_id: r.account_id,
      account_name: accLabel(r.account_id),
      amount: round2(r.amount),
      route: '/balance-sheet',
    });
  }

  // 2. Sales (Cash Received + Due Sales Credit)
  for (const r of salesRes.results) {
    const net = round2(r.net_total);
    const paid = round2(r.paid_amount);
    const unpaid = round2(net - paid);
    if (paid > 0 && inScope(r.account_id)) {
      const extraNote = paid > net ? ` (incl. ৳${round2(paid - net)} prev due)` : unpaid > 0 ? ' (partial)' : '';
      cashInEntries.push({
        id: `sale-${r.id}`,
        date: r.date,
        category: 'Cash Sale',
        ref: `#${r.memo_no}`,
        particulars: `${r.customer_name}${extraNote}`,
        account_id: r.account_id,
        account_name: accLabel(r.account_id),
        amount: paid,
        route: '/sales',
      });
    }
    if (unpaid > 0) {
      dueSalesEntries.push({
        id: `dsale-${r.id}`,
        date: r.date,
        ref: `#${r.memo_no}`,
        party: r.customer_name,
        bill: net,
        paid,
        due: unpaid,
        route: '/sales',
      });
    }
  }

  // 3. Purchases (Cash Paid + Due Purchases Credit)
  for (const r of purRes.results) {
    const bill = round2(r.final_payable);
    const paid = round2(r.paid_amount);
    const unpaid = round2(bill - paid);
    if (paid > 0 && inScope(r.account_id)) {
      const extraNote = paid > bill ? ` (incl. ৳${round2(paid - bill)} prev due)` : unpaid > 0 ? ' (partial)' : '';
      cashOutEntries.push({
        id: `pur-${r.id}`,
        date: r.date,
        category: 'Purchase Paid',
        ref: r.memo_no,
        particulars: `${r.supplier_name}${extraNote}`,
        account_id: r.account_id,
        account_name: accLabel(r.account_id),
        amount: paid,
        route: '/purchases',
      });
    }
    if (unpaid > 0) {
      duePurchasesEntries.push({
        id: `dpur-${r.id}`,
        date: r.date,
        ref: r.memo_no,
        party: r.supplier_name,
        bill,
        paid,
        due: unpaid,
        route: '/purchases',
      });
    }
  }

  // 4. Expenses, Fixed Assets, Security Deposit, Owner Drawings & Owner Capital
  for (const r of expRes.results) {
    if (!inScope(r.account_id) || Number(r.amount) <= 0) continue;
    const part = `${r.category}${r.note ? ` — ${r.note}` : ''}`;
    if (r.accounting_type === 'owner_capital') {
      cashInEntries.push({
        id: `expcap-${r.id}`,
        date: r.date,
        category: 'Capital',
        sub_category: r.category,
        ref: `CAP-${r.id}`,
        particulars: part,
        account_id: r.account_id,
        account_name: accLabel(r.account_id),
        amount: round2(r.amount),
        route: '/expenses',
      });
    } else {
      const cat =
        r.accounting_type === 'fixed_asset'
          ? 'Fixed Asset'
          : r.accounting_type === 'security_deposit'
          ? 'Security Deposit'
          : r.accounting_type === 'owner_drawing'
          ? 'Owner Drawing'
          : 'Operating Expense';
      cashOutEntries.push({
        id: `exp-${r.id}`,
        date: r.date,
        category: cat,
        sub_category: r.category,
        ref: `EXP-${r.id}`,
        particulars: part,
        account_id: r.account_id,
        account_name: accLabel(r.account_id),
        amount: round2(r.amount),
        route: '/expenses',
      });
    }
  }

  // 5. Standalone Party Due Payments (Customer Due Collected / Supplier Due Paid)
  for (const r of payRes.results) {
    if (!inScope(r.account_id) || Number(r.amount) <= 0) continue;
    if (r.party_type === 'customer') {
      cashInEntries.push({
        id: `pay-${r.id}`,
        date: r.date,
        category: 'Due Received',
        ref: r.memo_no || `REC-${r.id}`,
        particulars: `${r.party_name}${r.note ? ` — ${r.note}` : ''}`,
        account_id: r.account_id,
        account_name: accLabel(r.account_id),
        amount: round2(r.amount),
        route: '/customers',
      });
    } else {
      cashOutEntries.push({
        id: `pay-${r.id}`,
        date: r.date,
        category: 'Supplier Due',
        ref: r.memo_no || `PAY-${r.id}`,
        particulars: `${r.party_name}${r.note ? ` — ${r.note}` : ''}`,
        account_id: r.account_id,
        account_name: accLabel(r.account_id),
        amount: round2(r.amount),
        route: '/customers',
      });
    }
  }

  // 6. Returns (Cash Refunds -> Cash Book; Due Adjust -> Credit Note in Due Ledger)
  for (const r of retRes.results) {
    const amt = round2(r.total_amount);
    if (amt <= 0) continue;
    if (r.refund_method === 'cash_refund') {
      if (!inScope(r.account_id)) continue;
      if (r.return_type === 'purchase_return') {
        cashInEntries.push({
          id: `ret-${r.id}`,
          date: r.date,
          category: 'Purchase Return',
          ref: `RET-${r.id}`,
          particulars: `${r.party_name ? r.party_name + ': ' : ''}${r.product_name}`,
          account_id: r.account_id,
          account_name: accLabel(r.account_id),
          amount: amt,
          route: '/returns',
        });
      } else {
        cashOutEntries.push({
          id: `ret-${r.id}`,
          date: r.date,
          category: 'Sale Return',
          ref: `RET-${r.id}`,
          particulars: `${r.party_name ? r.party_name + ': ' : ''}${r.product_name}`,
          account_id: r.account_id,
          account_name: accLabel(r.account_id),
          amount: amt,
          route: '/returns',
        });
      }
    } else {
      // Non-cash Due Adjust Credit Note
      const entry: CreditDueEntry = {
        id: `retc-${r.id}`,
        date: r.date,
        ref: `RET-${r.id}`,
        party: `${r.party_name || 'Return'} (${r.product_name})`,
        bill: amt,
        paid: 0,
        due: -amt,
        is_return_credit: true,
        route: '/returns',
      };
      if (r.return_type === 'sale_return') dueSalesEntries.push(entry);
      else duePurchasesEntries.push(entry);
    }
  }

  // 7. Mobile Services & Transfers
  for (const r of mobRes.results) {
    if (r.tx_type === 'transfer' || r.sub_type === 'transfer') {
      const fromIn = inScope(r.source_account_id);
      const toIn = inScope(r.account_id);
      if (fromIn && !toIn) {
        cashOutEntries.push({
          id: `mtrf-${r.id}`,
          date: r.date,
          category: 'Wallet Transfer',
          ref: `TRF-${r.id}`,
          particulars: `${r.account_name}${r.note ? ` — ${r.note}` : ''}`,
          account_id: r.source_account_id,
          account_name: accLabel(r.source_account_id),
          amount: round2(r.amount),
          route: '/mobile-services',
        });
      } else if (!fromIn && toIn) {
        cashInEntries.push({
          id: `mtrf-${r.id}`,
          date: r.date,
          category: 'Wallet Transfer',
          ref: `TRF-${r.id}`,
          particulars: `${r.account_name}${r.note ? ` — ${r.note}` : ''}`,
          account_id: r.account_id,
          account_name: accLabel(r.account_id),
          amount: round2(r.amount),
          route: '/mobile-services',
        });
      }
      continue;
    }

    if (r.cash_amount > 0 && inScope(r.source_account_id)) {
      if (r.tx_type === 'load') {
        cashOutEntries.push({
          id: `mob-${r.id}`,
          date: r.date,
          category: 'SIM / Wallet Load',
          ref: `LOAD-${r.id}`,
          particulars: `${r.account_name}${r.note ? ` — ${r.note}` : ''}`,
          account_id: r.source_account_id,
          account_name: accLabel(r.source_account_id),
          amount: round2(r.cash_amount),
          route: '/mobile-services',
        });
      } else if (r.tx_type === 'sale') {
        if (r.sub_type === 'cash_out') {
          cashOutEntries.push({
            id: `mob-${r.id}`,
            date: r.date,
            category: 'MFS Cash-Out',
            ref: `MFS-${r.id}`,
            particulars: `${r.account_name} Cash-Out${r.note ? ` — ${r.note}` : ''}`,
            account_id: r.source_account_id,
            account_name: accLabel(r.source_account_id),
            amount: round2(r.cash_amount),
            route: '/mobile-services',
          });
        } else {
          const label = r.sub_type === 'bill_pay' ? 'Bill Pay' : r.sub_type === 'cash_in' ? 'Cash-In' : 'Recharge';
          cashInEntries.push({
            id: `mob-${r.id}`,
            date: r.date,
            category: 'Mobile / MFS',
            ref: `MFS-${r.id}`,
            particulars: `${r.account_name} ${label}${r.note ? ` — ${r.note}` : ''}`,
            account_id: r.source_account_id,
            account_name: accLabel(r.source_account_id),
            amount: round2(r.cash_amount),
            route: '/mobile-services',
          });
        }
      }
    }
  }

  // 8. Recharge Card Buy / Sell
  for (const r of cardRes.results) {
    if (!inScope(r.account_id) || Number(r.paid_amount || 0) <= 0) continue;
    const label = `${r.operator} ${r.card_name} (${r.qty} pcs)`.trim();
    if (r.tx_type === 'sell') {
      cashInEntries.push({
        id: `crd-${r.id}`,
        date: r.date,
        category: 'Card Sale',
        ref: `CRD-${r.id}`,
        particulars: label,
        account_id: r.account_id,
        account_name: accLabel(r.account_id),
        amount: round2(r.paid_amount),
        route: '/mobile-services',
      });
    } else {
      cashOutEntries.push({
        id: `crd-${r.id}`,
        date: r.date,
        category: 'Card Purchase',
        ref: `CRD-${r.id}`,
        particulars: label,
        account_id: r.account_id,
        account_name: accLabel(r.account_id),
        amount: round2(r.paid_amount),
        route: '/mobile-services',
      });
    }
  }

  // 9. Internal Account Transfers (contra)
  for (const r of trRes.results) {
    if (!inScope(r.account_id) || Number(r.amount) <= 0) continue;
    // When viewing "All Cash & Bank", transfers between two Cash/Bank accounts still appear if we check net;
    // Wait: both 'out' and 'in' appear in account_transactions, so if BOTH are in scope, they cancel out to 0!
    // Showing them cleanly on both sides preserves exact running math AND shows contra transfers transparently!
    const entry: CashBookEntry = {
      id: `trf-${r.id}`,
      date: r.date,
      category: 'Account Transfer',
      ref: `TRF-${r.id}`,
      particulars: `${accLabel(r.account_id)}${r.note ? ` — ${r.note}` : ''}`,
      account_id: r.account_id,
      account_name: accLabel(r.account_id),
      amount: round2(r.amount),
      route: '/expenses',
    };
    if (r.direction === 'in') cashInEntries.push(entry);
    else cashOutEntries.push(entry);
  }

  // 10. Cash Count Reconciliations
  for (const r of recRes.results) {
    if (!inScope(r.account_id) || Number(r.difference) === 0) continue;
    const entry: CashBookEntry = {
      id: `rec-${r.id}`,
      date: r.date,
      category: 'Cash Adjustment',
      ref: `ADJ-${r.id}`,
      particulars: r.reason || 'Cash count adjustment',
      account_id: r.account_id,
      account_name: accLabel(r.account_id),
      amount: round2(Math.abs(r.difference)),
      route: '/mobile-services',
    };
    if (r.difference > 0) cashInEntries.push(entry);
    else cashOutEntries.push(entry);
  }

  // 11. Member Deposits, Temporary Funds & Loans (Liabilities — zero impact on P&L)
  for (const r of fundRes.results) {
    if (!inScope(r.account_id) || Number(r.amount) <= 0) continue;
    const part = `${r.holder_name}${r.note ? ` — ${r.note}` : ''}`;
    if (r.direction === 'in') {
      cashInEntries.push({
        id: `fnd-${r.id}`,
        date: r.date,
        category: 'Member Deposit / Loan',
        ref: `FND-${r.id}`,
        particulars: part,
        account_id: r.account_id,
        account_name: accLabel(r.account_id),
        amount: round2(r.amount),
        route: '/balance-sheet',
      });
    } else {
      cashOutEntries.push({
        id: `frt-${r.id}`,
        date: r.date,
        category: 'Deposit / Loan Return',
        ref: `FRT-${r.id}`,
        particulars: part,
        account_id: r.account_id,
        account_name: accLabel(r.account_id),
        amount: round2(r.amount),
        route: '/balance-sheet',
      });
    }
  }

  // 12. Supplier Commissions / Rebates (Cash / Bank / MFS Received)
  for (const r of supCommCashRes.results) {
    if (!inScope(r.account_id) || Number(r.amount) <= 0) continue;
    cashInEntries.push({
      id: `scomm-${r.id}`,
      date: r.date,
      category: 'Supplier Commission',
      ref: `COM-${r.id}`,
      particulars: `${r.title}${r.note ? ` — ${r.note}` : ''}`,
      account_id: r.account_id,
      account_name: accLabel(r.account_id),
      amount: round2(r.amount),
      route: '/customers?tab=suppliers',
    });
  }

  const initialOpening = filterAccId
    ? round2(openingLedger.balances[filterAccId] ?? 0)
    : openingLedger.cash_and_bank_total;

  const expectedClosing = filterAccId
    ? round2(closingLedger.balances[filterAccId] ?? 0)
    : closingLedger.cash_and_bank_total;

  const built = buildCashBookDays({
    from,
    to,
    initialOpeningCash: initialOpening,
    cashInEntries,
    cashOutEntries,
    dueSalesEntries,
    duePurchasesEntries,
    profitEvents: {
      sales: salesRes.results.map((r) => ({
        date: r.date,
        net_total: Number(r.net_total || 0),
        total_profit: Number(r.total_profit || 0),
      })),
      sale_returns: retRes.results
        .filter((r) => r.return_type === 'sale_return' && Number(r.total_amount || 0) > 0)
        .map((r) => ({
          date: r.date,
          total_amount: Number(r.total_amount || 0),
          qty: Number(r.qty || 0),
          unit_cost: Number(r.unit_cost || 0),
        })),
      mfs: mobRes.results
        .filter((r) => Number(r.profit_amount || 0) !== 0)
        .map((r) => ({ date: r.date, profit_amount: Number(r.profit_amount || 0) })),
      cards: cardRes.results
        .filter((r) => r.tx_type === 'sell' && Number(r.profit_amount || 0) !== 0)
        .map((r) => ({ date: r.date, profit_amount: Number(r.profit_amount || 0) })),
      supplier_commissions: supCommEarnedRes.results.map((r) => ({
        date: r.date,
        amount: Number(r.amount || 0),
        title: r.title,
      })),
      expenses: expRes.results.map((r) => ({
        date: r.date,
        category: r.category,
        accounting_type: r.accounting_type,
        amount: Number(r.amount || 0),
      })),
    },
  });

  const cashBankAccounts = closingLedger.accounts
    .filter((a) => a.is_active && (a.type === 'cash' || a.type === 'bank'))
    .map((a) => ({ id: a.id, name: a.name, type: a.type, balance: a.balance }));

  return {
    from,
    to,
    account_id: filterAccId,
    accounts: cashBankAccounts,
    ...built,
    reconciled_with_forward_ledger: Math.abs(built.period_closing_cash - expectedClosing) < 0.01,
  };
}
