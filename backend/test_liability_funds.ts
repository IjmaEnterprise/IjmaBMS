import assert from 'node:assert/strict';
import {
  computeMemberStatement,
  summarizeFundHolders,
  validateFundReturn,
  type FundHolderRow,
  type FundTransactionRow,
} from './src/lib/liabilityFunds.ts';

const holders: FundHolderRow[] = [
  { id: 1, name: 'Ijma Foundation Members', phone: '', holder_type: 'member_deposit', note: '', is_active: 1 },
  { id: 2, name: 'Rafiq Bhai', phone: '01700000000', holder_type: 'loan', note: '', is_active: 1 },
  { id: 3, name: 'Kamal Uddin', phone: '', holder_type: 'temporary_fund', note: '', is_active: 1 },
];

const txs: FundTransactionRow[] = [
  { id: 1, holder_id: 1, date: '2026-12-02', direction: 'in', amount: 99620, account_id: 1, note: 'Member pool' },
  { id: 2, holder_id: 2, date: '2026-12-10', direction: 'in', amount: 50000, account_id: 1, note: 'Temporary loan' },
  { id: 3, holder_id: 2, date: '2026-12-18', direction: 'out', amount: 20000, account_id: 1, note: 'Partial return' },
  { id: 4, holder_id: 3, date: '2026-12-12', direction: 'in', amount: 15000, account_id: 1, note: 'Safe-keeping' },
  { id: 5, holder_id: 3, date: '2026-12-20', direction: 'out', amount: 15000, account_id: 1, note: 'Full return' },
];

// 1. Holder summaries & grand totals
{
  const res = summarizeFundHolders(holders, txs);
  assert.equal(res.total_in, 164620);
  assert.equal(res.total_out, 35000);
  assert.equal(res.total_liability, 129620);
  assert.equal(res.active_count, 2);

  // Sorted by remaining liability DESC
  assert.equal(res.holders[0].id, 1);
  assert.equal(res.holders[0].remaining_liability, 99620);
  assert.equal(res.holders[0].status, 'active');

  assert.equal(res.holders[1].id, 2);
  assert.equal(res.holders[1].remaining_liability, 30000);
  assert.equal(res.holders[1].status, 'active');

  assert.equal(res.holders[2].id, 3);
  assert.equal(res.holders[2].remaining_liability, 0);
  assert.equal(res.holders[2].status, 'settled');
}

// 2. Running statement for Rafiq Bhai
{
  const stmt = computeMemberStatement(txs.filter((t) => t.holder_id === 2));
  assert.equal(stmt.length, 2);
  assert.equal(stmt[0].running_liability, 50000);
  assert.equal(stmt[1].running_liability, 30000);
}

// 3. Return validation guard
{
  validateFundReturn(30000, 30000); // exact full return OK
  validateFundReturn(30000, 10000); // partial return OK
  assert.throws(() => validateFundReturn(30000, 35000), /exceeds held balance/);
  assert.throws(() => validateFundReturn(30000, 0), /greater than 0/);
}

console.log('ALL LIABILITY FUNDS UNIT TESTS PASSED');
