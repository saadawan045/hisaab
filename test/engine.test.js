// Run: node --test
// notifications are tested in notifications.test.js
// The messages are WRITTEN BY HAND in the usual style of bank alerts, not copied from real ones.
// Add real messages (with names and numbers changed) as you collect them.
const test = require('node:test');
const assert = require('node:assert');
const E = require('../app/assets/engine.js');

// sender, body, direction, rupees, optional extras
const READ = [
  ['HBL', 'Dear Customer, PKR 2,500.00 has been debited from your A/C 1234***89 at IMTIAZ SUPER MARKET on 05-Dec-26. Avl Bal: PKR 14,200.50', 'out', 2500, { who: 'IMTIAZ SUPER MARKET' }],
  ['Meezan', 'PKR 45,000.00 credited to your account 0123 from ACME TEXTILES as salary on 01-Dec-2026. Balance PKR 47,310.00', 'in', 45000, { who: 'ACME TEXTILES' }],
  ['8558', 'You have received Rs. 1,500 from ALI RAZA 0300****567. Your new JazzCash balance is Rs. 1,820.44. TID: 012345678901', 'in', 1500, { who: 'ALI RAZA', ref: '012345678901' }],
  ['8558', 'You have sent Rs 3000.00 to SANA BIBI. Fee: Rs 15.50. Balance: Rs 200.00. Trx ID 55667788990', 'out', 3000, { who: 'SANA BIBI', f: 1550 }],
  ['3737', 'Trx ID 22334455667. Rs. 500.00 paid to K-Electric. Fee: Rs. 0.00. New balance: Rs. 90.10', 'out', 500, { f: 0, ref: '22334455667' }],
  ['UBL', 'Cash withdrawal of Rs.10,000 from ATM LIBERTY MARKET on 03-Dec. Charges Rs.23.44. Available balance Rs.5,000', 'out', 10000, { kind: 'cash', f: 2344 }],
  ['MCB', 'Rs. 20000 has been transferred to your account 4455 via Raast from USMAN KHAN.', 'in', 20000, { who: 'USMAN KHAN' }],
  ['Alfalah', 'Your card ending 4455 was charged PKR 1,299 at DARAZ on 09/12/26', 'out', 1299, { who: 'DARAZ' }],
  ['HBL', 'Your A/C was debited by 750/- on 2 Dec. Never share your PIN or OTP with anyone.', 'out', 750],
  ['UBL', 'Transaction of Rs. 900 has been reversed in your account.', 'in', 900]
];

const IGNORE = [
  ['HBL', '482913 is your OTP for purchase of PKR 5,000 at DARAZ. Do not share it.'],
  ['HBL', 'Your OTP code is 4821 for payment of Rs. 700'],
  ['Zong', 'Get Rs. 500 discount! Dial *123# and win big prizes'],
  ['KE', 'Your bill of Rs. 6,420 is due on 15-Dec. Last date for payment 20-Dec.'],
  ['UBL', 'Your payment of Rs. 1,000 was declined due to insufficient balance.'],
  ['8558', 'Apply for a loan up to Rs. 50,000 and get paid instantly'],
  ['+923001234567', 'Bhai kal milte hain, 5 bajay'],
  ['HBL', 'Your available balance is PKR 12,000']
];

READ.forEach(([s, b, d, rs, extra]) => test('reads: ' + b.slice(0, 50), () => {
  const p = E.parse(s, b);
  assert.ok(p, 'not recognised');
  assert.equal(p.d, d);
  assert.equal(p.a, Math.round(rs * 100));
  assert.equal(p.why, '');
  for (const k in extra || {}) assert.equal(p[k], extra[k], k);
}));

IGNORE.forEach(([s, b]) => test('ignores: ' + b.slice(0, 50), () => assert.equal(E.parse(s, b), null)));

test('payment message from a personal number is flagged and not counted', () => {
  const s = E.newState(), t = new Date(2026, 11, 10).getTime();
  E.addMessages(s, [{ s: '+923451234567', b: 'You have received Rs. 25,000 from JazzCash. TID 99887766554', t }]);
  assert.equal(s.tx[0].why, 'fake');
  assert.equal(E.summary(s, t).in, 0);
});

test('biller thank-you is asked about, not counted', () => {
  assert.equal(E.parse('KE', 'Your payment of Rs. 6,420 has been received. Thank you.').why, 'unsure');
});

test('safety footer does not hide a payment; a failed transfer is asked about', () => {
  assert.equal(E.parse('HBL', 'PKR 900 debited from your account. If you cannot recognize this transaction call 111.').why, '');
  assert.equal(E.parse('HBL', 'Rs. 900 transferred to ALI has failed').why, 'unsure');
});

