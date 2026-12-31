const round2 = (n: number) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

export type PartyKind = 'customer' | 'supplier';
export type MemoKind = 'sale' | 'purchase';
export type BillPaymentStatus = 'paid' | 'partial' | 'unpaid';

export interface OpenMemoForAllocation {
  id: number;
  memo_no: string;
  date: string;
  bill: number;
  paid_at_memo: number;
  already_allocated: number;
  remaining_due: number;
}

export interface AllocationRequestItem {
  memo_id: number;
  amount: number;
}

export interface ResolvedAllocation {
  memo_id: number;
  memo_no: string;
  amount: number;
}

export interface LinkedPaymentDetail {
  allocation_id: number;
  payment_id: number;
  paid_at: string;
  payment_type: string;
  account_id: number;
  account_name: string;
  amount: number;
  note: string;
}

export interface MemoAllocationSummary {
  paid_at_memo: number;
  later_paid: number;
  total_paid: number;
  bill_due: number;
  payment_status: BillPaymentStatus;
}

export interface PaymentAllocationTag {
  id: number;
  memo_id: number;
  memo_no: string;
  amount: number;
}

/**
 * Computes exact bill-level paid/due/status without ever mutating Day-1 paid_at_memo.
 * Guarantees Cash Book accuracy on memo date AND clear PAID/PARTIAL/UNPAID status on all views.
 */
export function computeMemoAllocationSummary(
  billTotal: number,
  paidAtMemo: number,
  laterAllocated: number
): MemoAllocationSummary {
  const bill = round2(Math.max(0, Number(billTotal || 0)));
  const day1 = round2(Math.max(0, Number(paidAtMemo || 0)));
  const later = round2(Math.max(0, Number(laterAllocated || 0)));
  const totalPaid = round2(day1 + later);
  const billDue = round2(Math.max(0, bill - totalPaid));

  let status: BillPaymentStatus = 'unpaid';
  if (bill <= 0.005 || billDue <= 0.005) {
    status = 'paid';
  } else if (totalPaid > 0.005) {
    status = 'partial';
  }

  return {
    paid_at_memo: day1,
    later_paid: later,
    total_paid: totalPaid,
    bill_due: billDue,
    payment_status: status,
  };
}

/**
 * Deterministic FIFO (oldest memo first: date ASC, id ASC) auto-allocator.
 * Any excess amount above total open memo dues remains unallocated (On Account / Advance).
 */
export function autoAllocateFifo(
  paymentAmount: number,
  openMemos: OpenMemoForAllocation[]
): { allocations: ResolvedAllocation[]; allocated_total: number; unallocated_amount: number } {
  let left = round2(Math.max(0, Number(paymentAmount || 0)));
  const sorted = [...openMemos]
    .filter((m) => round2(m.remaining_due) > 0.005)
    .sort((a, b) => {
      const dc = String(a.date || '').localeCompare(String(b.date || ''));
      return dc !== 0 ? dc : Number(a.id) - Number(b.id);
    });

  const allocations: ResolvedAllocation[] = [];
  let allocatedTotal = 0;

  for (const m of sorted) {
    if (left <= 0.005) break;
    const rem = round2(m.remaining_due);
    const take = round2(Math.min(left, rem));
    if (take > 0.005) {
      allocations.push({ memo_id: m.id, memo_no: m.memo_no, amount: take });
      allocatedTotal = round2(allocatedTotal + take);
      left = round2(left - take);
    }
  }

  return {
    allocations,
    allocated_total: allocatedTotal,
    unallocated_amount: round2(Math.max(0, left)),
  };
}

/**
 * Validates and normalizes explicit user-supplied allocations against open memos & payment amount.
 * Rejects over-allocation beyond paymentAmount or beyond a memo's remaining due.
 */
