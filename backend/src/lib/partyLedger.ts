const round2 = (n: number) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

export type PartyType = 'customer' | 'supplier';

export interface PartyMemoInput {
  id: number;
  date: string;
  bill: number; // sales.net_total OR purchases.final_payable
  paid: number; // sales.paid_amount OR purchases.paid_amount
  created_at?: string | null;
}

export interface PartyPaymentInput {
  id: number;
  date: string; // YYYY-MM-DD
  amount: number; // positive reduces due (due payment / return due adjust)
  created_at?: string | null;
}

export interface MemoBalanceSnapshot {
  id: number;
  previous_balance: number;
  total_balance: number; // previous_balance + bill
  closing_balance: number; // previous_balance + bill - paid
  memo_due: number; // bill - paid
}

export interface PartyLedgerResult {
  opening_due: number;
  current_due: number;
  memos: Map<number, MemoBalanceSnapshot>;
}

interface TimelineEvent {
  kind: 'memo' | 'payment';
  date: string;
  ts: string;
  id: number;
  memo?: PartyMemoInput;
  payment?: PartyPaymentInput;
}

function normalizeTs(date: string, ts?: string | null, fallbackSuffix = '00:00:00'): string {
  const s = String(ts || '').trim();
  if (s.length >= 16) return s.slice(0, 19).replace('T', ' ');
  return `${date} ${fallbackSuffix}`;
}

function compareEvents(a: TimelineEvent, b: TimelineEvent): number {
  const dCmp = a.date.localeCompare(b.date);
  if (dCmp !== 0) return dCmp;
  // Both memos on the same date: deterministic by memo id ASC (e.g. #137 before #138)
  if (a.kind === 'memo' && b.kind === 'memo') return a.id - b.id;
  // Both payments on the same date: deterministic by payment id ASC
  if (a.kind === 'payment' && b.kind === 'payment') return a.id - b.id;
  // Memo vs payment on the same date: order by actual timestamp so morning payment precedes afternoon memo
  const tsCmp = a.ts.localeCompare(b.ts);
  if (tsCmp !== 0) return tsCmp;
  // Final deterministic tie-breaker: memo first, then payment
  return a.kind === 'memo' ? -1 : 1;
}

/**
 * Pure deterministic chronological party ledger replay.
 * Computes exact Previous Due, Total, and Closing Due for every memo in strict
 * chronological order, plus the party's live current_due (supporting negative Advances).
 */
export function computePartyLedger(
  openingDue: number,
  memos: PartyMemoInput[],
  payments: PartyPaymentInput[]
): PartyLedgerResult {
  const events: TimelineEvent[] = [
    ...memos.map((m) => ({
      kind: 'memo' as const,
      date: String(m.date || '').slice(0, 10),
      ts: normalizeTs(String(m.date || '').slice(0, 10), m.created_at, '00:00:00'),
      id: Number(m.id),
      memo: m,
    })),
    ...payments.map((p) => ({
      kind: 'payment' as const,
      date: String(p.date || '').slice(0, 10),
      ts: normalizeTs(String(p.date || '').slice(0, 10), p.created_at, '23:59:59'),
      id: Number(p.id),
      payment: p,
    })),
  ];

  events.sort(compareEvents);

  let running = round2(openingDue);
  const memoMap = new Map<number, MemoBalanceSnapshot>();

  for (const ev of events) {
    if (ev.kind === 'memo' && ev.memo) {
      const prev = round2(running);
      const bill = round2(ev.memo.bill);
      const paid = round2(ev.memo.paid);
      const total = round2(prev + bill);
      const closing = round2(total - paid);
      memoMap.set(ev.memo.id, {
        id: ev.memo.id,
        previous_balance: prev,
        total_balance: total,
        closing_balance: closing,
        memo_due: round2(bill - paid),
      });
      running = closing;
    } else if (ev.kind === 'payment' && ev.payment) {
      running = round2(running - Number(ev.payment.amount || 0));
    }
  }

  return {
    opening_due: round2(openingDue),
    current_due: round2(running),
    memos: memoMap,
  };
}

/**
 * Computes the exact chronological Previous Due strictly before a target memo's position
 * (used both for New Memo with any date and for Edit Memo even when date or party changes).
 */
