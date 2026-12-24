const round2 = (n: number) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

export type HolderType = 'member_deposit' | 'loan' | 'temporary_fund';
export type FundDirection = 'in' | 'out';

export interface FundHolderRow {
  id: number;
  name: string;
  phone: string;
  holder_type: HolderType;
  note: string;
  is_active: number;
  created_at?: string;
}

export interface FundTransactionRow {
  id: number;
  holder_id: number;
  holder_name?: string;
  holder_type?: string;
  date: string;
  direction: FundDirection;
  amount: number;
  account_id: number;
  account_name?: string;
  note: string;
  created_at?: string;
}

export interface FundHolderSummary extends FundHolderRow {
  total_in: number;
  total_out: number;
  remaining_liability: number;
  tx_count: number;
  status: 'active' | 'settled';
}

export interface FundStatementRow extends FundTransactionRow {
  running_liability: number;
}

/**
 * Aggregates deposits (in), returns (out), and remaining payable liability per member/lender.
 */
export function summarizeFundHolders(
  holders: FundHolderRow[],
  transactions: Array<{ holder_id: number; direction: FundDirection; amount: number }>
): {
  holders: FundHolderSummary[];
  total_in: number;
  total_out: number;
  total_liability: number;
  active_count: number;
} {
  const agg = new Map<number, { inSum: number; outSum: number; count: number }>();
  for (const tx of transactions || []) {
    const hid = Number(tx.holder_id);
    const amt = round2(Number(tx.amount || 0));
    if (amt <= 0) continue;
    const cur = agg.get(hid) || { inSum: 0, outSum: 0, count: 0 };
    if (tx.direction === 'in') cur.inSum = round2(cur.inSum + amt);
    else cur.outSum = round2(cur.outSum + amt);
    cur.count += 1;
    agg.set(hid, cur);
  }

  let totalIn = 0;
  let totalOut = 0;
  let totalLiability = 0;
  let activeCount = 0;

  const list: FundHolderSummary[] = holders
    .map((h) => {
      const a = agg.get(Number(h.id)) || { inSum: 0, outSum: 0, count: 0 };
      const rem = round2(a.inSum - a.outSum);
      totalIn = round2(totalIn + a.inSum);
      totalOut = round2(totalOut + a.outSum);
      totalLiability = round2(totalLiability + rem);
      if (rem > 0.005) activeCount += 1;
      return {
        ...h,
        total_in: a.inSum,
        total_out: a.outSum,
        remaining_liability: rem,
        tx_count: a.count,
        status: (rem > 0.005 ? 'active' : 'settled') as 'active' | 'settled',
      };
    })
    .sort((a, b) => b.remaining_liability - a.remaining_liability || a.name.localeCompare(b.name));

  return {
    holders: list,
    total_in: totalIn,
    total_out: totalOut,
    total_liability: totalLiability,
    active_count: activeCount,
  };
}

/**
 * Computes chronological running liability statement for a single member/lender.
 */
export function computeMemberStatement(transactions: FundTransactionRow[]): FundStatementRow[] {
  const sorted = [...transactions].sort((a, b) => {
    const dc = String(a.date || '').localeCompare(String(b.date || ''));
    return dc !== 0 ? dc : Number(a.id) - Number(b.id);
  });
  let running = 0;
  return sorted.map((t) => {
    const amt = round2(t.amount);
    running = round2(running + (t.direction === 'in' ? amt : -amt));
    return { ...t, amount: amt, running_liability: running };
  });
}

/**
 * Guard: cannot return more cash than the remaining held balance for a member/lender.
 */
export function validateFundReturn(remainingLiability: number, returnAmount: number): void {
  const amt = round2(returnAmount);
  const rem = round2(remainingLiability);
  if (!Number.isFinite(amt) || amt <= 0) {
    throw new Error('Amount must be greater than 0');
  }
  if (amt > rem + 0.01) {
    throw new Error(
      `Return amount ৳${amt.toFixed(2)} exceeds held balance ৳${rem.toFixed(2)} for this member`
    );
  }
}

/**
 * Idempotent table safeguard for environments before migration 0012 runs.
 */
export async function ensureLiabilityFundTables(db: D1Database): Promise<void> {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS fund_holders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        phone TEXT DEFAULT '',
        holder_type TEXT NOT NULL DEFAULT 'member_deposit'
          CHECK(holder_type IN ('member_deposit', 'loan', 'temporary_fund')),
        note TEXT DEFAULT '',
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`
    )
    .run();

  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS fund_transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        holder_id INTEGER NOT NULL REFERENCES fund_holders(id),
        date TEXT NOT NULL,
        direction TEXT NOT NULL CHECK(direction IN ('in', 'out')),
        amount REAL NOT NULL,
        account_id INTEGER NOT NULL DEFAULT 1,
        note TEXT DEFAULT '',
        user_id INTEGER,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`
    )
    .run();
}
