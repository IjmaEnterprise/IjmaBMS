import assert from 'node:assert/strict';
import { validateJournalLines, toPaisa, fromPaisa } from './src/lib/journal.ts';

// 1. Paisa conversion
assert.equal(toPaisa(100.5), 10050);
assert.equal(fromPaisa(10050), 100.5);

// 2. Balanced entry passes
const res = validateJournalLines([
  { account_id: 1, dr_paisa: 10050, cr_paisa: 0 },
  { account_id: 15, dr_paisa: 0, cr_paisa: 10050 },
]);
assert.deepEqual(res, { totalDr: 10050, totalCr: 10050 });

// 3. Unbalanced entry is rejected
assert.throws(
  () =>
    validateJournalLines([
      { account_id: 1, dr_paisa: 10000, cr_paisa: 0 },
      { account_id: 15, dr_paisa: 0, cr_paisa: 9900 },
    ]),
  /Unbalanced journal entry/
);

// 4. Single-line entry is rejected
assert.throws(
  () => validateJournalLines([{ account_id: 1, dr_paisa: 1000, cr_paisa: 0 }]),
  /at least 2 lines/
);

// 5. Float paisa is rejected
assert.throws(
  () =>
    validateJournalLines([
      { account_id: 1, dr_paisa: 10.5, cr_paisa: 0 },
      { account_id: 15, dr_paisa: 0, cr_paisa: 10.5 },
    ]),
  /integer paisa/
);

console.log('ALL JOURNAL ENGINE TESTS PASSED');