export function computePreviousDueAtPosition(
  openingDue: number,
  memos: PartyMemoInput[],
  payments: PartyPaymentInput[],
  targetDate: string,
  excludeMemoId?: number | null
): number {
  const cleanDate = String(targetDate || '').slice(0, 10);
  const existing = excludeMemoId ? memos.find((m) => Number(m.id) === Number(excludeMemoId)) : undefined;
  const filteredMemos = excludeMemoId
    ? memos.filter((m) => Number(m.id) !== Number(excludeMemoId))
    : memos;

  // Insert a synthetic zero-value probe memo at the exact slot where this memo sits / will sit
  const probeId = excludeMemoId ? Number(excludeMemoId) : Number.MAX_SAFE_INTEGER;
  const probeTs =
    existing && String(existing.date || '').slice(0, 10) === cleanDate
      ? normalizeTs(cleanDate, existing.created_at, '00:00:00')
      : `${cleanDate} 23:59:59`;

  const withProbe: PartyMemoInput[] = [
    ...filteredMemos,
    { id: probeId, date: cleanDate, bill: 0, paid: 0, created_at: probeTs },
  ];

  const ledger = computePartyLedger(openingDue, withProbe, payments);
  return ledger.memos.get(probeId)?.previous_balance ?? round2(openingDue);
}

async function loadPartyEvents(
  db: D1Database,
  partyType: PartyType,
  partyId: number
): Promise<{ openingDue: number; memos: PartyMemoInput[]; payments: PartyPaymentInput[] }> {
  const partyTable = partyType === 'customer' ? 'customers' : 'suppliers';
  const memoQuery =
    partyType === 'customer'
      ? 'SELECT id, date, net_total as bill, paid_amount as paid, created_at FROM sales WHERE customer_id = ? ORDER BY date ASC, id ASC'
      : 'SELECT id, date, final_payable as bill, paid_amount as paid, created_at FROM purchases WHERE supplier_id = ? ORDER BY date ASC, id ASC';

  const [partyRow, memosRes, payRes] = await Promise.all([
    db.prepare(`SELECT COALESCE(opening_due, 0) as opening_due FROM ${partyTable} WHERE id = ?`).bind(partyId).first<{ opening_due: number }>(),
    db.prepare(memoQuery).bind(partyId).all<PartyMemoInput>(),
    db
      .prepare(
        `SELECT id,
                substr(COALESCE(NULLIF(paid_at, ''), created_at), 1, 10) as date,
                amount,
                COALESCE(NULLIF(paid_at, ''), created_at) as created_at
         FROM party_payments
         WHERE party_type = ? AND party_id = ? AND payment_type != 'cash_paid'
         ORDER BY date ASC, id ASC`
      )
      .bind(partyType, partyId)
      .all<PartyPaymentInput>(),
  ]);

  return {
    openingDue: Number(partyRow?.opening_due ?? 0),
    memos: memosRes.results,
    payments: payRes.results,
  };
}

/**
 * Computes exact chronological Previous Due & live current due for a single party at a specific date/memo.
 */
export async function getPreviousDueForMemo(
  db: D1Database,
  opts: { partyType: PartyType; partyId: number; date: string; excludeMemoId?: number | null }
): Promise<{ previous_due: number; current_due: number }> {
  const { openingDue, memos, payments } = await loadPartyEvents(db, opts.partyType, opts.partyId);
  const full = computePartyLedger(openingDue, memos, payments);
  const previousDue = computePreviousDueAtPosition(
    openingDue,
    memos,
    payments,
    opts.date,
    opts.excludeMemoId
  );
  return {
    previous_due: previousDue,
    current_due: full.current_due,
  };
}

/**
 * Computes exact chronological Previous/Closing Due for a single existing memo ID.
 */
export async function getMemoLedgerSnapshot(
  db: D1Database,
  partyType: PartyType,
  partyId: number,
  memoId: number
): Promise<MemoBalanceSnapshot | null> {
  const { openingDue, memos, payments } = await loadPartyEvents(db, partyType, partyId);
  const ledger = computePartyLedger(openingDue, memos, payments);
  return ledger.memos.get(memoId) ?? null;
}

/**
 * Bulk chronological ledger computation for ALL customers or ALL suppliers (3 queries total, zero N+1).
 * Used by GET /api/sales and GET /api/purchases history lists.
 */
