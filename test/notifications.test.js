// The alert texts are WRITTEN BY HAND in the style banking apps use, not copied from real ones.
// Replace or add real ones (names and numbers changed) as you collect them.
const test = require('node:test');
const assert = require('node:assert');
const E = require('../app/assets/engine.js');
const Banks = require('../app/assets/banks.js');
const T = new Date(2026, 11, 10, 12).getTime(), M = 60000;
const NAYA = 'com.nayapay.app', HBL = 'com.hbl.android.hblmobilebanking';
const app = (p, b, t, s) => ({ p, b, t: t || T, s: s || p });

// text (title and body joined as the app does), direction, rupees, name
const READ = [
  ['Money received. You’ve received PKR 1,500 from Ali Raza', 'in', 1500, 'Ali Raza'],
  ['Money Received. PKR 500 from Sana Bibi', 'in', 500, 'Sana Bibi'],
  ['Ali Raza sent you Rs. 2,000', 'in', 2000, 'Ali Raza'],
  ['Payment received. Rs500 received from Usman Khan', 'in', 500, 'Usman Khan'],
  ['Incoming transfer. PKR 7,000.00 via Raast', 'in', 7000],
  ['Rs. 3,000 has been added to your wallet', 'in', 3000],
  ['Money sent. You sent PKR500 to Bilal Ahmed', 'out', 500, 'Bilal Ahmed'],
  ['You spent PKR 1,250.50 at Foodpanda', 'out', 1250.5, 'Foodpanda'],
  ['Card payment. PKR 899 spent at Netflix with card *1234', 'out', 899, 'Netflix'],
  ['Transaction Alert! PKR 4,000 has been debited from your account ending 4455', 'out', 4000],
  ['Your transfer of Rs. 2,000 to Sana Bibi was successful', 'out', 2000, 'Sana Bibi'],
  ['Mobile top-up of Rs. 100 was successful', 'out', 100],
  ['آپ نے علی کو 500 روپے بھیجے', 'out', 500],
  ['آپ کو علی سے ۱,۵۰۰ روپے موصول ہوئے', 'in', 1500]
];
const IGNORE = [
  'Get 50% off up to Rs. 500 on Foodpanda!',
  'Rs. 500 cashback on your next purchase. Pay with your card today',
  'Save Rs 200 on every payment this weekend',
  'Ali Raza has requested Rs. 500 from you',
  'You have received a payment request of Rs. 500 from Ali',
  'Ali sent you a request for PKR 900',
  'Your payment of PKR 700 failed. Please try again',
  'Your bill of PKR 6,420 is due tomorrow',
  'Your OTP is 445566 for payment of PKR 900',
  'Your transfer of PKR 900 is being processed',
  'New login to your account from Samsung A12'
];
READ.forEach(([b, d, rs, who]) => test('app alert: ' + b.slice(0, 50), () => {
  const p = E.parse('NayaPay', b, true);
  assert.ok(p, 'not recognised');
  assert.equal(p.d, d);
  assert.equal(p.a, Math.round(rs * 100));
  assert.equal(p.why, '');
  if (who) assert.equal(p.who, who);
}));
IGNORE.forEach(b => test('app alert ignored: ' + b.slice(0, 50), () => assert.equal(E.parse('NayaPay', b, true), null)));

test('a voucher is asked about, not counted as money', () => {
  assert.equal(E.parse('X', 'You have received a Rs. 500 voucher', true).why, 'unsure');
});

test('every listed bank is counted without asking', () => {
  for (const p of Object.keys(Banks.APPS)) {
    const s = E.newState();
    E.addMessages(s, [app(p, 'You sent PKR 500 to Bilal')]);
    assert.equal(E.summary(s, T).out, 50000, p);
  }
});

const smsOut = (s, rs, t) => ({ s, t, b: `PKR ${rs} has been debited from your account.` });

test('app alert and SMS from one bank count once, whichever comes first', () => {
  for (const order of [[0, 1], [1, 0]]) {
    const s = E.newState(), m = [app(HBL, 'You paid PKR 500 to Imtiaz', T), smsOut('HBL', 500, T + 2 * M)];
    order.forEach(i => E.addMessages(s, [m[i]]));
    assert.equal(s.tx.length, 1);
    assert.equal(E.summary(s, T).out, 50000);
    assert.equal(s.tx[0].who, 'Imtiaz');
  }
});

test('two equal payments, each reported twice, count as two', () => {
  const s = E.newState();
  E.addMessages(s, [app(HBL, 'You paid PKR 500 to Imtiaz. Ref 1000001', T), smsOut('HBL', 500, T + 1),
    app(HBL, 'You paid PKR 500 to Cafe. Ref 1000002', T + 5 * M), smsOut('HBL', 500, T + 5 * M + 1)]);
  assert.equal(E.summary(s, T).out, 100000);
});

test('unknown SMS number: asked once, then remembered', () => {
  const s = E.newState();
  E.addMessages(s, [app(HBL, 'You paid PKR 500 to Imtiaz', T), smsOut('4250', 500, T + M)]);
  assert.equal(s.tx[1].why, 'twice');
  E.ignore(s, s.tx[1].id);
  E.addMessages(s, [app(HBL, 'You paid PKR 900 to Imtiaz', T + 60 * M), smsOut('4250', 900, T + 61 * M)]);
  assert.equal(s.tx.length, 2);
  assert.equal(E.summary(s, T).ask.length, 0);
});

test('own transfer reported by three sources is not income or spending', () => {
  const s = E.newState();
  E.addMessages(s, [app(HBL, 'You sent PKR 5,000 to NayaPay', T), app(NAYA, 'You have received PKR 5,000 from HBL', T + M), smsOut('HBL', '5,000', T + 2 * M)]);
  assert.equal(s.tx.length, 2);
  assert.equal(E.summary(s, T).out, 0);
  assert.equal(E.summary(s, T).in, 0);
});

test('unlisted app: asked, then yes counts it and later alerts', () => {
  const s = E.newState(), p = 'pk.newbank.app';
  E.addMessages(s, [app(p, 'You sent PKR 500 to Bilal', T, 'NewBank'), app(p, 'You sent PKR 700 to Sana', T + M, 'NewBank')]);
  assert.equal(E.summary(s, T).out, 0);
  assert.equal(E.summary(s, T).ask[0].why, 'app');
  E.answerApp(s, p, true);
  assert.equal(E.summary(s, T).out, 120000);
  E.addMessages(s, [app(p, 'You sent PKR 100 to Bilal', T + 2 * M)]);
  assert.equal(E.summary(s, T).out, 130000);
});

test('unlisted app: no drops it for good', () => {
  const s = E.newState(), p = 'com.shop.app';
  E.addMessages(s, [app(p, 'Payment of Rs. 900 for your order was received from you')]);
  E.answerApp(s, p, false);
  E.addMessages(s, [app(p, 'You paid Rs. 900', T + 99 * M)]);
  assert.equal(s.tx.length, 0);
});

test('app alerts do not make the app skip SMS that arrived earlier', () => {
  const s = E.newState();
  E.addMessages(s, [app(NAYA, 'You sent PKR 500 to Bilal', T)]);
  assert.equal(s.lastSms, 0);
});

test('app choices survive a backup', () => {
  const s = E.newState();
  s.lang = 'en';
  E.answerApp(s, 'a.b', true);
  s.links['4250'] = 'hbl';
  E.addMessages(s, [app(NAYA, 'You sent PKR 500 to Bilal', T)]);
  assert.deepEqual(E.readBackup(JSON.stringify(s)), s);
});
