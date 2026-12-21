const round2 = (n: number) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

/**
 * Computes the net cash flow strictly AFTER a given date (`date > afterDate`)
 * using the exact same inclusion rules as T-Account Cash Book and Day-Book,
 * so historical closing balances can be reconstructed accurately by working
 * backwards from the live current balances in `accounts.opening_balance`.
 */
export async function getNetCashFlowAfterDate(db: D1Database, afterDate: string): Promise<number> {
  const [salesRow, purRow, expRow, capRow, payRow, retRow, mobRow, cardRow] = await Promise.all([
    db
      .prepare('SELECT COALESCE(SUM(paid_amount), 0) as t FROM sales WHERE date > ? AND paid_amount > 0')
      .bind(afterDate)
      .first<{ t: number }>(),
    db
      .prepare('SELECT COALESCE(SUM(paid_amount), 0) as t FROM purchases WHERE date > ? AND paid_amount > 0')
      .bind(afterDate)
      .first<{ t: number }>(),
    db
      .prepare(
        "SELECT COALESCE(SUM(CASE WHEN accounting_type = 'owner_capital' THEN amount ELSE -amount END), 0) as t FROM expenses WHERE date > ?"
      )
      .bind(afterDate)
      .first<{ t: number }>(),
    db
      .prepare('SELECT COALESCE(SUM(amount), 0) as t FROM capital_entries WHERE date > ?')
      .bind(afterDate)
      .first<{ t: number }>()
      .catch(() => ({ t: 0 })),
    db
      .prepare(
        `SELECT COALESCE(SUM(CASE WHEN party_type = 'customer' THEN amount ELSE -amount END), 0) as t
         FROM party_payments
         WHERE substr(COALESCE(NULLIF(paid_at, ''), created_at), 1, 10) > ?
           AND payment_type != 'cash_paid'
           AND COALESCE(memo_type, '') != 'return'`
      )
      .bind(afterDate)
      .first<{ t: number }>(),
    db
      .prepare(
        `SELECT COALESCE(SUM(CASE WHEN return_type = 'purchase_return' THEN total_amount ELSE -total_amount END), 0) as t
         FROM returns
         WHERE date > ? AND refund_method = 'cash_refund'`
      )
      .bind(afterDate)
      .first<{ t: number }>()
      .catch(() => ({ t: 0 })),
    db
      .prepare(
        `SELECT COALESCE(SUM(
           CASE
             WHEN sub_type = 'cash_out' THEN -cash_amount
             WHEN tx_type = 'sale' THEN cash_amount
             WHEN tx_type = 'load' THEN -cash_amount
             ELSE 0
           END
         ), 0) as t
         FROM mobile_transactions
         WHERE date > ? AND status = 'completed' AND cash_amount > 0`
      )
      .bind(afterDate)
      .first<{ t: number }>()
      .catch(() => ({ t: 0 })),
    db
      .prepare(
        `SELECT COALESCE(SUM(CASE WHEN tx_type = 'sell' THEN paid_amount ELSE -paid_amount END), 0) as t
         FROM card_transactions
         WHERE date > ? AND paid_amount > 0`
      )
      .bind(afterDate)
      .first<{ t: number }>()
      .catch(() => ({ t: 0 })),
  ]);

  return round2(
    Number(salesRow?.t || 0) -
      Number(purRow?.t || 0) +
      Number(expRow?.t || 0) +
      Number(capRow?.t || 0) +
      Number(payRow?.t || 0) +
      Number(retRow?.t || 0) +
      Number(mobRow?.t || 0) +
      Number(cardRow?.t || 0)
  );
}