export function validateAllocations(
  paymentAmount: number,
  requested: AllocationRequestItem[],
  openMemos: OpenMemoForAllocation[]
): { allocations: ResolvedAllocation[]; allocated_total: number; unallocated_amount: number } {
  const payAmt = round2(Number(paymentAmount || 0));
  if (!Number.isFinite(payAmt) || payAmt <= 0) {
    throw new Error('Payment amount must be greater than 0');
  }

  const byId = new Map<number, OpenMemoForAllocation>();
  for (const m of openMemos) byId.set(Number(m.id), m);

  // Merge duplicate memo_id rows cleanly
  const merged = new Map<number, number>();
  for (const r of requested || []) {
    const mid = Number(r.memo_id || 0);
    const amt = round2(Number(r.amount || 0));
    if (!mid || amt <= 0) continue;
    if (!Number.isFinite(amt)) throw new Error('Invalid allocation amount');
    merged.set(mid, round2((merged.get(mid) || 0) + amt));
  }

  const allocations: ResolvedAllocation[] = [];
  let allocatedTotal = 0;

  for (const [mid, amt] of merged.entries()) {
    const memo = byId.get(mid);
    if (!memo) {
      throw new Error(`Memo #${mid} does not belong to this party`);
    }
    const maxAllowed = round2(memo.remaining_due);
    if (amt > maxAllowed + 0.01) {
      throw new Error(
        `Allocation ৳${amt.toFixed(2)} exceeds remaining due ৳${maxAllowed.toFixed(2)} for memo ${memo.memo_no}`
      );
    }
    const capped = round2(Math.min(amt, maxAllowed));
    if (capped > 0) {
      allocations.push({ memo_id: mid, memo_no: memo.memo_no, amount: capped });
      allocatedTotal = round2(allocatedTotal + capped);
    }
  }

  if (allocatedTotal > payAmt + 0.01) {
    throw new Error(
      `Total allocated ৳${allocatedTotal.toFixed(2)} cannot exceed payment amount ৳${payAmt.toFixed(2)}`
    );
  }

  return {
    allocations,
    allocated_total: allocatedTotal,
    unallocated_amount: round2(Math.max(0, payAmt - allocatedTotal)),
  };
}

/**
 * Ensures payment_allocations exists even on older DB instances before migration 0010 runs.
 */