export async function computeAllPartyMemosLedger(
  db: D1Database,
  partyType: PartyType
): Promise<Map<number, MemoBalanceSnapshot>> {
  const partyTable = partyType === 'customer' ? 'customers' : 'suppliers';
  const memoQuery =
    partyType === 'customer'
      ? 'SELECT id, customer_id as party_id, date, net_total as bill, paid_amount as paid, created_at FROM sales WHERE customer_id IS NOT NULL ORDER BY date ASC, id ASC'
      : 'SELECT id, supplier_id as party_id, date, final_payable as bill, paid_amount as paid, created_at FROM purchases WHERE supplier_id IS NOT NULL ORDER BY date ASC, id ASC';

  const [partiesRes, memosRes, paysRes] = await Promise.all([
    db.prepare(`SELECT id, COALESCE(opening_due, 0) as opening_due FROM ${partyTable}`).all<{ id: number; opening_due: number }>(),
    db.prepare(memoQuery).all<PartyMemoInput & { party_id: number }>(),
    db
      .prepare(
        `SELECT id, party_id,
                substr(COALESCE(NULLIF(paid_at, ''), created_at), 1, 10) as date,
                amount,
                COALESCE(NULLIF(paid_at, ''), created_at) as created_at
         FROM party_payments
         WHERE party_type = ? AND payment_type != 'cash_paid'
         ORDER BY date ASC, id ASC`
      )
      .bind(partyType)
      .all<PartyPaymentInput & { party_id: number }>(),
  ]);

  const openingByParty = new Map<number, number>();
  for (const p of partiesRes.results) openingByParty.set(p.id, Number(p.opening_due || 0));

  const memosByParty = new Map<number, PartyMemoInput[]>();
  for (const m of memosRes.results) {
    if (!memosByParty.has(m.party_id)) memosByParty.set(m.party_id, []);
    memosByParty.get(m.party_id)!.push(m);
  }

  const paysByParty = new Map<number, PartyPaymentInput[]>();
  for (const p of paysRes.results) {
    if (!paysByParty.has(p.party_id)) paysByParty.set(p.party_id, []);
    paysByParty.get(p.party_id)!.push(p);
  }

  const allMemos = new Map<number, MemoBalanceSnapshot>();
  for (const [partyId, pMemos] of memosByParty.entries()) {
    const ledger = computePartyLedger(
      openingByParty.get(partyId) ?? 0,
      pMemos,
      paysByParty.get(partyId) ?? []
    );
    for (const [memoId, snap] of ledger.memos.entries()) {
      allMemos.set(memoId, snap);
    }
  }
  return allMemos;
}

/**
 * Replays and persists chronological balances for one or more parties after a Create/Edit/Payment/Return:
 * - For customers: updates `sales.previous_balance`, `sales.total_receivable`, `sales.closing_balance`
 *   on every memo whose running balance changed, AND syncs `customers.current_due`.
 * - For suppliers: syncs `suppliers.current_due` cleanly.
 * Returns count of other memos whose balances were updated in the cascade.
 */
export async function recalculatePartyLedger(
  db: D1Database,
  partyType: PartyType,
  partyIds: Array<number | null | undefined>,
  triggerMemoId?: number | null
): Promise<{ affected_later_memos_count: number }> {
  const uniqueIds = Array.from(new Set(partyIds.map((x) => Number(x || 0)).filter((n) => n > 0)));
  if (uniqueIds.length === 0) return { affected_later_memos_count: 0 };

  let affectedLaterCount = 0;

  for (const partyId of uniqueIds) {
    const { openingDue, memos, payments } = await loadPartyEvents(db, partyType, partyId);
    const ledger = computePartyLedger(openingDue, memos, payments);

    const stmts: D1PreparedStatement[] = [];
    if (partyType === 'customer') {
      // Load existing stored values to count real cascading changes on other memos
      const { results: storedSales } = await db
        .prepare('SELECT id, previous_balance, closing_balance FROM sales WHERE customer_id = ?')
        .bind(partyId)
        .all<{ id: number; previous_balance: number; closing_balance: number }>();
      const storedMap = new Map(storedSales.map((s) => [s.id, s]));

      for (const snap of ledger.memos.values()) {
        const oldRow = storedMap.get(snap.id);
        const changed =
          !oldRow ||
          Math.abs(Number(oldRow.previous_balance || 0) - snap.previous_balance) >= 0.01 ||
          Math.abs(Number(oldRow.closing_balance || 0) - snap.closing_balance) >= 0.01;
        if (changed) {
          stmts.push(
            db
              .prepare(
                'UPDATE sales SET previous_balance = ?, total_receivable = ?, closing_balance = ? WHERE id = ?'
              )
              .bind(snap.previous_balance, snap.total_balance, snap.closing_balance, snap.id)
          );
          if (triggerMemoId && snap.id !== triggerMemoId) {
            affectedLaterCount++;
          }
        }
      }
      stmts.push(
        db.prepare('UPDATE customers SET current_due = ? WHERE id = ?').bind(ledger.current_due, partyId)
      );
    } else {
      // Count memos chronologically after triggerMemoId (for user feedback)
      if (triggerMemoId) {
        const triggerSnap = memos.find((m) => m.id === triggerMemoId);
        if (triggerSnap) {
          affectedLaterCount += memos.filter(
            (m) =>
              m.id !== triggerMemoId &&
              (m.date > triggerSnap.date || (m.date === triggerSnap.date && m.id > triggerMemoId))
          ).length;
        }
      }
      stmts.push(
        db.prepare('UPDATE suppliers SET current_due = ? WHERE id = ?').bind(ledger.current_due, partyId)
      );
    }

    if (stmts.length > 0) {
      await db.batch(stmts);
    }
  }

  return { affected_later_memos_count: affectedLaterCount };
}