const T = new Date(2026, 11, 10, 12).getTime(), M = 60000;
const out = (s, rs, t, tail) => ({ s, t, b: `Rs. ${rs} has been debited from your account. ${tail || ''}` });
const inn = (s, rs, t, tail) => ({ s, t, b: `Rs. ${rs} has been credited to your account. ${tail || ''}` });

test('same alert twice counts once; re-reading the inbox adds nothing', () => {
  const s = E.newState(), a = out('HBL', 500, T), b = out('HBL', 500, T + M);
  assert.equal(E.addMessages(s, [a, b]), 1);
  assert.equal(E.addMessages(s, [a, b]), 0);
});

test('two real payments of equal size both count', () => {
  const s = E.newState();
  E.addMessages(s, [out('HBL', 100, T, 'Ref 1000001'), out('HBL', 100, T + M, 'Ref 1000002')]);
  assert.equal(E.summary(s, T).out, 20000);
});

test('moving own money between accounts is neither income nor spending', () => {
  const s = E.newState();
  E.addMessages(s, [out('HBL', 5000, T, 'Fee Rs. 10'), inn('8558', 5000, T + M)]);
  const r = E.summary(s, T);
  assert.equal(r.in, 0);
  assert.equal(r.out, 1000);
});

test('one payment reported by two companies is asked about', () => {
  const s = E.newState();
  E.addMessages(s, [out('HBL', 700, T), out('8558', 700, T + M)]);
  assert.equal(E.summary(s, T).ask.length, 1);
  assert.equal(E.summary(s, T).out, 70000);
});

test('biller thank-you for a payment already counted says so', () => {
  const s = E.newState();
  E.addMessages(s, [out('HBL', 6420, T), { s: 'KE', t: T + 60 * M, b: 'Your payment of Rs. 6,420 has been received. Thank you.' }]);
  assert.equal(s.tx[1].why, 'twice');
});

test('ATM cash is not spending until cash spending is entered', () => {
  const s = E.newState();
  E.addMessages(s, [{ s: 'UBL', t: T, b: 'Cash withdrawal of Rs. 10,000 from ATM' }]);
  E.addByHand(s, { a: 300000, d: 'out', cat: 'food', t: T });
  const r = E.summary(s, T);
  assert.equal(r.out, 300000);
  assert.equal(r.cashLeft, 700000);
});

test('correcting a category is remembered for that name', () => {
  const s = E.newState();
  E.addMessages(s, [{ s: '8558', t: T, b: 'You have sent Rs 300 to BILAL AHMED. TID 1000001' }]);
  E.setCategory(s, s.tx[0].id, 'school');
  E.addMessages(s, [{ s: '8558', t: T + 99 * M, b: 'You have sent Rs 400 to BILAL AHMED. TID 1000002' }]);
  assert.equal(s.tx[1].cat, 'school');
});

test('udhaar is tracked per person and is not spending', () => {
  const s = E.newState();
  E.addByHand(s, { a: 50000, d: 'out', kind: 'udhaar', who: 'Ali', t: T });
  E.addByHand(s, { a: 20000, d: 'in', kind: 'udhaar', who: 'ali ', t: T });
  assert.equal(E.people(s)[0].bal, 30000);
  assert.equal(E.summary(s, T).out, 0);
  assert.equal(E.summary(s, T).in, 0);
});

const R = 100, total = (p) => p.save + Object.values(p.t).reduce((a, b) => a + b, 0);
const input = (income, fixed, people, own) => ({ income: income * R, people: people || 1, own: own || {},
  fixed: { home: (fixed.home || 0) * R, bills: (fixed.bills || 0) * R, school: 0, committee: 0 } });

test('plan gives every rupee one place, at any income', () => {
  for (const income of [1000, 15000, 37000, 45000, 120000, 900000])
    for (const people of [1, 4, 12])
      for (const home of [0, 5000, 14990]) {
        const s = E.newState();
        E.setPlan(s, input(income, { home }, people), T);
        const p = s.plan;
        if (home > income) { assert.equal(p.short, (home - income) * R); continue; }
        assert.equal(total(p), income * R, `${income}/${people}/${home}`);
        for (const k in p.t) assert.ok(p.t[k] >= 0 && Number.isInteger(p.t[k]));
        assert.ok(p.save >= 0);
      }
});

test('bigger family gets more food money; tight months cut wants before food', () => {
  const a = E.newState(), b = E.newState();
  E.setPlan(a, input(45000, { home: 15000 }, 1), T);
  E.setPlan(b, input(45000, { home: 15000 }, 6), T);
  assert.ok(b.plan.t.food > a.plan.t.food);
  assert.ok(b.plan.t.shop < a.plan.t.shop);
  assert.equal(b.plan.t.food, 1950000);
});

