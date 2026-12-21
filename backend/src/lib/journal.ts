export interface JournalLineInput {
  account_id: number;
  dr_paisa: number;
  cr_paisa: number;
  party_type?: 'customer' | 'supplier' | null;
  party_id?: number | null;
  note?: string;
}

export interface JournalEntryInput {
  voucher_no: string;
  date: string;
  voucher_type: string;
  source_table?: string;
  source_id?: number;
  description?: string;
  created_by?: number;
  lines: JournalLineInput[];
}

export const toPaisa = (bdt: number): number => Math.round(Number(bdt || 0) * 100);
export const fromPaisa = (paisa: number): number => +(Number(paisa || 0) / 100).toFixed(2);

export function validateJournalLines(lines: JournalLineInput[]): { totalDr: number; totalCr: number } {
  if (!Array.isArray(lines) || lines.length < 2) {
    throw new Error('Journal entry must have at least 2 lines');
  }
  let totalDr = 0;
  let totalCr = 0;
  for (const l of lines) {
    if (!Number.isInteger(l.dr_paisa) || !Number.isInteger(l.cr_paisa)) {
      throw new Error('Amounts must be integer paisa');
    }
    if (l.dr_paisa < 0 || l.cr_paisa < 0) {
      throw new Error('Debit and credit cannot be negative');
    }
    if ((l.dr_paisa > 0 && l.cr_paisa > 0) || (l.dr_paisa === 0 && l.cr_paisa === 0)) {
      throw new Error('Each line must have either dr_paisa > 0 OR cr_paisa > 0');
    }
    totalDr += l.dr_paisa;
    totalCr += l.cr_paisa;
  }
  if (totalDr <= 0 || totalDr !== totalCr) {
    throw new Error(`Unbalanced journal entry: Dr (${totalDr}) != Cr (${totalCr})`);
  }
  return { totalDr, totalCr };
}

export async function assertPeriodOpen(db: D1Database, date: string): Promise<void> {
  const ym = date.slice(0, 7);
  const period = await db
    .prepare('SELECT status FROM accounting_periods WHERE year_month = ?')
    .bind(ym)
    .first<{ status: string }>();
  if (period?.status === 'locked') {
    throw new Error(`Accounting period ${ym} is locked`);
  }
}

export async function postJournalEntry(db: D1Database, input: JournalEntryInput): Promise<number> {
  await assertPeriodOpen(db, input.date);
  const { totalDr, totalCr } = validateJournalLines(input.lines);

  const res = await db
    .prepare(
      `INSERT INTO journal_entries (voucher_no, date, voucher_type, source_table, source_id, description, total_dr_paisa, total_cr_paisa, status, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'posted', ?)`
    )
    .bind(
      input.voucher_no,
      input.date,
      input.voucher_type,
      input.source_table ?? null,
      input.source_id ?? null,
      input.description ?? '',
      totalDr,
      totalCr,
      input.created_by ?? null
    )
    .run();

  const journalId = Number(res.meta.last_row_id);
  const stmts = input.lines.map((l) =>
    db
      .prepare(
        `INSERT INTO journal_lines (journal_id, account_id, dr_paisa, cr_paisa, party_type, party_id, note)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(journalId, l.account_id, l.dr_paisa, l.cr_paisa, l.party_type ?? null, l.party_id ?? null, l.note ?? '')
  );
  await db.batch(stmts);

  await db
    .prepare(
      `INSERT INTO audit_logs (user_id, action, entity_table, entity_id, voucher_no, new_json)
       VALUES (?, 'create', 'journal_entries', ?, ?, ?)`
    )
    .bind(input.created_by ?? null, journalId, input.voucher_no, JSON.stringify({ total_dr_paisa: totalDr, lines: input.lines.length }))
    .run();

  return journalId;
}

export async function reverseJournalEntry(
  db: D1Database,
  journalId: number,
  userId: number,
  reason: string
): Promise<number> {
  const orig = await db
    .prepare('SELECT * FROM journal_entries WHERE id = ?')
    .bind(journalId)
    .first<{ id: number; voucher_no: string; date: string; voucher_type: string; status: string }>();
  if (!orig) throw new Error('Journal entry not found');
  if (orig.status === 'reversed') throw new Error('Journal entry is already reversed');

  await assertPeriodOpen(db, orig.date);

  const { results: origLines } = await db
    .prepare('SELECT * FROM journal_lines WHERE journal_id = ?')
    .bind(journalId)
    .all<{ account_id: number; dr_paisa: number; cr_paisa: number; party_type: 'customer' | 'supplier' | null; party_id: number | null; note: string }>();

  const revVoucherNo = `REV-${orig.voucher_no}-${Date.now().toString().slice(-4)}`;
  const revId = await postJournalEntry(db, {
    voucher_no: revVoucherNo,
    date: new Date().toISOString().slice(0, 10),
    voucher_type: 'reversal',
    source_table: 'journal_entries',
    source_id: journalId,
    description: `Reversal of ${orig.voucher_no}: ${reason}`,
    created_by: userId,
    lines: origLines.map((l) => ({
      account_id: l.account_id,
      dr_paisa: l.cr_paisa,
      cr_paisa: l.dr_paisa,
      party_type: l.party_type,
      party_id: l.party_id,
      note: `Rev: ${l.note}`,
    })),
  });

  await db
    .prepare("UPDATE journal_entries SET status = 'reversed', reversed_by_id = ? WHERE id = ?")
    .bind(revId, journalId)
    .run();

  await db
    .prepare(
      `INSERT INTO audit_logs (user_id, action, entity_table, entity_id, voucher_no, new_json)
       VALUES (?, 'reverse', 'journal_entries', ?, ?, ?)`
    )
    .bind(userId, journalId, orig.voucher_no, JSON.stringify({ reversed_by_id: revId, reason }))
    .run();

  return revId;
}
