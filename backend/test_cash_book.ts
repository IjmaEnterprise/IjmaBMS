import assert from 'node:assert/strict';
import { buildCashBookDays, enumerateDateRange } from './src/lib/cashBook.ts';

// 1. Date range enumeration (Sat -> Fri = 7 days)
{
  const dates = enumerateDateRange('2026-12-19', '2026-12-25');
  assert.equal(dates.length, 7);
  assert.equal(dates[0], '2026-12-19');
  assert.equal(dates[6], '2026-12-25');
}

// 2. Multi-day carry-forward (Opening -> Closing -> Next Opening) + separate Due Sales/Purchases
{
  const res = buildCashBookDays({
    from: '2026-12-19',
    to: '2026-12-21',
    initialOpeningCash: 10000,
    cashInEntries: [
      { id: 's1', date: '2026-12-19', category: 'Cash Sale', ref: '#101', particulars: 'Walk-in', account_id: 1, account_name: 'Cash in Hand', amount: 2500, route: '/sales' },
      { id: 'c1', date: '2026-12-21', category: 'Capital', ref: 'CAP-1', particulars: 'Nafisa', account_id: 1, account_name: 'Cash in Hand', amount: 5000, route: '/balance-sheet' },
    ],
    cashOutEntries: [
      { id: 'p1', date: '2026-12-19', category: 'Purchase Paid', ref: 'PUR-1', particulars: 'Supplier A', account_id: 1, account_name: 'Cash in Hand', amount: 4000, route: '/purchases' },
      { id: 'e1', date: '2026-12-21', category: 'Operating Expense', ref: 'EXP-1', particulars: 'Transport', account_id: 1, account_name: 'Cash in Hand', amount: 300, route: '/expenses' },
    ],
    dueSalesEntries: [
      { id: 'ds1', date: '2026-12-20', ref: '#102', party: 'Mamun Mama', bill: 40000, paid: 0, due: 40000, route: '/sales' },
    ],
    duePurchasesEntries: [
      { id: 'dp1', date: '2026-12-19', ref: 'PUR-1', party: 'Supplier A', bill: 10000, paid: 4000, due: 6000, route: '/purchases' },
    ],
  });

  assert.equal(res.days.length, 3);
  // Day 1 (Dec 19): 10000 + 2500 - 4000 = 8500
  assert.equal(res.days[0].opening_cash, 10000);
  assert.equal(res.days[0].closing_cash, 8500);
  assert.equal(res.days[0].is_balanced, true);
  assert.equal(res.days[0].total_due_purchases, 6000);

  // Day 2 (Dec 20 — 0 cash, 40000 Due Sale MUST NOT alter physical cash!)
  assert.equal(res.days[1].opening_cash, 8500);
  assert.equal(res.days[1].closing_cash, 8500);
  assert.equal(res.days[1].total_due_sales, 40000);
  assert.equal(res.days[1].is_balanced, true);

  // Day 3 (Dec 21): 8500 + 5000 - 300 = 13200
  assert.equal(res.days[2].opening_cash, 8500);
  assert.equal(res.days[2].closing_cash, 13200);
  assert.equal(res.days[2].is_balanced, true);

  assert.equal(res.period_opening_cash, 10000);
  assert.equal(res.period_total_in, 7500);
  assert.equal(res.period_total_out, 4300);
  assert.equal(res.period_closing_cash, 13200);
  assert.equal(res.period_due_sales, 40000);
  assert.equal(res.period_due_purchases, 6000);
}

// 3. Negative Overdraft balances cleanly (Dr === Cr ALWAYS!)
{
  const res = buildCashBookDays({
    from: '2026-12-21',
    to: '2026-12-21',
    initialOpeningCash: -5000,
    cashInEntries: [
      { id: 's1', date: '2026-12-21', category: 'Cash Sale', ref: '#200', particulars: 'Cash', account_id: 1, account_name: 'Cash in Hand', amount: 1200, route: '/sales' },
    ],
    cashOutEntries: [
      { id: 'p1', date: '2026-12-21', category: 'Purchase Paid', ref: 'PUR-9', particulars: 'Sup', account_id: 1, account_name: 'Cash in Hand', amount: 3000, route: '/purchases' },
    ],
    dueSalesEntries: [],
    duePurchasesEntries: [],
  });
  assert.equal(res.days[0].closing_cash, -6800);
  assert.equal(res.days[0].is_balanced, true);
}

