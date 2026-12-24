import assert from 'node:assert/strict';
import { calculateForwardLedger } from './src/lib/cashflow.ts';

const baseAccounts = [
  { id: 1, name: 'Cash in Hand', type: 'cash', is_active: 1 },
  { id: 2, name: 'Bank Account', type: 'bank', is_active: 1 },
  { id: 3, name: 'bKash', type: 'mfs', is_active: 1 },
  { id: 7, name: 'GP SIM', type: 'mfs', is_active: 1 },
];

// 1. Capital + Sales Cash + Due Recv + Purchase Return Refund - Purchases Paid - Due Paid - Costing - Sale Return Refund
{
  const res = calculateForwardLedger({
    accounts: baseAccounts,
    capital: [
      { account_id: 1, amount: 500000 },
      { account_id: 2, amount: 100000 },
    ],
    sales: [{ account_id: 1, amount: 30000 }],
    purchases: [{ account_id: 1, amount: 250000 }],
    expenses: [
      { account_id: 1, accounting_type: 'security_deposit', amount: 100000 },
      { account_id: 1, accounting_type: 'fixed_asset', amount: 20000 },
      { account_id: 1, accounting_type: 'operating_expense', amount: 5000 },
      { account_id: 1, accounting_type: 'owner_drawing', amount: 3000 },
    ],
    party_payments: [
      { account_id: 1, party_type: 'customer', amount: 12000 },
      { account_id: 1, party_type: 'supplier', amount: 40000 },
    ],
    returns: [
      { account_id: 1, return_type: 'purchase_return', amount: 2500 },
      { account_id: 1, return_type: 'sale_return', amount: 1500 },
    ],
    mobile: [
      // Load GP SIM 1030 by paying 1000 cash
      { tx_type: 'load', sub_type: 'sim_load', account_id: 7, source_account_id: 1, amount: 1030, commission: 30, cash_amount: 1000 },
      // Sell 400 recharge for 400 cash
      { tx_type: 'sale', sub_type: 'recharge', account_id: 7, source_account_id: 1, amount: 400, commission: 0, cash_amount: 400 },
    ],
    cards: [],
    transfers: [],
    reconciliations: [],
  });

  // Cash in Hand = 500000 + 30000 + 12000 + 2500 + 400 - 250000 - 100000 - 20000 - 5000 - 3000 - 40000 - 1500 - 1000 = 124400
  assert.equal(res.balances[1], 124400);
  assert.equal(res.balances[2], 100000);
  assert.equal(res.balances[7], 630);
  assert.equal(res.cash_and_bank_total, 224400);
  assert.equal(res.mfs_total, 630);
  assert.equal(res.all_liquid_total, 225030);
  assert.equal(res.cash_breakdown.capital_in, 600000);
  assert.equal(res.cash_breakdown.total_in - res.cash_breakdown.total_out, 224400);
}

// 2. Internal transfer Cash -> Bank preserves combined Cash & Bank total
{
  const res = calculateForwardLedger({
    accounts: baseAccounts,
    capital: [{ account_id: 1, amount: 50000 }],
    sales: [],
    purchases: [],
    expenses: [],
    party_payments: [],
    returns: [],
    mobile: [],
    cards: [],
    transfers: [
      { account_id: 1, direction: 'out', amount: 20000 },
      { account_id: 2, direction: 'in', amount: 20000 },
    ],
    reconciliations: [],
  });
  assert.equal(res.balances[1], 30000);
  assert.equal(res.balances[2], 20000);
  assert.equal(res.cash_and_bank_total, 50000);
}

// 3. bKash Cash-Out decreases Cash in Hand and increases bKash wallet by amount + commission
{
  const res = calculateForwardLedger({
    accounts: baseAccounts,
    capital: [{ account_id: 1, amount: 10000 }],
    sales: [],
    purchases: [],
    expenses: [],
    party_payments: [],
    returns: [],
    mobile: [
      { tx_type: 'sale', sub_type: 'cash_out', account_id: 3, source_account_id: 1, amount: 1000, commission: 18, cash_amount: 1000 },
    ],
    cards: [],
    transfers: [],
    reconciliations: [],
  });
  assert.equal(res.balances[1], 9000);
  assert.equal(res.balances[3], 1018);
  assert.equal(res.all_liquid_total, 10018);
}

// 4. Member Deposits & Loan Returns update Cash in Hand and breakdown accurately
{
  const res = calculateForwardLedger({
    accounts: baseAccounts,
    capital: [{ account_id: 1, amount: 100000 }],
    sales: [],
    purchases: [],
    expenses: [],
    party_payments: [],
    returns: [],
    mobile: [],
    cards: [],
    transfers: [],
    reconciliations: [],
    fund_transactions: [
      { account_id: 1, direction: 'in', amount: 50000 },
      { account_id: 2, direction: 'in', amount: 25000 },
      { account_id: 1, direction: 'out', amount: 20000 },
    ],
  });
  assert.equal(res.balances[1], 130000);
  assert.equal(res.balances[2], 25000);
  assert.equal(res.cash_and_bank_total, 155000);
  assert.equal(res.cash_breakdown.fund_deposit_in, 75000);
  assert.equal(res.cash_breakdown.fund_return_out, 20000);
  assert.equal(res.cash_breakdown.total_in - res.cash_breakdown.total_out, 155000);
}

console.log('ALL FORWARD CASH LEDGER UNIT TESTS PASSED');
