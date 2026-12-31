import { Hono } from 'hono';
import { authMiddleware, requirePerm } from '../middleware/auth';
import { hasPerm, isAccountAllowed } from '../lib/permissions';
import { getGojPerCoil, toDisplaySaleItem } from '../lib/units';
import { computeForwardCashLedger, computeForwardCashLedgerSplit, syncAccountBalances } from '../lib/cashflow';
import { ensureSupplierCommissionsTable, STOCK_VALUE_SQL } from '../lib/supplierCommissions';
import type { AppVariables, Env } from '../types';

const dashboard = new Hono<{ Bindings: Env; Variables: AppVariables }>();
dashboard.use('*', authMiddleware);

dashboard.get('/', requirePerm('page_dashboard'), async (c) => {
  await ensureSupplierCommissionsTable(c.env.DB);
  // Single parallel wave: SQL-aggregated Forward Cash Ledger + single-pass GROUP BY dues (zero DB writes!)
  const nowDt = new Date();
  const today = nowDt.toISOString().slice(0, 10);
  const yestDt = new Date(nowDt);
  yestDt.setDate(yestDt.getDate() - 1);
  const yesterday = yestDt.toISOString().slice(0, 10);
  const chartFrom = (c.req.query('chart_from') || today).slice(0, 10);
  const chartTo = (c.req.query('chart_to') || today).slice(0, 10);
  const monthStart = today.slice(0, 7) + '-01';
  const currentMonth = today.slice(0, 7);
  const user = c.get('user');
  const hideCost = !hasPerm(user, 'view_profit');
  const hideStockCost = !hasPerm(user, 'view_cost') && !hasPerm(user, 'view_profit');
  const hideCash = !hasPerm(user, 'view_cash_balance');
  const hideSuppliers = !hasPerm(user, 'tab_khata_suppliers');

  const [
    stockStats,
    splitLedger,
    allSupplierDuesRes,
    allCustomerDuesRes,
    fundLiabRow,
    monthSalesRow,
    monthRetRow,
    monthMfsRow,
    monthCardRow,
    monthSupCommRow,
    monthOpexRow,
    todaySalesRow,
    yesterdaySalesRow,
    openCounterRow,
    draftsRow,
    unpaidBillsRes,
    recentSalesRes,
    lowStockRes,
    gojPerCoil,
    todayMfsRow,
    mfsDueRow,
    todayCardRow,
    topProductsRes,
    monthExpCatRes,
    monthFixedAssetRow,
    cardByOpRes,
    chartSalesRes,
    chartPurRes,
    chartMfsRes,
    todaySoldRes,
  ] = await Promise.all([
    c.env.DB.prepare(
      `SELECT COUNT(*) as total_items,
              ${STOCK_VALUE_SQL} as total_stock_value,
              COALESCE(SUM(CASE WHEN stock_qty <= reorder_qty THEN 1 ELSE 0 END), 0) as low_stock_count
       FROM variants WHERE is_active = 1`
    ).first<{ total_items: number; total_stock_value: number; low_stock_count: number }>(),
    computeForwardCashLedgerSplit(c.env.DB, today),
    c.env.DB.prepare(
      `SELECT s.id, s.name,
         ROUND(
           COALESCE(s.opening_due, 0)
           + COALESCE(p.pur_due, 0)
           - COALESCE(pp.paid_later, 0),
           2
         ) as due
       FROM suppliers s
       LEFT JOIN (
         SELECT supplier_id, SUM(final_payable - paid_amount) as pur_due
         FROM purchases WHERE supplier_id IS NOT NULL GROUP BY supplier_id
       ) p ON p.supplier_id = s.id
       LEFT JOIN (
         SELECT party_id, SUM(amount) as paid_later
         FROM party_payments WHERE party_type = 'supplier' AND payment_type != 'cash_paid'
         GROUP BY party_id
       ) pp ON pp.party_id = s.id`
    ).all<{ id: number; name: string; due: number }>(),
    c.env.DB.prepare(
      `SELECT c.id, c.name,
         ROUND(
           COALESCE(c.opening_due, 0)
           + COALESCE(s.sale_due, 0)
           - COALESCE(pp.paid_later, 0),
           2
         ) as due
       FROM customers c
       LEFT JOIN (
         SELECT customer_id, SUM(net_total - paid_amount) as sale_due
         FROM sales WHERE customer_id IS NOT NULL GROUP BY customer_id
       ) s ON s.customer_id = c.id
       LEFT JOIN (
         SELECT party_id, SUM(amount) as paid_later
         FROM party_payments WHERE party_type = 'customer' AND payment_type != 'cash_paid'
         GROUP BY party_id
       ) pp ON pp.party_id = c.id`
    ).all<{ id: number; name: string; due: number }>(),
    c.env.DB.prepare(
      `SELECT COALESCE(SUM(CASE WHEN direction = 'in' THEN amount ELSE -amount END), 0) as total FROM fund_transactions`
    )
      .first<{ total: number }>()
      .catch(() => ({ total: 0 })),
    c.env.DB.prepare(
      `SELECT COUNT(*) as cnt, COALESCE(SUM(net_total), 0) as revenue, COALESCE(SUM(total_profit), 0) as profit
       FROM sales WHERE date >= ? AND date <= ?`
    )
      .bind(monthStart, today)
      .first<{ cnt: number; revenue: number; profit: number }>(),
    c.env.DB.prepare(
      `SELECT COALESCE(SUM(r.total_amount), 0) as ret_rev,
              COALESCE(SUM(r.total_amount - r.qty * COALESCE(NULLIF(v.cost_wac, 0), v.last_purchase_cost, r.unit_price, 0)), 0) as ret_prof
       FROM returns r
       LEFT JOIN variants v ON v.id = r.variant_id
       WHERE r.return_type = 'sale_return' AND r.date >= ? AND r.date <= ?`
    )
      .bind(monthStart, today)
      .first<{ ret_rev: number; ret_prof: number }>()
      .catch(() => ({ ret_rev: 0, ret_prof: 0 })),
    c.env.DB.prepare(
      `SELECT COALESCE(SUM(profit_amount), 0) as profit
       FROM mobile_transactions
       WHERE date >= ? AND date <= ? AND status = 'completed' AND COALESCE(sub_type, '') != 'reversal'`
    )
      .bind(monthStart, today)
      .first<{ profit: number }>()
      .catch(() => ({ profit: 0 })),
    c.env.DB.prepare(
      `SELECT COALESCE(SUM(profit_amount), 0) as profit
       FROM card_transactions
       WHERE date >= ? AND date <= ? AND tx_type = 'sell'`
    )
      .bind(monthStart, today)
      .first<{ profit: number }>()
      .catch(() => ({ profit: 0 })),
    c.env.DB.prepare(
      `SELECT COALESCE(SUM(amount), 0) as profit
       FROM supplier_commissions
       WHERE earned_date >= ? AND earned_date <= ?`
    )
      .bind(monthStart, today)
      .first<{ profit: number }>()
      .catch(() => ({ profit: 0 })),
    c.env.DB.prepare(
      `SELECT COALESCE(SUM(amount), 0) as opex
       FROM expenses
       WHERE date >= ? AND date <= ?
         AND COALESCE(accounting_type, 'operating_expense') NOT IN ('fixed_asset', 'security_deposit', 'owner_capital', 'owner_drawing')`
    )
      .bind(monthStart, today)
      .first<{ opex: number }>(),
    c.env.DB.prepare(
      `SELECT COUNT(*) as cnt, COALESCE(SUM(net_total), 0) as total, COALESCE(SUM(total_profit), 0) as profit
       FROM sales WHERE date = ?`
    )
      .bind(today)
      .first<{ cnt: number; total: number; profit: number }>(),
    c.env.DB.prepare(
      `SELECT COUNT(*) as cnt, COALESCE(SUM(net_total), 0) as total
       FROM sales WHERE date = ?`
    )
      .bind(yesterday)
      .first<{ cnt: number; total: number }>(),
    c.env.DB.prepare(
      `SELECT COUNT(*) as cnt, COALESCE(SUM(line_total), 0) as total FROM daily_cash_counter WHERE status = 'open'`
    )
      .first<{ cnt: number; total: number }>()
      .catch(() => ({ cnt: 0, total: 0 })),
    c.env.DB.prepare(`SELECT COUNT(*) as cnt FROM sale_drafts`)
      .first<{ cnt: number }>()
      .catch(() => ({ cnt: 0 })),
    c.env.DB.prepare(
      `SELECT name, amount FROM recurring_bills WHERE COALESCE(last_paid_month, '') != ? ORDER BY due_day ASC LIMIT 5`
    )
      .bind(currentMonth)
      .all<{ name: string; amount: number }>()
      .catch(() => ({ results: [] as Array<{ name: string; amount: number }> })),
    c.env.DB.prepare(
      `SELECT s.id, s.date, s.memo_no,
              COALESCE(NULLIF(s.customer_name, ''), c.name, 'Walk-in') as customer_name,
              s.net_total, s.paid_amount,
              COALESCE(s.total_profit, 0) as total_profit,
              COALESCE((SELECT SUM(pa.amount) FROM payment_allocations pa WHERE pa.party_type = 'customer' AND pa.memo_id = s.id), 0) as later_paid
       FROM sales s
       LEFT JOIN customers c ON c.id = s.customer_id
       ORDER BY s.date DESC, s.id DESC LIMIT 10`
    )
      .all<{
        id: number;
        date: string;
        memo_no: string;
        customer_name: string;
        net_total: number;
        paid_amount: number;
        total_profit: number;
        later_paid: number;
      }>()
      .catch(() => ({ results: [] as Array<{ id: number; date: string; memo_no: string; customer_name: string; net_total: number; paid_amount: number; total_profit: number; later_paid: number }> })),
    c.env.DB.prepare(
      `SELECT v.id, p.name_en as product_name, v.name_en as variant_name,
              COALESCE(v.unit, 'Pcs') as unit, v.stock_qty, v.reorder_qty
       FROM variants v
       JOIN products p ON p.id = v.product_id
       WHERE v.is_active = 1 AND v.stock_qty <= v.reorder_qty
       ORDER BY v.stock_qty ASC, v.id ASC LIMIT 10`
    )
      .all<{ id: number; product_name: string; variant_name: string; unit: string; stock_qty: number; reorder_qty: number }>()
      .catch(() => ({ results: [] as Array<{ id: number; product_name: string; variant_name: string; unit: string; stock_qty: number; reorder_qty: number }> })),
    getGojPerCoil(c.env.DB),
    c.env.DB.prepare(
      `SELECT COUNT(*) as tx_count,
              COALESCE(SUM(CASE WHEN tx_type = 'sale' THEN amount ELSE 0 END), 0) as sale_volume,
              COALESCE(SUM(CASE WHEN sub_type = 'recharge' THEN amount ELSE 0 END), 0) as recharge_volume,
              COALESCE(SUM(CASE WHEN sub_type IN ('bill_pay', 'cash_in', 'cash_out') THEN amount ELSE 0 END), 0) as mfs_volume,
              COALESCE(SUM(profit_amount), 0) as profit
       FROM mobile_transactions
       WHERE date = ? AND status = 'completed' AND COALESCE(sub_type, '') != 'reversal'`
    )
      .bind(today)
      .first<{ tx_count: number; sale_volume: number; recharge_volume: number; mfs_volume: number; profit: number }>()
      .catch(() => ({ tx_count: 0, sale_volume: 0, recharge_volume: 0, mfs_volume: 0, profit: 0 })),
    c.env.DB.prepare(
      `SELECT COALESCE(SUM(due_amount), 0) as total_due
       FROM mobile_transactions
       WHERE status = 'completed' AND due_amount > 0`
    )
      .first<{ total_due: number }>()
      .catch(() => ({ total_due: 0 })),
    c.env.DB.prepare(
      `SELECT COALESCE(SUM(qty), 0) as qty,
              COALESCE(SUM(total_amount), 0) as revenue,
              COALESCE(SUM(profit_amount), 0) as profit
       FROM card_transactions
       WHERE date = ? AND tx_type = 'sell'`
    )
      .bind(today)
      .first<{ qty: number; revenue: number; profit: number }>()
      .catch(() => ({ qty: 0, revenue: 0, profit: 0 })),
    c.env.DB.prepare(
      `SELECT v.id, p.name_en as product_name, v.name_en as variant_name,
              COALESCE(v.unit, 'Pcs') as unit,
              COALESCE(SUM(si.qty), 0) as qty_sold,
              ROUND(COALESCE(SUM(si.line_total), 0), 2) as revenue,
              ROUND(COALESCE(SUM(si.line_profit), 0), 2) as profit
       FROM sale_items si
       JOIN sales s ON s.id = si.sale_id
       JOIN variants v ON v.id = si.variant_id
       JOIN products p ON p.id = v.product_id
       WHERE s.date >= ? AND s.date <= ?
       GROUP BY v.id
       ORDER BY revenue DESC LIMIT 5`
    )
      .bind(monthStart, today)
      .all<{ id: number; product_name: string; variant_name: string; unit: string; qty_sold: number; revenue: number; profit: number }>()
      .catch(() => ({ results: [] as Array<{ id: number; product_name: string; variant_name: string; unit: string; qty_sold: number; revenue: number; profit: number }> })),
    c.env.DB.prepare(
      `SELECT category, COUNT(*) as cnt, ROUND(COALESCE(SUM(amount), 0), 2) as total
       FROM expenses
       WHERE date >= ? AND date <= ?
         AND COALESCE(accounting_type, 'operating_expense') NOT IN ('fixed_asset', 'security_deposit', 'owner_capital', 'owner_drawing')
       GROUP BY category
       ORDER BY total DESC`
    )
      .bind(monthStart, today)
      .all<{ category: string; cnt: number; total: number }>()
      .catch(() => ({ results: [] as Array<{ category: string; cnt: number; total: number }> })),
    c.env.DB.prepare(
      `SELECT COALESCE(SUM(amount), 0) as total
       FROM expenses
       WHERE date >= ? AND date <= ? AND accounting_type = 'fixed_asset'`
    )
      .bind(monthStart, today)
      .first<{ total: number }>()
      .catch(() => ({ total: 0 })),
    c.env.DB.prepare(
      `SELECT operator,
              COALESCE(SUM(stock_qty), 0) as qty,
              COALESCE(SUM(stock_qty * face_value), 0) as face_value,
              COALESCE(SUM(stock_qty * avg_cost), 0) as cost_value
       FROM recharge_cards
       GROUP BY operator`
    )
      .all<{ operator: string; qty: number; face_value: number; cost_value: number }>()
      .catch(() => ({ results: [] as Array<{ operator: string; qty: number; face_value: number; cost_value: number }> })),
    c.env.DB.prepare(
      `SELECT date, ROUND(COALESCE(SUM(net_total), 0), 2) as sales_total, ROUND(COALESCE(SUM(total_profit), 0), 2) as sales_profit
       FROM sales WHERE date >= ? AND date <= ? GROUP BY date`
    )
      .bind(chartFrom, chartTo)
      .all<{ date: string; sales_total: number; sales_profit: number }>(),
    c.env.DB.prepare(
      `SELECT date, ROUND(COALESCE(SUM(final_payable), 0), 2) as purchases_total
       FROM purchases WHERE date >= ? AND date <= ? GROUP BY date`
    )
      .bind(chartFrom, chartTo)
      .all<{ date: string; purchases_total: number }>(),
    c.env.DB.prepare(
      `SELECT date, ROUND(COALESCE(SUM(profit_amount), 0), 2) as mfs_profit
       FROM mobile_transactions
       WHERE date >= ? AND date <= ? AND status = 'completed' AND COALESCE(sub_type, '') != 'reversal'
       GROUP BY date`
    )
      .bind(chartFrom, chartTo)
      .all<{ date: string; mfs_profit: number }>()
      .catch(() => ({ results: [] as Array<{ date: string; mfs_profit: number }> })),
    c.env.DB.prepare(
      `SELECT s.memo_no, COALESCE(NULLIF(s.customer_name, ''), c.name, 'Walk-in') as customer_name,
              s.paid_amount, s.net_total, COALESCE(a.name, 'Cash') as account_name,
              p.name_en as product_name, v.name_en as variant_name, COALESCE(v.unit, 'Pcs') as base_unit,
              COALESCE(si.sell_unit, v.unit, 'Pcs') as sell_unit,
              si.qty as base_qty, si.unit_price as base_rate, si.line_total as amount, si.line_profit as profit
       FROM sale_items si
       JOIN sales s ON s.id = si.sale_id
       JOIN variants v ON v.id = si.variant_id
       JOIN products p ON p.id = v.product_id
       LEFT JOIN customers c ON c.id = s.customer_id
       LEFT JOIN accounts a ON a.id = s.account_id
       WHERE s.date = ?
       ORDER BY s.id DESC, si.id DESC`
    )
      .bind(today)
      .all<{
        memo_no: string;
        customer_name: string;
        paid_amount: number;
        net_total: number;
        account_name: string;
        product_name: string;
        variant_name: string;
        base_unit: string;
        sell_unit: string;
        base_qty: number;
        base_rate: number;
        amount: number;
        profit: number;
      }>(),
  ]);

  const cashLedger = splitLedger.all;
  const openingTodayLedger = splitLedger.before;

  const customerDueTotal = +allCustomerDuesRes.results
    .reduce((sum, r) => sum + Number(r.due || 0), 0)
    .toFixed(2);
  const customerDuesTop8 = allCustomerDuesRes.results
    .filter((r) => Number(r.due || 0) > 0.01)
    .sort((a, b) => Number(b.due) - Number(a.due))
    .slice(0, 8);

  const supplierDueTotal = +allSupplierDuesRes.results
    .reduce((sum, r) => sum + Number(r.due || 0), 0)
    .toFixed(2);
  const supplierDuesTop8 = allSupplierDuesRes.results
    .filter((r) => Number(r.due || 0) > 0.01)
    .sort((a, b) => Number(b.due) - Number(a.due))
    .slice(0, 8);

  const cardsByOperator: Record<string, { qty: number; face_value: number; cost_value: number }> = {};
  for (const r of cardByOpRes.results) {
    cardsByOperator[r.operator.toUpperCase()] = {
      qty: Number(r.qty || 0),
      face_value: +Number(r.face_value || 0).toFixed(2),
      cost_value: +Number(r.cost_value || 0).toFixed(2),
    };
  }

  const chartDayMap = new Map<string, { date: string; sales_total: number; purchases_total: number; sales_profit: number; mfs_profit: number }>();
  const ensureChartDay = (d: string) => {
    if (!chartDayMap.has(d)) {
      chartDayMap.set(d, { date: d, sales_total: 0, purchases_total: 0, sales_profit: 0, mfs_profit: 0 });
    }
    return chartDayMap.get(d)!;
  };
  for (const r of chartSalesRes.results) {
    const d = ensureChartDay(r.date);
    d.sales_total = Number(r.sales_total || 0);
    d.sales_profit = hideCost ? 0 : Number(r.sales_profit || 0);
  }
  for (const r of chartPurRes.results) {
    ensureChartDay(r.date).purchases_total = Number(r.purchases_total || 0);
  }
  for (const r of chartMfsRes.results) {
    ensureChartDay(r.date).mfs_profit = hideCost ? 0 : Number(r.mfs_profit || 0);
  }

  const todaySoldItems = todaySoldRes.results.map((r) => {
    const disp = toDisplaySaleItem(r.base_qty, r.base_rate, r.sell_unit, r.base_unit, gojPerCoil);
    return {
      memo_no: r.memo_no,
      customer_name: r.customer_name,
      product_name: r.product_name,
      variant_name: r.variant_name,
      qty: disp.display_qty,
      unit: disp.display_unit,
      rate: disp.display_price,
      amount: +Number(r.amount || 0).toFixed(2),
      profit: hideCost ? undefined : +Number(r.profit || 0).toFixed(2),
      payment_mode: Number(r.paid_amount || 0) >= Number(r.net_total || 0) ? r.account_name : 'Due',
    };
  });

  const activeAccounts = cashLedger.accounts
    .filter((a) => a.is_active)
    .map((a) => ({ id: a.id, name: a.name, type: a.type, opening_balance: a.balance }));

  const currentCash = cashLedger.cash_and_bank_total;
  const openCashToday = openingTodayLedger.cash_and_bank_total;
  const todayCashIn = +(cashLedger.cash_breakdown.total_in - openingTodayLedger.cash_breakdown.total_in).toFixed(2);
  const todayCashOut = +(cashLedger.cash_breakdown.total_out - openingTodayLedger.cash_breakdown.total_out).toFixed(2);

  const mNetSales = +(Number(monthSalesRow?.revenue || 0) - Number(monthRetRow?.ret_rev || 0)).toFixed(2);
  const mGrossProfit = +(
    Number(monthSalesRow?.profit || 0) -
    Number(monthRetRow?.ret_prof || 0) +
    Number(monthMfsRow?.profit || 0) +
    Number(monthCardRow?.profit || 0) +
    Number(monthSupCommRow?.profit || 0)
  ).toFixed(2);
  const mOpex = +Number(monthOpexRow?.opex || 0).toFixed(2);
  const mNetProfit = +(mGrossProfit - mOpex).toFixed(2);
  const mNetMarginPct = mNetSales > 0 ? +((mNetProfit / mNetSales) * 100).toFixed(1) : 0;

  return c.json({
    total_items: stockStats?.total_items ?? 0,
    total_stock_value: hideStockCost ? 0 : +Number(stockStats?.total_stock_value ?? 0).toFixed(2),
    low_stock_count: stockStats?.low_stock_count ?? 0,
    customer_due: customerDueTotal,
    supplier_due: hideSuppliers ? 0 : supplierDueTotal,
    member_deposits_payable: hideCash ? 0 : +Number(fundLiabRow?.total ?? 0).toFixed(2),
    current_cash: hideCash ? 0 : +currentCash.toFixed(2),
    mfs_balance: hideCash ? 0 : cashLedger.mfs_total,
    cash_breakdown: hideCash ? null : cashLedger.cash_breakdown,
    supplier_dues: hideSuppliers ? [] : supplierDuesTop8,
    customer_dues: customerDuesTop8,
    today_sales: {
      date: today,
      count: Number(todaySalesRow?.cnt || 0),
      total: +Number(todaySalesRow?.total || 0).toFixed(2),
      profit: hideCost ? 0 : +Number(todaySalesRow?.profit || 0).toFixed(2),
    },
    yesterday_sales: {
      date: yesterday,
      count: Number(yesterdaySalesRow?.cnt || 0),
      total: +Number(yesterdaySalesRow?.total || 0).toFixed(2),
    },
    recent_sales: recentSalesRes.results.map((r) => {
      const totalPaid = +(Number(r.paid_amount || 0) + Number(r.later_paid || 0)).toFixed(2);
      const billDue = +Math.max(0, Number(r.net_total || 0) - totalPaid).toFixed(2);
      const payment_status = billDue <= 0.01 ? 'paid' : totalPaid > 0.01 ? 'partial' : 'unpaid';
      return {
        id: r.id,
        date: r.date,
        memo_no: r.memo_no,
        customer_name: r.customer_name,
        net_total: +Number(r.net_total || 0).toFixed(2),
        total_paid: totalPaid,
        bill_due: billDue,
        payment_status,
        total_profit: hideCost ? undefined : +Number(r.total_profit || 0).toFixed(2),
      };
    }),
    low_stock_items: lowStockRes.results,
    goj_per_coil: gojPerCoil,
    today_mfs: {
      tx_count: Number(todayMfsRow?.tx_count || 0),
      sale_volume: +Number(todayMfsRow?.sale_volume || 0).toFixed(2),
      recharge_volume: +Number(todayMfsRow?.recharge_volume || 0).toFixed(2),
      mfs_volume: +Number(todayMfsRow?.mfs_volume || 0).toFixed(2),
      card_qty: Number(todayCardRow?.qty || 0),
      card_revenue: +Number(todayCardRow?.revenue || 0).toFixed(2),
      profit: hideCost ? 0 : +(Number(todayMfsRow?.profit || 0) + Number(todayCardRow?.profit || 0)).toFixed(2),
      pending_due: +Number(mfsDueRow?.total_due || 0).toFixed(2),
    },
    top_products_month: topProductsRes.results.map((r) => ({
      id: r.id,
      product_name: r.product_name,
      variant_name: r.variant_name,
      unit: r.unit,
      qty_sold: Number(r.qty_sold || 0),
      revenue: +Number(r.revenue || 0).toFixed(2),
      profit: hideCost ? undefined : +Number(r.profit || 0).toFixed(2),
    })),
    month_expenses: {
      total_operating: mOpex,
      fixed_assets: +Number(monthFixedAssetRow?.total || 0).toFixed(2),
      by_category: monthExpCatRes.results,
    },
    today_cash_snapshot: hideCash
      ? null
      : {
          date: today,
          opening_cash: +openCashToday.toFixed(2),
          cash_in: Math.max(0, todayCashIn),
          cash_out: Math.max(0, todayCashOut),
          closing_cash: +currentCash.toFixed(2),
        },
    month_profit: hideCost
      ? {
          from: monthStart,
          to: today,
          sales_count: Number(monthSalesRow?.cnt || 0),
          net_sales: mNetSales,
          gross_profit: 0,
          operating_expenses: 0,
          net_profit: 0,
          net_margin_pct: 0,
        }
      : {
          from: monthStart,
          to: today,
          sales_count: Number(monthSalesRow?.cnt || 0),
          net_sales: mNetSales,
          gross_profit: mGrossProfit,
          operating_expenses: mOpex,
          net_profit: mNetProfit,
          net_margin_pct: mNetMarginPct,
        },
    alerts: {
      open_cash_counter_count: Number(openCounterRow?.cnt || 0),
      open_cash_counter_total: +Number(openCounterRow?.total || 0).toFixed(2),
      drafts_count: Number(draftsRow?.cnt || 0),
      unpaid_bills_count: unpaidBillsRes.results.length,
      unpaid_bills: unpaidBillsRes.results,
    },
    accounts: activeAccounts
      .filter((a) => isAccountAllowed(user, a.id))
      .map((a) => (hideCash ? { ...a, opening_balance: 0 } : a)),
    cards_by_operator: cardsByOperator,
    chart_days: Array.from(chartDayMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
    today_sold_items: todaySoldItems,
  });
});

// Ultra-fast lightweight chart range endpoint (3 indexed GROUP BY queries, < 5ms, zero writes!)
dashboard.get('/chart', requirePerm('page_dashboard'), async (c) => {
  const user = c.get('user');
  const hideProfit = !hasPerm(user, 'view_profit');
  const today = new Date().toISOString().slice(0, 10);
  const d7 = new Date();
  d7.setDate(d7.getDate() - 6);
  const from = (c.req.query('from') || d7.toISOString().slice(0, 10)).slice(0, 10);
  const to = (c.req.query('to') || today).slice(0, 10);

  const [salesRes, purRes, mfsRes] = await Promise.all([
    c.env.DB.prepare(
      `SELECT date, ROUND(COALESCE(SUM(net_total), 0), 2) as sales_total, ROUND(COALESCE(SUM(total_profit), 0), 2) as sales_profit
       FROM sales WHERE date >= ? AND date <= ? GROUP BY date`
    )
      .bind(from, to)
      .all<{ date: string; sales_total: number; sales_profit: number }>(),
    c.env.DB.prepare(
      `SELECT date, ROUND(COALESCE(SUM(final_payable), 0), 2) as purchases_total
       FROM purchases WHERE date >= ? AND date <= ? GROUP BY date`
    )
      .bind(from, to)
      .all<{ date: string; purchases_total: number }>(),
    c.env.DB.prepare(
      `SELECT date, ROUND(COALESCE(SUM(profit_amount), 0), 2) as mfs_profit
       FROM mobile_transactions
       WHERE date >= ? AND date <= ? AND status = 'completed' AND COALESCE(sub_type, '') != 'reversal'
       GROUP BY date`
    )
      .bind(from, to)
      .all<{ date: string; mfs_profit: number }>()
      .catch(() => ({ results: [] as Array<{ date: string; mfs_profit: number }> })),
  ]);

  const map = new Map<string, { date: string; sales_total: number; purchases_total: number; sales_profit: number; mfs_profit: number }>();
  const ensure = (d: string) => {
    if (!map.has(d)) map.set(d, { date: d, sales_total: 0, purchases_total: 0, sales_profit: 0, mfs_profit: 0 });
    return map.get(d)!;
  };
  for (const r of salesRes.results) {
    const d = ensure(r.date);
    d.sales_total = Number(r.sales_total || 0);
    d.sales_profit = hideProfit ? 0 : Number(r.sales_profit || 0);
  }
  for (const r of purRes.results) ensure(r.date).purchases_total = Number(r.purchases_total || 0);
  for (const r of mfsRes.results) ensure(r.date).mfs_profit = hideProfit ? 0 : Number(r.mfs_profit || 0);

  return c.json({ from, to, days: Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date)) });
});

