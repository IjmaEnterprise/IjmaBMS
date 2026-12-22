import assert from 'node:assert/strict';
import { computePartyLedger, computePreviousDueAtPosition } from './src/lib/partyLedger.ts';

// 1. Multi-memo chronological chain with opening due
{
  const memos = [
    { id: 10, date: '2026-12-01', bill: 1000, paid: 400, created_at: '2026-12-01 10:00:00' },
    { id: 20, date: '2026-12-05', bill: 500, paid: 0, created_at: '2026-12-05 10:00:00' },
    { id: 30, date: '2026-12-10', bill: 700, paid: 1000, created_at: '2026-12-10 10:00:00' },
  ];
  const res = computePartyLedger(200, memos, []);
  assert.equal(res.memos.get(10)!.previous_balance, 200);
  assert.equal(res.memos.get(10)!.closing_balance, 800);
  assert.equal(res.memos.get(20)!.previous_balance, 800);
  assert.equal(res.memos.get(20)!.closing_balance, 1300);
  assert.equal(res.memos.get(30)!.previous_balance, 1300);
  assert.equal(res.memos.get(30)!.closing_balance, 1000);
  assert.equal(res.current_due, 1000);

  // Editing Memo #10 MUST show previous_due = 200 (NEVER including Memo #20 or #30!)
  assert.equal(computePreviousDueAtPosition(200, memos, [], '2026-12-01', 10), 200);
  // Editing Memo #20 MUST show previous_due = 800 (only opening + Memo #10, NOT Memo #30!)
  assert.equal(computePreviousDueAtPosition(200, memos, [], '2026-12-05', 20), 800);
  // Creating a NEW backdated memo on 2026-12-05 includes Memo #10 & #20 (<= Dec 5), NOT Memo #30 (Dec 10)
  assert.equal(computePreviousDueAtPosition(200, memos, [], '2026-12-05', null), 1300);
}

// 2. Same-day multiple memos (e.g., Mamun Mama Memos #137 and #138 on 2026-12-21)
{
  const memos = [
    { id: 137, date: '2026-12-21', bill: 20000, paid: 0, created_at: '2026-12-21 09:00:00' },
    { id: 138, date: '2026-12-21', bill: 15000, paid: 5000, created_at: '2026-12-21 11:00:00' },
  ];
  const res = computePartyLedger(0, memos, []);
  assert.equal(res.memos.get(137)!.previous_balance, 0);
  assert.equal(res.memos.get(137)!.closing_balance, 20000);
  assert.equal(res.memos.get(138)!.previous_balance, 20000);
  assert.equal(res.memos.get(138)!.closing_balance, 30000);
  assert.equal(computePreviousDueAtPosition(0, memos, [], '2026-12-21', 137), 0);
  assert.equal(computePreviousDueAtPosition(0, memos, [], '2026-12-21', 138), 20000);
}

// 3. Standalone due payment & return due adjust between memos
{
  const memos = [
    { id: 1, date: '2026-12-01', bill: 10000, paid: 2000, created_at: '2026-12-01 10:00:00' },
    { id: 2, date: '2026-12-10', bill: 5000, paid: 0, created_at: '2026-12-10 10:00:00' },
  ];
  const payments = [
    { id: 100, date: '2026-12-05', amount: 3000, created_at: '2026-12-05 12:00:00' },
    { id: 101, date: '2026-12-10', amount: 1000, created_at: '2026-12-10 08:00:00' }, // Morning payment BEFORE Memo #2
  ];
  const res = computePartyLedger(0, memos, payments);
  assert.equal(res.memos.get(1)!.previous_balance, 0);
  assert.equal(res.memos.get(1)!.closing_balance, 8000);
  // Before Memo #2: 8000 - 3000 (Dec 5) - 1000 (Dec 10 08:00) = 4000
  assert.equal(res.memos.get(2)!.previous_balance, 4000);
  assert.equal(res.memos.get(2)!.closing_balance, 9000);
  assert.equal(computePreviousDueAtPosition(0, memos, payments, '2026-12-10', 2), 4000);
}

// 4. Advance (Negative Previous Due) is NEVER clamped to 0!
{
  const memos = [
    { id: 1, date: '2026-12-01', bill: 5000, paid: 7000, created_at: '2026-12-01 10:00:00' }, // 2000 Advance
    { id: 2, date: '2026-12-05', bill: 3000, paid: 0, created_at: '2026-12-05 10:00:00' },
  ];
  const res = computePartyLedger(0, memos, []);
  assert.equal(res.memos.get(1)!.closing_balance, -2000);
  assert.equal(res.memos.get(2)!.previous_balance, -2000);
  assert.equal(res.memos.get(2)!.total_balance, 1000);
  assert.equal(res.memos.get(2)!.closing_balance, 1000);
  assert.equal(computePreviousDueAtPosition(0, memos, [], '2026-12-05', 2), -2000);
}

// 5. Moving a memo's date during Edit recalculates exact Previous Due for the new date
{
  const memos = [
    { id: 1, date: '2026-12-01', bill: 1000, paid: 0, created_at: '2026-12-01 10:00:00' },
    { id: 2, date: '2026-12-05', bill: 2000, paid: 0, created_at: '2026-12-05 10:00:00' },
    { id: 3, date: '2026-12-10', bill: 3000, paid: 0, created_at: '2026-12-10 10:00:00' },
  ];
  // Move Memo #3 back to 2026-12-03 (between Memo #1 and Memo #2)
  assert.equal(computePreviousDueAtPosition(0, memos, [], '2026-12-03', 3), 1000);
  // Move Memo #1 forward to 2026-12-12 (after Memo #2 and Memo #3)
  assert.equal(computePreviousDueAtPosition(0, memos, [], '2026-12-12', 1), 5000);
}

console.log('ALL CHRONOLOGICAL PARTY LEDGER UNIT TESTS PASSED');
