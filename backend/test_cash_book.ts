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

console.log('ALL DAILY CASH & CREDIT BOOK UNIT TESTS PASSED');
