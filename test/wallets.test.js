const test = require('node:test');
const assert = require('node:assert');
const E = require('../app/assets/engine.js');
const Banks = require('../app/assets/banks.js');
const T = new Date(2026, 11, 10, 12).getTime(), M = 60000, NAYA = 'com.nayapay.app';
const note = (b, t, p = NAYA, s = 'NayaPay') => ({ p, s, b, t });
const w = (s, k) => E.wallets(s, T + 99 * M).find(x => x.k === k);

test('every bank has a name', () => { for (const k of Object.values(Banks.APPS).concat(Banks.SENDERS.map(x => x[0]))) assert.ok(Banks.NAMES[k], k); });

test('each payment knows its bank, by app or SMS', () => {
  const s = E.newState();
  E.addMessages(s, [note('You sent PKR 500 to Bilal', T), { s: 'HBL', b: 'PKR 700 debited from your account', t: T + 20 * M }, { s: '4250', b: 'PKR 90 debited from your account', t: T + 40 * M }]);
  assert.deepEqual(s.tx.map(x => E.account(s, x).name), ['NayaPay', 'HBL', '4250']);
  s.links['4250'] = 'hbl';
  assert.equal(w(s, 'hbl').out, 79000);
});

test('typed balance is the start, then alerts move it', () => {
  const s = E.newState();
  s.bal.nayapay = { a: 1000000, t: T };
  E.addMessages(s, [note('You sent PKR 500 to Bilal', T + M), note('You received PKR 200 from Ali', T + 2 * M), note('You sent PKR 9,000 to Old', T - M)]);
  assert.equal(w(s, 'nayapay').bal, 970000);
});

test('a balance written in an alert wins when newer', () => {
  const s = E.newState();
  s.bal.nayapay = { a: 1000000, t: T };
  E.addMessages(s, [note('You sent PKR 500 to Bilal. Available balance PKR 7,000', T + M), note('You sent PKR 100 to Bilal', T + 2 * M)]);
  assert.equal(w(s, 'nayapay').bal, 690000);
});

test('ATM cash moves from bank to cash; cash spending lowers it', () => {
  const s = E.newState();
  s.bal = { cash: { a: 0, t: T }, ubl: { a: 2000000, t: T } };
  E.addMessages(s, [{ s: 'UBL', b: 'Cash withdrawal of Rs. 10,000 from ATM', t: T + M }]);
  E.addByHand(s, { a: 30000, d: 'out', t: T + 2 * M });
  assert.equal(w(s, 'ubl').bal, 1000000);
  assert.equal(w(s, 'cash').bal, 970000);
});

test('a hand entry can belong to a wallet instead of cash', () => {
  const s = E.newState();
  E.addByHand(s, { a: 30000, d: 'out', t: T, from: 'nayapay' });
  assert.equal(w(s, 'nayapay').out, 30000);
  assert.equal(E.summary(s, T).out, 30000);
});

test('own transfer shows both ends and is deleted and restored whole', () => {
  const s = E.newState();
  E.addMessages(s, [{ s: 'HBL', b: 'PKR 5,000 debited from your account', t: T }, note('You received PKR 5,000 from Me', T + M)]);
  assert.equal(s.tx[0].mate, s.tx[1].id);
  assert.equal(w(s, 'hbl').out, 500000);
  assert.equal(w(s, 'nayapay').in, 500000);
  const gone = E.remove(s, s.tx[1].id);
  assert.equal(gone.length, 2);
  assert.equal(s.tx.length, 0);
});

test('bank alert without "Rs", or without a known verb, is asked about instead of lost', () => {
  for (const b of ['You received 500 from Ali', 'Transaction completed: PKR 500 - Imtiaz']) {
    const s = E.newState();
    E.addMessages(s, [note(b, T)]);
    assert.equal(s.tx.length, 1, b);
    assert.equal(s.tx[0].a, 50000);
    assert.equal(s.tx[0].why, 'unsure');
  }
  assert.equal(E.parse('Shop', 'You received 500 from Ali', true, false), null);
});

test('skipped bank alerts can be seen and counted; codes are never kept', () => {
  const s = E.newState();
  E.addMessages(s, [note('Enjoy your day! PKR 500 went to Ali', T), note('Your OTP is 445566 for PKR 900', T + M)]);
  assert.equal(s.tx.length, 0);
  assert.equal(s.skipped.length, 1);
  assert.equal(E.guessAmount(s.skipped[0].b), 50000);
  E.countSkipped(s, 0, 'out', 50000);
  assert.equal(E.summary(s, T).out, 50000);
  assert.equal(E.account(s, s.tx[0]).name, 'NayaPay');
  assert.equal(s.skipped.length, 0);
  assert.equal(s.heard[NAYA].t, T + M);
});

test('wallet data survives a backup', () => {
  const s = E.newState();
  s.lang = 'en';
  s.bal.cash = { a: 500, t: T };
  E.addMessages(s, [note('Enjoy! PKR 500 went to Ali', T), note('You sent PKR 500 to Bilal. Balance PKR 7,000', T + M)]);
  assert.deepEqual(E.readBackup(JSON.stringify(s)), s);
});