// 4. Accrual Profit & Loss engine: GAAP separation of Cash vs Profit, MFS/Card, Expenses, Excluded CapEx/Deposits, Sale Return reversal
{
  const res = buildCashBookDays({
    from: '2026-12-19',
    to: '2026-12-21',
    initialOpeningCash: 100000,
    cashInEntries: [
      { id: 's1', date: '2026-12-19', category: 'Cash Sale', ref: '#101', particulars: 'Cash', account_id: 1, account_name: 'Cash in Hand', amount: 10000, route: '/sales' },
    ],
    cashOutEntries: [
      { id: 'e1', date: '2026-12-19', category: 'Operating Expense', ref: 'EXP-1', particulars: 'Shop Rent', account_id: 1, account_name: 'Cash in Hand', amount: 1200, route: '/expenses' },
      { id: 'e2', date: '2026-12-20', category: 'Security Deposit', ref: 'EXP-2', particulars: 'Shop Advance', account_id: 1, account_name: 'Cash in Hand', amount: 108000, route: '/expenses' },
      { id: 'e3', date: '2026-12-20', category: 'Fixed Asset', ref: 'EXP-3', particulars: 'Decoration', account_id: 1, account_name: 'Cash in Hand', amount: 15000, route: '/expenses' },
      { id: 'e4', date: '2026-12-21', category: 'Owner Drawing', ref: 'EXP-4', particulars: 'Owner Draw', account_id: 1, account_name: 'Cash in Hand', amount: 5000, route: '/expenses' },
    ],
    dueSalesEntries: [
      { id: 'ds1', date: '2026-12-20', ref: '#102', party: 'Credit Cust', bill: 20000, paid: 0, due: 20000, route: '/sales' },
    ],
    duePurchasesEntries: [],
    profitEvents: {
      sales: [
        { date: '2026-12-19', net_total: 10000, total_profit: 1500 }, // Cash sale: COGS = 8500
        { date: '2026-12-20', net_total: 20000, total_profit: 3200 }, // Due sale: COGS = 16800 (still earns accrual profit!)
      ],
      sale_returns: [
        { date: '2026-12-21', total_amount: 1000, qty: 2, unit_cost: 425 }, // Returned rev 1000, cost 850 => profit reversal 150
      ],
      mfs: [
        { date: '2026-12-19', profit_amount: 48.01 },
      ],
      cards: [
        { date: '2026-12-21', profit_amount: 6.80 },
      ],
      expenses: [
        { date: '2026-12-19', category: 'Shop Rent', accounting_type: 'operating_expense', amount: 1200 },
        { date: '2026-12-20', category: 'Shop Advance', accounting_type: 'security_deposit', amount: 108000 },
        { date: '2026-12-20', category: 'Decoration', accounting_type: 'fixed_asset', amount: 15000 },
        { date: '2026-12-21', category: 'Owner Draw', accounting_type: 'owner_drawing', amount: 5000 },
        { date: '2026-12-21', category: 'Capital', accounting_type: 'owner_capital', amount: 25000 },
      ],
    },
  });

  // Physical cash went negative (-19200) due to Security Deposit & Fixed Asset, yet Net Profit stays accurately positive!
  assert.equal(res.period_closing_cash, -19200);
  // Day 1 (Dec 19): GP 1500 + MFS 48.01 - Opex 1200 = +348.01
  assert.equal(res.days[0].profit.net_profit, 348.01);
  // Day 2 (Dec 20): Due sale GP 3200; Security Deposit & Fixed Asset MUST NOT reduce profit!
  assert.equal(res.days[1].profit.net_profit, 3200);
  // Day 3 (Dec 21): Return profit reversal (-150) + Card profit (+6.80); Owner Drawing & Owner Capital MUST NOT affect profit!
  assert.equal(res.days[2].profit.net_profit, -143.2);

  // Period Totals
  assert.equal(res.period_profit.sales_revenue, 30000);
  assert.equal(res.period_profit.sale_return_revenue, 1000);
  assert.equal(res.period_profit.net_sales_revenue, 29000);
  assert.equal(res.period_profit.cogs, 25300);
  assert.equal(res.period_profit.sale_return_profit, 150);
  assert.equal(res.period_profit.product_gross_profit, 4550); // 4700 - 150
  assert.equal(res.period_profit.mfs_profit, 48.01);
  assert.equal(res.period_profit.card_profit, 6.80);
  assert.equal(res.period_profit.total_gross_profit, 4604.81);
  assert.equal(res.period_profit.operating_expenses, 1200);
  assert.equal(res.period_profit.net_profit, 3404.81); // 348.01 + 3200 - 143.20
  assert.equal(res.period_profit.excluded_fixed_assets, 15000);
  assert.equal(res.period_profit.excluded_security_deposits, 108000);
  assert.equal(res.period_profit.excluded_owner_drawings, 5000);
  assert.equal(res.period_profit.operating_expenses_by_category['Shop Rent'], 1200);

  // Sum of daily net_profit === period net_profit
  const dailySum = Math.round(res.days.reduce((s, d) => s + d.profit.net_profit, 0) * 100) / 100;
  assert.equal(dailySum, res.period_profit.net_profit);
}

console.log('ALL DAILY CASH & CREDIT BOOK UNIT TESTS PASSED');