export async function ensurePaymentAllocationsTable(db: D1Database): Promise<void> {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS payment_allocations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        payment_id INTEGER NOT NULL,
        party_type TEXT NOT NULL CHECK(party_type IN ('customer', 'supplier')),
        memo_type TEXT NOT NULL CHECK(memo_type IN ('sale', 'purchase')),
        memo_id INTEGER NOT NULL,
        memo_no TEXT,
        amount REAL NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`
    )
    .run();
}

/**
 * Bulk-loads later allocated totals per memo_id for fast list rendering (1 query).
 */
export async function getLaterPaidTotalsByMemo(
  db: D1Database,
  memoType: MemoKind
): Promise<Map<number, number>> {
  const map = new Map<number, number>();
  try {
    const { results } = await db
      .prepare(
        `SELECT memo_id, ROUND(COALESCE(SUM(amount), 0), 2) as later_paid
         FROM payment_allocations
         WHERE memo_type = ?
         GROUP BY memo_id`
      )
      .bind(memoType)
      .all<{ memo_id: number; later_paid: number }>();
    for (const r of results) {
      map.set(Number(r.memo_id), round2(r.later_paid));
    }
  } catch {
    // Table may not exist yet on fresh/unmigrated DB; fall back cleanly to 0
  }
  return map;
}

/**
 * Loads detailed linked Khata payment receipts for a single memo (used in View Memo modal).
 */
export async function getLinkedPaymentsForMemo(
  db: D1Database,
  memoType: MemoKind,
  memoId: number
): Promise<LinkedPaymentDetail[]> {
  try {
    const { results } = await db
      .prepare(
        `SELECT pa.id as allocation_id, pa.payment_id, pa.amount,
                COALESCE(pp.paid_at, pp.created_at, pa.created_at) as paid_at,
                COALESCE(pp.payment_type, 'due_payment') as payment_type,
                COALESCE(pp.account_id, 1) as account_id,
                COALESCE(a.name, 'Cash in Hand') as account_name,
                COALESCE(pp.note, '') as note
         FROM payment_allocations pa
         LEFT JOIN party_payments pp ON pp.id = pa.payment_id
         LEFT JOIN accounts a ON a.id = pp.account_id
         WHERE pa.memo_type = ? AND pa.memo_id = ?
         ORDER BY paid_at ASC, pa.id ASC`
      )
      .bind(memoType, memoId)
      .all<LinkedPaymentDetail>();
    return results.map((r) => ({
      ...r,
      amount: round2(r.amount),
    }));
  } catch {
    return [];
  }
}

/**
 * Loads all allocation tags grouped by payment_id for a party (used in Khata Payment History).
 */
export async function getAllocationsByPaymentForParty(
  db: D1Database,
  partyType: PartyKind,
  partyId: number
): Promise<Map<number, PaymentAllocationTag[]>> {
  const map = new Map<number, PaymentAllocationTag[]>();
  try {
    const { results } = await db
      .prepare(
        `SELECT pa.id, pa.payment_id, pa.memo_id, COALESCE(pa.memo_no, '') as memo_no, pa.amount
         FROM payment_allocations pa
         JOIN party_payments pp ON pp.id = pa.payment_id
         WHERE pp.party_type = ? AND pp.party_id = ?
         ORDER BY pa.id ASC`
      )
      .bind(partyType, partyId)
      .all<{ id: number; payment_id: number; memo_id: number; memo_no: string; amount: number }>();
    for (const r of results) {
      const pid = Number(r.payment_id);
      if (!map.has(pid)) map.set(pid, []);
      map.get(pid)!.push({
        id: Number(r.id),
        memo_id: Number(r.memo_id),
        memo_no: r.memo_no,
        amount: round2(r.amount),
      });
    }
  } catch {
    // Table may not exist yet
  }
  return map;
}

/**
 * Loads open memos for a party with exact remaining due (excluding optional excludePaymentId when re-allocating).
 */
export async function getPartyOpenMemos(
  db: D1Database,
  partyType: PartyKind,
  partyId: number,
  excludePaymentId?: number | null
): Promise<OpenMemoForAllocation[]> {
  const memoType: MemoKind = partyType === 'supplier' ? 'purchase' : 'sale';
  const memoRows =
    partyType === 'supplier'
      ? await db
          .prepare(
            `SELECT id, memo_no, date, final_payable as bill, paid_amount
             FROM purchases WHERE supplier_id = ? ORDER BY date ASC, id ASC`
          )
          .bind(partyId)
          .all<{ id: number; memo_no: string; date: string; bill: number; paid_amount: number }>()
      : await db
          .prepare(
            `SELECT id, memo_no, date, net_total as bill, paid_amount
             FROM sales WHERE customer_id = ? ORDER BY date ASC, id ASC`
          )
          .bind(partyId)
          .all<{ id: number; memo_no: string; date: string; bill: number; paid_amount: number }>();

  const allocMap = new Map<number, number>();
  try {
    const allocSql = excludePaymentId
      ? `SELECT memo_id, ROUND(COALESCE(SUM(amount), 0), 2) as tot
         FROM payment_allocations
         WHERE memo_type = ? AND payment_id != ?
         GROUP BY memo_id`
      : `SELECT memo_id, ROUND(COALESCE(SUM(amount), 0), 2) as tot
         FROM payment_allocations
         WHERE memo_type = ?
         GROUP BY memo_id`;
    const stmt = excludePaymentId
      ? db.prepare(allocSql).bind(memoType, excludePaymentId)
      : db.prepare(allocSql).bind(memoType);
    const { results } = await stmt.all<{ memo_id: number; tot: number }>();
    for (const r of results) allocMap.set(Number(r.memo_id), round2(r.tot));
  } catch {
    // Table may not exist yet
  }

  return memoRows.results.map((m) => {
    const already = allocMap.get(Number(m.id)) ?? 0;
    const summary = computeMemoAllocationSummary(m.bill, m.paid_amount, already);
    return {
      id: Number(m.id),
      memo_no: m.memo_no,
      date: m.date,
      bill: round2(m.bill),
      paid_at_memo: summary.paid_at_memo,
      already_allocated: summary.later_paid,
      remaining_due: summary.bill_due,
    };
  });
}

/**
 * Replaces allocations for a payment_id and updates party_payments memo summary fields.
 */
export async function savePaymentAllocations(
  db: D1Database,
  opts: {
    paymentId: number;
    partyType: PartyKind;
    allocations: ResolvedAllocation[];
  }
): Promise<void> {
  await ensurePaymentAllocationsTable(db);
  const memoType: MemoKind = opts.partyType === 'supplier' ? 'purchase' : 'sale';

  await db.prepare('DELETE FROM payment_allocations WHERE payment_id = ?').bind(opts.paymentId).run();

  for (const a of opts.allocations) {
    if (a.amount <= 0) continue;
    await db
      .prepare(
        `INSERT INTO payment_allocations (payment_id, party_type, memo_type, memo_id, memo_no, amount)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .bind(opts.paymentId, opts.partyType, memoType, a.memo_id, a.memo_no, round2(a.amount))
      .run();
  }

  // Keep party_payments.memo_type / memo_id / memo_no cleanly synced as a readable summary
  if (opts.allocations.length === 1) {
    const only = opts.allocations[0];
    await db
      .prepare('UPDATE party_payments SET memo_type = ?, memo_id = ?, memo_no = ? WHERE id = ?')
      .bind(memoType, only.memo_id, only.memo_no, opts.paymentId)
      .run();
  } else if (opts.allocations.length > 1) {
    const label = opts.allocations.map((a) => a.memo_no).join(', ');
    await db
      .prepare('UPDATE party_payments SET memo_type = ?, memo_id = NULL, memo_no = ? WHERE id = ?')
      .bind(memoType, label, opts.paymentId)
      .run();
  } else {
    await db
      .prepare('UPDATE party_payments SET memo_type = NULL, memo_id = NULL, memo_no = NULL WHERE id = ?')
      .bind(opts.paymentId)
      .run();
  }
}