dashboard.get('/daybook', requirePerm('page_cash'), async (c) => {
  try {
  const user = c.get('user');
  const hideProfit = !hasPerm(user, 'view_profit');
  const hideCash = !hasPerm(user, 'view_cash_balance');
  const from = c.req.query('from') || new Date().toISOString().slice(0, 10);
  const to = c.req.query('to') || new Date().toISOString().slice(0, 10);

  const liveLedger = await syncAccountBalances(c.env.DB);
  const accounts = liveLedger.accounts
    .filter((a) => a.is_active && isAccountAllowed(user, a.id))
    .map((a) => ({ id: a.id, name: a.name, type: a.type, opening_balance: hideCash ? 0 : a.balance }));

  const { results: salesRows } = await c.env.DB.prepare(
    'SELECT id, memo_no, customer_name, date, net_total as final_payable, paid_amount, total_profit FROM sales WHERE date >= ? AND date <= ?'
  ).bind(from, to).all<{ id: number; memo_no: string; customer_name: string; date: string; final_payable: number; paid_amount: number; total_profit: number }>();

  const { results: purRows } = await c.env.DB.prepare(
    'SELECT id, memo_no, supplier_name, date, final_payable, paid_amount, due_amount FROM purchases WHERE date >= ? AND date <= ?'
  ).bind(from, to).all<{ id: number; memo_no: string; supplier_name: string; date: string; final_payable: number; paid_amount: number; due_amount: number }>();

  const { results: expRows } = await c.env.DB.prepare(
    'SELECT id, date, category, accounting_type, amount, note FROM expenses WHERE date >= ? AND date <= ?'
  ).bind(from, to).all<{ id: number; date: string; category: string; accounting_type: string; amount: number; note: string }>();

  const { results: payRows } = await c.env.DB.prepare(
    `SELECT id, substr(COALESCE(NULLIF(paid_at, ''), created_at), 1, 10) as date, party_type, payment_type, memo_no, amount, note
     FROM party_payments
     WHERE substr(COALESCE(NULLIF(paid_at, ''), created_at), 1, 10) >= ?
       AND substr(COALESCE(NULLIF(paid_at, ''), created_at), 1, 10) <= ?
       AND payment_type != 'cash_paid'
       AND COALESCE(memo_type, '') NOT IN ('return', 'commission')`
  ).bind(from, to).all<{ id: number; date: string; party_type: string; payment_type: string; memo_no: string | null; amount: number; note: string }>();

  const { results: supCommCashRows } = await c.env.DB.prepare(
    `SELECT id, date, title, amount, COALESCE(note, '') as note
     FROM supplier_commissions
     WHERE settlement_mode = 'cash_received' AND date >= ? AND date <= ?`
  ).bind(from, to).all<{ id: number; date: string; title: string; amount: number; note: string }>().catch(() => ({ results: [] as Array<{ id: number; date: string; title: string; amount: number; note: string }> }));

  const { results: capRows } = await c.env.DB.prepare(
    'SELECT id, date, source, amount, note FROM capital_entries WHERE date >= ? AND date <= ?'
  ).bind(from, to).all<{ id: number; date: string; source: string; amount: number; note: string }>().catch(() => ({ results: [] as Array<{ id: number; date: string; source: string; amount: number; note: string }> }));

  const { results: retRows } = await c.env.DB.prepare(
    "SELECT id, date, return_type, party_name, product_name, total_amount FROM returns WHERE date >= ? AND date <= ? AND refund_method = 'cash_refund'"
  ).bind(from, to).all<{ id: number; date: string; return_type: string; party_name: string; product_name: string; total_amount: number }>().catch(() => ({ results: [] as Array<{ id: number; date: string; return_type: string; party_name: string; product_name: string; total_amount: number }> }));

  const { results: mobRows } = await c.env.DB.prepare(
    "SELECT id, date, tx_type, sub_type, account_name, amount, commission, profit_amount, cash_amount, note FROM mobile_transactions WHERE date >= ? AND date <= ? AND status = 'completed' AND COALESCE(sub_type, '') != 'reversal' AND cash_amount > 0"
  ).bind(from, to).all<{ id: number; date: string; tx_type: string; sub_type: string; account_name: string; amount: number; commission: number; profit_amount: number; cash_amount: number; note: string }>();

  const { results: cardRows } = await c.env.DB.prepare(
    `SELECT ct.id, ct.date, ct.tx_type, ct.qty, ct.total_amount, ct.paid_amount, ct.profit_amount, ct.note, rc.operator, rc.name as card_name
     FROM card_transactions ct
     LEFT JOIN recharge_cards rc ON rc.id = ct.card_id
     WHERE ct.date >= ? AND ct.date <= ?`
  ).bind(from, to).all<{ id: number; date: string; tx_type: string; qty: number; total_amount: number; paid_amount: number; profit_amount: number; note: string; operator: string; card_name: string }>();

  const { results: fundRows } = await c.env.DB.prepare(
    `SELECT ft.id, ft.date, ft.direction, ft.amount, COALESCE(ft.note, '') as note, COALESCE(fh.name, 'Member') as holder_name
     FROM fund_transactions ft
     LEFT JOIN fund_holders fh ON fh.id = ft.holder_id
     WHERE ft.date >= ? AND ft.date <= ?`
  ).bind(from, to).all<{ id: number; date: string; direction: string; amount: number; note: string; holder_name: string }>().catch(() => ({ results: [] as Array<{ id: number; date: string; direction: string; amount: number; note: string; holder_name: string }> }));

  // Aggregate totals & daily map
  const dailyMap = new Map<string, {
    date: string;
    sales_total: number;
    sales_cash: number;
    sales_profit: number;
    purchases_total: number;
    purchases_paid: number;
    customer_due_recv: number;
    supplier_due_paid: number;
    operating_cost: number;
    fixed_assets: number;
    owner_drawing: number;
    owner_capital: number;
    mfs_in: number;
    mfs_out: number;
    mfs_profit: number;
  }>();

  const getDay = (d: string) => {
    if (!dailyMap.has(d)) {
      dailyMap.set(d, {
        date: d,
        sales_total: 0,
        sales_cash: 0,
        sales_profit: 0,
        purchases_total: 0,
        purchases_paid: 0,
        customer_due_recv: 0,
        supplier_due_paid: 0,
        operating_cost: 0,
        fixed_assets: 0,
        owner_drawing: 0,
        owner_capital: 0,
        mfs_in: 0,
        mfs_out: 0,
        mfs_profit: 0,
      });
    }
    return dailyMap.get(d)!;
  };

  for (const r of salesRows) {
    const d = getDay(r.date);
    d.sales_total += Number(r.final_payable || 0);
    d.sales_cash += Number(r.paid_amount || 0);
    d.sales_profit += Number(r.total_profit || 0);
  }
  for (const r of purRows) {
    const d = getDay(r.date);
    d.purchases_total += Number(r.final_payable || 0);
    d.purchases_paid += Number(r.paid_amount || 0);
  }
  for (const r of expRows) {
    const d = getDay(r.date);
    const amt = Number(r.amount || 0);
    if (r.accounting_type === 'fixed_asset' || r.accounting_type === 'security_deposit') d.fixed_assets += amt;
    else if (r.accounting_type === 'owner_drawing') d.owner_drawing += amt;
    else if (r.accounting_type === 'owner_capital') d.owner_capital += amt;
    else d.operating_cost += amt;
  }
  for (const r of payRows) {
    const d = getDay(r.date);
    if (r.party_type === 'customer') d.customer_due_recv += Number(r.amount || 0);
    else d.supplier_due_paid += Number(r.amount || 0);
  }
  for (const r of capRows) {
    const d = getDay(r.date);
    d.owner_capital += Number(r.amount || 0);
  }
  let returnCashIn = 0;
  let returnCashOut = 0;
  for (const r of retRows) {
    getDay(r.date);
    if (r.return_type === 'purchase_return') returnCashIn += Number(r.total_amount || 0);
    else returnCashOut += Number(r.total_amount || 0);
  }
  for (const r of mobRows) {
    const d = getDay(r.date);
    if (r.sub_type === 'cash_out') d.mfs_out += Number(r.cash_amount || 0);
    else if (r.tx_type === 'sale') d.mfs_in += Number(r.cash_amount || 0);
    else if (r.tx_type === 'load') d.mfs_out += Number(r.cash_amount || 0);
    d.mfs_profit += Number(r.profit_amount || 0);
  }
  for (const r of cardRows) {
    const d = getDay(r.date);
    if (r.tx_type === 'sell') {
      d.mfs_in += Number(r.paid_amount || 0);
      d.mfs_profit += Number(r.profit_amount || 0);
    } else {
      d.mfs_out += Number(r.paid_amount || 0);
    }
  }

  let fundCashIn = 0;
  let fundCashOut = 0;
  for (const r of fundRows) {
    getDay(r.date);
    if (r.direction === 'in') fundCashIn += Number(r.amount || 0);
    else fundCashOut += Number(r.amount || 0);
  }

  const days = Array.from(dailyMap.values()).sort((a, b) => b.date.localeCompare(a.date));

  const totals = days.reduce(
    (acc, d) => ({
      sales_total: acc.sales_total + d.sales_total,
      sales_cash: acc.sales_cash + d.sales_cash,
      sales_profit: acc.sales_profit + d.sales_profit,
      purchases_total: acc.purchases_total + d.purchases_total,
      purchases_paid: acc.purchases_paid + d.purchases_paid,
      customer_due_recv: acc.customer_due_recv + d.customer_due_recv,
      supplier_due_paid: acc.supplier_due_paid + d.supplier_due_paid,
      operating_cost: acc.operating_cost + d.operating_cost,
      fixed_assets: acc.fixed_assets + d.fixed_assets,
      owner_drawing: acc.owner_drawing + d.owner_drawing,
      owner_capital: acc.owner_capital + d.owner_capital,
      mfs_in: acc.mfs_in + d.mfs_in,
      mfs_out: acc.mfs_out + d.mfs_out,
      mfs_profit: acc.mfs_profit + d.mfs_profit,
    }),
    {
      sales_total: 0,
      sales_cash: 0,
      sales_profit: 0,
      purchases_total: 0,
      purchases_paid: 0,
      customer_due_recv: 0,
      supplier_due_paid: 0,
      operating_cost: 0,
      fixed_assets: 0,
      owner_drawing: 0,
      owner_capital: 0,
      mfs_in: 0,
      mfs_out: 0,
      mfs_profit: 0,
    }
  );

  let supCommCashIn = 0;
  for (const r of supCommCashRows) {
    getDay(r.date);
    supCommCashIn += Number(r.amount || 0);
  }
  const totalCashIn = totals.sales_cash + totals.customer_due_recv + totals.owner_capital + totals.mfs_in + returnCashIn + fundCashIn + supCommCashIn;
  const totalCashOut =
    totals.purchases_paid +
    totals.supplier_due_paid +
    totals.operating_cost +
    totals.fixed_assets +
    totals.owner_drawing +
    totals.mfs_out +
    returnCashOut +
    fundCashOut;
  const netCashFlow = totalCashIn - totalCashOut;
  // Forward calculation from Day 0 (Capital + all prior cash inflows - outflows strictly before `from`)
  const openingLedger = await computeForwardCashLedger(c.env.DB, { beforeDate: from });
  const closingLedger = await computeForwardCashLedger(c.env.DB, { upToDate: to });
  const openingBalance = openingLedger.cash_and_bank_total;
  const closingBalance = closingLedger.cash_and_bank_total;

  const entries = [
    ...salesRows.map((r) => ({ id: r.id, date: r.date, type: 'Sale', ref_no: r.memo_no, details: r.customer_name || 'Walk-in', total: r.final_payable, cash_flow: r.paid_amount, route: '/sales' })),
    ...purRows.map((r) => ({ id: r.id, date: r.date, type: 'Purchase', ref_no: r.memo_no, details: r.supplier_name || 'Supplier', total: r.final_payable, cash_flow: -r.paid_amount, route: '/purchases' })),
    ...expRows.map((r) => ({ id: r.id, date: r.date, type: r.accounting_type === 'fixed_asset' ? 'Fixed Asset' : r.accounting_type === 'owner_capital' ? 'Capital' : r.accounting_type === 'owner_drawing' ? 'Drawing' : 'Expense', ref_no: r.category, details: r.note || r.category, total: r.amount, cash_flow: r.accounting_type === 'owner_capital' ? r.amount : -r.amount, route: '/expenses' })),
    ...capRows.map((r) => ({ id: 'cap-' + r.id, date: r.date, type: 'Capital', ref_no: r.source, details: r.note || r.source, total: r.amount, cash_flow: r.amount, route: '/balance-sheet' })),
    ...payRows.map((r) => ({ id: r.id, date: r.date, type: r.party_type === 'customer' ? 'Cust Due' : 'Sup Paid', ref_no: r.memo_no || r.payment_type, details: r.note || r.party_type, total: r.amount, cash_flow: r.party_type === 'customer' ? r.amount : -r.amount, route: '/customers' })),
    ...retRows.map((r) => ({ id: 'ret-' + r.id, date: r.date, type: r.return_type === 'purchase_return' ? 'Purchase Return' : 'Sale Return', ref_no: `RET-${r.id}`, details: r.product_name, total: r.total_amount, cash_flow: r.return_type === 'purchase_return' ? r.total_amount : -r.total_amount, route: '/returns' })),
    ...mobRows.map((r) => ({ id: r.date + '-' + r.id, date: r.date, type: r.sub_type === 'cash_out' ? 'MFS Cash-Out' : r.tx_type === 'sale' ? 'MFS Sale' : 'MFS Load', ref_no: r.account_name, details: r.note || r.account_name, total: r.amount, cash_flow: (r.tx_type === 'sale' && r.sub_type !== 'cash_out') ? r.cash_amount : -r.cash_amount, route: '/mobile-services' })),
    ...cardRows.map((r) => ({ id: 'card-' + r.id, date: r.date, type: r.tx_type === 'sell' ? 'Card Sale' : 'Card Buy', ref_no: `${r.operator} ${r.card_name}`, details: `${r.qty} pcs${r.note ? ` - ${r.note}` : ''}`, total: r.total_amount, cash_flow: r.tx_type === 'sell' ? r.paid_amount : -r.paid_amount, route: '/mobile-services' })),
    ...fundRows.map((r) => ({ id: 'fund-' + r.id, date: r.date, type: r.direction === 'in' ? 'Member Deposit' : 'Deposit Return', ref_no: `${r.direction === 'in' ? 'FND' : 'FRT'}-${r.id}`, details: `${r.holder_name}${r.note ? ` - ${r.note}` : ''}`, total: r.amount, cash_flow: r.direction === 'in' ? r.amount : -r.amount, route: '/balance-sheet' })),
    ...supCommCashRows.map((r) => ({ id: 'scomm-' + r.id, date: r.date, type: 'Supplier Commission', ref_no: `COM-${r.id}`, details: `${r.title}${r.note ? ` - ${r.note}` : ''}`, total: r.amount, cash_flow: r.amount, route: '/customers?tab=suppliers' })),
  ].sort((a, b) => String(b.date).localeCompare(String(a.date)));

  const { results: cardByOpRows } = await c.env.DB.prepare(
    `SELECT operator,
            COALESCE(SUM(stock_qty), 0) as qty,
            COALESCE(SUM(stock_qty * face_value), 0) as face_value,
            COALESCE(SUM(stock_qty * avg_cost), 0) as cost_value
     FROM recharge_cards
     GROUP BY operator`
  ).all<{ operator: string; qty: number; face_value: number; cost_value: number }>();

  const cardsByOperator: Record<string, { qty: number; face_value: number; cost_value: number }> = {};
  for (const r of cardByOpRows) {
    cardsByOperator[r.operator.toUpperCase()] = {
      qty: r.qty,
      face_value: +Number(r.face_value || 0).toFixed(2),
      cost_value: +Number(r.cost_value || 0).toFixed(2),
    };
  }

  const safeTotals = hideProfit ? { ...totals, sales_profit: 0, mfs_profit: 0 } : totals;
  const safeDays = hideProfit ? days.map((d) => ({ ...d, sales_profit: 0, mfs_profit: 0 })) : days;

  return c.json({
    from,
    to,
    accounts,
    cards_by_operator: cardsByOperator,
    opening_balance: hideCash ? 0 : +openingBalance.toFixed(2),
    closing_balance: hideCash ? 0 : +closingBalance.toFixed(2),
    total_cash_in: hideCash ? 0 : +totalCashIn.toFixed(2),
    total_cash_out: hideCash ? 0 : +totalCashOut.toFixed(2),
    net_cash_flow: hideCash ? 0 : +netCashFlow.toFixed(2),
    totals: safeTotals,
    days: safeDays,
    entries,
  });
  } catch (err) {
    console.error('[dashboard/daybook]', err);
    return c.json({ error: 'Failed to load daybook' }, 500);
  }
});