test('own amount is kept exactly', () => {
  const s = E.newState();
  E.setPlan(s, input(45000, { home: 15000 }, 4, { travel: 777700 }), T);
  assert.equal(s.plan.t.travel, 777700);
  assert.equal(total(s.plan), 45000 * R);
});

test('plan learns income and habits from full past months only', () => {
  const s = E.newState(), nov = d => new Date(2026, 10, d, 12).getTime();
  E.addByHand(s, { a: 5000000, d: 'in', cat: 'salary', t: nov(1) });
  E.addByHand(s, { a: 1500000, d: 'out', cat: 'home', t: nov(2) });
  assert.equal(E.guess(s, T).income, 5000000);
  assert.equal(E.guess(s, T).cats.home, 1500000);
  const late = E.newState();
  E.addByHand(late, { a: 5000000, d: 'in', cat: 'salary', t: nov(20) });
  assert.equal(E.guess(late, T).income, 0);
});

test('safe today leaves rent alone, and paying rent does not change it', () => {
  const s = E.newState();            // 10 December: 22 days left including today
  E.setPlan(s, input(45000, { home: 15000 }, 4), T);
  const before = E.planView(s, T).safe;
  E.addByHand(s, { a: 1500000, d: 'out', cat: 'home', t: T });
  assert.equal(E.planView(s, T).safe, before);
  E.addByHand(s, { a: 30000, d: 'out', cat: 'food', t: T });
  assert.equal(E.planView(s, T).safe, before - 30000);
  E.addByHand(s, { a: 220000, d: 'out', cat: 'home', t: T });   // rent went over: comes out of daily money
  assert.equal(E.planView(s, T).safe, before - 30000 - 10000);
});

test('overspending is pointed out and a new month refreshes the plan', () => {
  const s = E.newState();
  E.setPlan(s, input(45000, { home: 15000 }, 4), T);
  E.addByHand(s, { a: 900000, d: 'out', cat: 'shop', t: T });
  assert.equal(E.planView(s, T).worst.c, 'shop');
  assert.equal(E.planView(s, T).worst.state, 'over');
  assert.equal(E.refreshPlan(s, T), false);
  assert.equal(E.refreshPlan(s, new Date(2027, 0, 1).getTime()), true);
  assert.equal(total(s.plan), 45000 * R);
});

test('month story', () => {
  const s = E.newState(), nov = d => new Date(2026, 10, d, 12).getTime();
  assert.equal(E.story(s, nov(1), T), null);
  E.addByHand(s, { a: 5000000, d: 'in', cat: 'salary', t: nov(1) });
  E.addByHand(s, { a: 100000, d: 'out', cat: 'food', who: 'Cafe', t: nov(3) });
  E.addByHand(s, { a: 200000, d: 'out', cat: 'food', who: 'cafe', t: nov(9) });
  E.addByHand(s, { a: 100000, d: 'out', cat: 'travel', t: nov(9) });
  const r = E.story(s, nov(15), T);
  assert.equal(r.out, 400000);
  assert.deepEqual(r.big, { day: 9, a: 300000 });
  assert.equal(r.quiet, 28);
  assert.equal(r.top.c, 'food');
  assert.equal(r.top.pc, 75);
  assert.equal(r.place.n, 2);
  assert.equal(r.type, 'saver');
  assert.equal(r.before, 0);
});

test('confirming a flagged message counts it and drops its text', () => {
  const s = E.newState();
  E.addMessages(s, [{ s: 'KE', t: T, b: 'Your payment of Rs. 6,420 has been received. Thank you.' }]);
  E.confirm(s, s.tx[0].id, 'out');
  assert.equal(E.summary(s, T).out, 642000);
  assert.equal(s.tx[0].body, undefined);
});

test('backup round-trips; damaged backups are refused', () => {
  const s = E.newState();
  s.lang = 'ur';
  E.setPlan(s, input(45000, { home: 15000 }, 4, { food: 1000000 }), T);
  E.addByHand(s, { a: 100, d: 'out', t: T });
  E.addMessages(s, [out('HBL', 500, T)]);
  assert.deepEqual(E.readBackup(JSON.stringify(s)), s);
  assert.equal(E.readBackup('{"v":1'), null);
  assert.equal(E.readBackup('{"v":1,"tx":[{"id":"x","a":"5"}]}'), null);
});

test('money text', () => {
  assert.equal(E.toPaisa('1,234.5'), 123450);
  assert.equal(E.toPaisa('abc'), 0);
  assert.equal(E.format(123456789), 'Rs 1,234,567.89');
  assert.equal(E.format(-5000), '-Rs 50');
});