/**
 * If an already-allocated memo is edited downward (bill reduced or Day-1 paid increased),
 * safely trims excess allocations from newest to oldest so allocated amounts never exceed the bill's unpaid portion.
 */
export async function capAllocationsForMemo(
  db: D1Database,
  memoType: MemoKind,
  memoId: number,
  newBillTotal: number,
  newPaidAtMemo: number
): Promise<void> {
  try {
    const maxAllocAllowed = round2(Math.max(0, Number(newBillTotal || 0) - Number(newPaidAtMemo || 0)));
    const { results } = await db
      .prepare('SELECT id, payment_id, amount FROM payment_allocations WHERE memo_type = ? AND memo_id = ? ORDER BY id ASC')
      .bind(memoType, memoId)
      .all<{ id: number; payment_id: number; amount: number }>();

    let used = 0;
    const touchedPaymentIds = new Set<number>();
    for (const r of results) {
      const amt = round2(r.amount);
      const room = round2(Math.max(0, maxAllocAllowed - used));
      if (room <= 0.005) {
        await db.prepare('DELETE FROM payment_allocations WHERE id = ?').bind(r.id).run();
        touchedPaymentIds.add(Number(r.payment_id));
      } else if (amt > room + 0.005) {
        await db.prepare('UPDATE payment_allocations SET amount = ? WHERE id = ?').bind(room, r.id).run();
        touchedPaymentIds.add(Number(r.payment_id));
        used = round2(used + room);
      } else {
        used = round2(used + amt);
      }
    }

    // Re-sync party_payments summary fields for any payment whose allocation was trimmed/deleted
    for (const pid of touchedPaymentIds) {
      const { results: rem } = await db
        .prepare('SELECT memo_id, COALESCE(memo_no, \'\') as memo_no FROM payment_allocations WHERE payment_id = ? ORDER BY id ASC')
        .bind(pid)
        .all<{ memo_id: number; memo_no: string }>();
      if (rem.length === 1) {
        await db
          .prepare('UPDATE party_payments SET memo_type = ?, memo_id = ?, memo_no = ? WHERE id = ?')
          .bind(memoType, rem[0].memo_id, rem[0].memo_no, pid)
          .run();
      } else if (rem.length > 1) {
        const label = rem.map((a) => a.memo_no).filter(Boolean).join(', ');
        await db
          .prepare('UPDATE party_payments SET memo_type = ?, memo_id = NULL, memo_no = ? WHERE id = ?')
          .bind(memoType, label, pid)
          .run();
      } else {
        await db
          .prepare('UPDATE party_payments SET memo_type = NULL, memo_id = NULL, memo_no = NULL WHERE id = ?')
          .bind(pid)
          .run();
      }
    }
  } catch {
    // Table may not exist yet
  }
}