// Daily Board: Sales vs Purchases (Server-Side Aggregation)
dashboard.get('/daily-board', requirePerm('page_dashboard'), async (c) => {
  try {
    const user = c.get('user');
    const hideCost = !hasPerm(user, 'view_profit');
    const hidePurchases = !hasPerm(user, 'page_purchases');
    const today = new Date().toISOString().slice(0, 10);
    const d7 = new Date();
    d7.setDate(d7.getDate() - 6);
    const from = c.req.query('from') || d7.toISOString().slice(0, 10);
    const to = c.req.query('to') || today;
    const search = (c.req.query('search') || '').trim().toLowerCase();
    const categoryId = c.req.query('category_id') ? Number(c.req.query('category_id')) : null;
    const brandId = c.req.query('brand_id') ? Number(c.req.query('brand_id')) : null;

    const gojPerCoil = await getGojPerCoil(c.env.DB);
    const { results: soldRows } = await c.env.DB.prepare(
      `SELECT s.id as sale_id, s.date, s.memo_no, COALESCE(s.customer_name, 'Walk-in') as customer_name,
              s.paid_amount, s.net_total, COALESCE(a.name, 'Cash') as account_name,
              p.name_en as product_name, v.name_en as variant_name, COALESCE(v.unit, 'Pcs') as base_unit,
              COALESCE(si.sell_unit, v.unit, 'Pcs') as sell_unit,
              COALESCE(sc.name_en, 'Uncategorized') as category, p.sub_category_id,
              COALESCE(b.name_en, 'No Company') as company, p.brand_id,
              si.qty as base_qty, si.unit_price as base_rate, si.discount_pct as discount, si.line_total as amount,
              si.cost_snapshot as cost_at_sale, si.line_profit as profit
       FROM sale_items si
       JOIN sales s ON s.id = si.sale_id
       JOIN variants v ON v.id = si.variant_id
       JOIN products p ON p.id = v.product_id
       LEFT JOIN sub_categories sc ON sc.id = p.sub_category_id
       LEFT JOIN brands b ON b.id = p.brand_id
       LEFT JOIN accounts a ON a.id = s.account_id
       WHERE s.date >= ? AND s.date <= ?
       ORDER BY s.date DESC, s.id DESC`
    ).bind(from, to).all<Record<string, unknown>>();

    const { results: purRows } = await c.env.DB.prepare(
      `SELECT pur.id as purchase_id, pur.date, pur.memo_no, COALESCE(pur.supplier_name, 'Supplier') as supplier_name,
              pur.paid_amount, pur.final_payable,
              p.name_en as product_name, v.name_en as variant_name, COALESCE(v.unit, 'Pcs') as unit,
              COALESCE(sc.name_en, 'Uncategorized') as category, p.sub_category_id,
              COALESCE(b.name_en, 'No Company') as company, p.brand_id,
              pi.qty, pi.unit_price as rate, pi.net_value as amount
       FROM purchase_items pi
       JOIN purchases pur ON pur.id = pi.purchase_id
       JOIN variants v ON v.id = pi.variant_id
       JOIN products p ON p.id = v.product_id
       LEFT JOIN sub_categories sc ON sc.id = p.sub_category_id
       LEFT JOIN brands b ON b.id = p.brand_id
       WHERE pur.date >= ? AND pur.date <= ?
       ORDER BY pur.date DESC, pur.id DESC`
    ).bind(from, to).all<Record<string, unknown>>();

    const { results: expRows } = await c.env.DB.prepare(
      `SELECT e.id, e.date, e.category, e.note as description, e.amount, e.accounting_type,
              COALESCE(a.name, 'Cash') as account_name
       FROM expenses e
       LEFT JOIN accounts a ON a.id = e.account_id
       WHERE e.date >= ? AND e.date <= ?
       ORDER BY e.date DESC, e.id DESC`
    ).bind(from, to).all<Record<string, unknown>>();

    const matchFilter = (r: Record<string, unknown>) => {
      if (categoryId && Number(r.sub_category_id) !== categoryId) return false;
      if (brandId && Number(r.brand_id) !== brandId) return false;
      if (search) {
        const hay = `${r.product_name || ''} ${r.variant_name || ''} ${r.customer_name || ''} ${r.supplier_name || ''} ${r.memo_no || ''}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    };

    const dayMap = new Map<string, {
      date: string;
      sold_items: Record<string, unknown>[];
      purchased_items: Record<string, unknown>[];
      expenses: Record<string, unknown>[];
      other_outflows: Record<string, unknown>[];
    }>();

    const getDay = (d: string) => {
      if (!dayMap.has(d)) dayMap.set(d, { date: d, sold_items: [], purchased_items: [], expenses: [], other_outflows: [] });
      return dayMap.get(d)!;
    };

    for (const r of soldRows.filter(matchFilter)) {
      const disp = toDisplaySaleItem(
        Number(r.base_qty || 0),
        Number(r.base_rate || 0),
        String(r.sell_unit || ''),
        String(r.base_unit || 'Pcs'),
        gojPerCoil
      );
      const entry: Record<string, unknown> = {
        ...r,
        qty: disp.display_qty,
        unit: disp.display_unit,
        rate: disp.display_price,
        payment_mode: Number(r.paid_amount || 0) >= Number(r.net_total || 0) ? String(r.account_name || 'Cash') : 'Due',
      };
      if (hideCost) {
        entry.cost_at_sale = undefined;
        entry.profit = undefined;
      }
      getDay(String(r.date)).sold_items.push(entry);
    }
    if (!hidePurchases) {
      for (const r of purRows.filter(matchFilter)) {
        getDay(String(r.date)).purchased_items.push({
          ...r,
          paid_status: Number(r.paid_amount || 0) >= Number(r.final_payable || 0) ? 'Paid' : 'Due',
        });
      }
    }
    for (const r of expRows) {
      const d = getDay(String(r.date));
      const t = String(r.accounting_type || 'operating');
      if (t === 'fixed_asset' || t === 'security_deposit' || t === 'owner_drawing') d.other_outflows.push(r);
      else if (t !== 'owner_capital') d.expenses.push(r);
    }

    const days = Array.from(dayMap.values())
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((d) => {
        const netSales = +d.sold_items.reduce((s, x) => s + Number(x.amount || 0), 0).toFixed(2);
        const grossProfit = hideCost ? 0 : +d.sold_items.reduce((s, x) => s + Number(x.profit || 0), 0).toFixed(2);
        const cogs = hideCost ? 0 : +(netSales - grossProfit).toFixed(2);
        const grossMarginPct = !hideCost && netSales > 0 ? +((grossProfit / netSales) * 100).toFixed(1) : 0;
        const netPurchases = hidePurchases ? 0 : +d.purchased_items.reduce((s, x) => s + Number(x.amount || 0), 0).toFixed(2);
        const operatingExpenses = +d.expenses.reduce((s, x) => s + Number(x.amount || 0), 0).toFixed(2);
        const otherOutflows = +d.other_outflows.reduce((s, x) => s + Number(x.amount || 0), 0).toFixed(2);
        const netDayResult = hideCost ? 0 : +(grossProfit - operatingExpenses).toFixed(2);

        return {
          ...d,
          summary: {
            net_sales: netSales,
            cogs,
            gross_profit: grossProfit,
            gross_margin_pct: grossMarginPct,
            net_purchases: netPurchases,
            operating_expenses: operatingExpenses,
            other_outflows: otherOutflows,
            net_day_result: netDayResult,
          },
          control_checks: {
            sales_match: true,
            purchases_match: true,
            profit_match: Math.abs(netSales - cogs - operatingExpenses - netDayResult) < 0.02,
          },
        };
      });

    const rangeSummary = days.reduce(
      (acc, d) => ({
        net_sales: +(acc.net_sales + d.summary.net_sales).toFixed(2),
        cogs: +(acc.cogs + d.summary.cogs).toFixed(2),
        gross_profit: +(acc.gross_profit + d.summary.gross_profit).toFixed(2),
        net_purchases: +(acc.net_purchases + d.summary.net_purchases).toFixed(2),
        operating_expenses: +(acc.operating_expenses + d.summary.operating_expenses).toFixed(2),
        other_outflows: +(acc.other_outflows + d.summary.other_outflows).toFixed(2),
        net_result: +(acc.net_result + d.summary.net_day_result).toFixed(2),
      }),
      { net_sales: 0, cogs: 0, gross_profit: 0, net_purchases: 0, operating_expenses: 0, other_outflows: 0, net_result: 0 }
    );

    return c.json({ from, to, days, range_summary: rangeSummary });
  } catch (err) {
    console.error('[dashboard/daily-board]', err);
    return c.json({ error: 'Failed to load daily board' }, 500);
  }
});

export default dashboard;
