import assert from 'node:assert/strict';
import {
  autoAllocateFifo,
  computeMemoAllocationSummary,
  validateAllocations,
  type OpenMemoForAllocation,
} from './src/lib/paymentAllocations.ts';

// 1. Bill summary status transitions: UNPAID -> PARTIAL -> PAID (never mutates paid_at_memo)
{
  const s1 = computeMemoAllocationSummary(20000, 0, 0);
  assert.equal(s1.total_paid, 0);
  assert.equal(s1.bill_due, 20000);
  assert.equal(s1.payment_status, 'unpaid');

  const s2 = computeMemoAllocationSummary(20000, 5000, 10000);
  assert.equal(s2.paid_at_memo, 5000);
  assert.equal(s2.later_paid, 10000);
  assert.equal(s2.total_paid, 15000);
  assert.equal(s2.bill_due, 5000);
  assert.equal(s2.payment_status, 'partial');

  const s3 = computeMemoAllocationSummary(20000, 5000, 15000);
  assert.equal(s3.total_paid, 20000);
  assert.equal(s3.bill_due, 0);
  assert.equal(s3.payment_status, 'paid');

  // Overpaid memo at Day-1 (e.g. Memo #126 paid 5950 on 5900 bill)
  const s4 = computeMemoAllocationSummary(5900, 5950, 0);
  assert.equal(s4.bill_due, 0);
  assert.equal(s4.payment_status, 'paid');
}

// 2. FIFO Auto-Allocator (oldest date first, then id ASC; excess stays unallocated On Account)
{
  const open: OpenMemoForAllocation[] = [
    { id: 19, memo_no: 'PUR-0019', date: '2026-12-19', bill: 413, paid_at_memo: 0, already_allocated: 0, remaining_due: 413 },
    { id: 11, memo_no: 'PUR-0011', date: '2026-12-08', bill: 20000, paid_at_memo: 5000, already_allocated: 0, remaining_due: 15000 },
    { id: 15, memo_no: 'PUR-0015', date: '2026-12-14', bill: 10000, paid_at_memo: 0, already_allocated: 2000, remaining_due: 8000 },
  ];

  // Lump sum 20,000 -> clears PUR-0011 (15,000) + partial PUR-0015 (5,000)
  const r1 = autoAllocateFifo(20000, open);
  assert.equal(r1.allocations.length, 2);
  assert.deepEqual(r1.allocations[0], { memo_id: 11, memo_no: 'PUR-0011', amount: 15000 });
  assert.deepEqual(r1.allocations[1], { memo_id: 15, memo_no: 'PUR-0015', amount: 5000 });
  assert.equal(r1.allocated_total, 20000);
  assert.equal(r1.unallocated_amount, 0);

  // Lump sum 30,000 -> clears all 3 (23,413) and leaves 6,587 unallocated advance
  const r2 = autoAllocateFifo(30000, open);
  assert.equal(r2.allocations.length, 3);
  assert.equal(r2.allocated_total, 23413);
  assert.equal(r2.unallocated_amount, 6587);
}

// 3. Explicit multi-memo allocation validation & guards
{
  const open: OpenMemoForAllocation[] = [
    { id: 11, memo_no: 'PUR-0011', date: '2026-12-08', bill: 20000, paid_at_memo: 5000, already_allocated: 0, remaining_due: 15000 },
    { id: 15, memo_no: 'PUR-0015', date: '2026-12-14', bill: 10000, paid_at_memo: 0, already_allocated: 0, remaining_due: 10000 },
  ];

  // Valid partial split + unallocated remainder
  const v1 = validateAllocations(12000, [{ memo_id: 11, amount: 7000 }, { memo_id: 15, amount: 3000 }], open);
  assert.equal(v1.allocated_total, 10000);
  assert.equal(v1.unallocated_amount, 2000);

  // Guard: cannot allocate more than a memo's remaining due
  assert.throws(
    () => validateAllocations(20000, [{ memo_id: 11, amount: 16000 }], open),
    /exceeds remaining due/
  );

  // Guard: total allocated cannot exceed payment amount
  assert.throws(
    () => validateAllocations(10000, [{ memo_id: 11, amount: 8000 }, { memo_id: 15, amount: 4000 }], open),
    /cannot exceed payment amount/
  );

  // Guard: foreign memo rejected
  assert.throws(
    () => validateAllocations(5000, [{ memo_id: 999, amount: 5000 }], open),
    /does not belong/
  );
}

console.log('ALL BILL-BY-BILL PAYMENT ALLOCATION UNIT TESTS PASSED');
