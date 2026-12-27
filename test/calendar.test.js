const test = require('node:test');
const assert = require('node:assert');
const E = require('../app/assets/engine.js'), H = require('../app/assets/habits.js');
const at = (mo, d, h, y) => new Date(y || 2026, mo - 1, d, h === undefined ? 12 : h).getTime(), NOW = at(11, 20, 15), DAY = 86400000;
let n = 0;
const put = (s, rs, t, cat, o) => E.addByHand(s, Object.assign({ a: rs * 100, d: 'out', cat: cat || 'food', who: '', t: t + n++ }, o));

test('each day gets its own total and the month its shape', () => {
  const s = E.newState();
  put(s, 500, at(11, 2)); put(s, 300, at(11, 2, 20)); put(s, 9000, at(11, 5)); put(s, 100, at(11, 30, 1) - 11 * DAY); put(s, 700, at(10, 31, 23)); put(s, 50, at(11, 1, 0));
  put(s, 4000, at(11, 6), 'salary', { d: 'in' });
  const c = E.calendar(s, NOW, NOW), day = d => c.cells[d - 1];
  assert.equal(c.cells.length, 30); assert.equal(c.blanks, 6);                              // 1 November 2026 is a Sunday
  assert.deepEqual([day(1).out, day(2).out, day(5).out, day(19).out, day(6).in], [5000, 80000, 900000, 10000, 400000]);
  assert.equal(c.out, E.month(s, NOW).out); assert.equal(c.top.d, 5);
  assert.equal(day(20).today, true); assert.equal(day(20).future, false); assert.equal(day(21).future, true);
  assert.equal(c.quiet, 16);                                                                 // days 1-20 without 1, 2, 5 and 19
  assert.equal(E.calendar(s, at(10, 5), NOW).cells[30].out, 70000);
});

test('colours follow the size of the day', () => {
  const s = E.newState();
  [100, 1000, 1000, 1000, 1800, 6000].forEach((rs, i) => put(s, rs, at(11, 3 + i)));
  const c = E.calendar(s, NOW, NOW);
  assert.deepEqual(c.steps, [50000, 100000, 200000]);
  assert.deepEqual(c.cells.slice(1, 9).map(x => x.level), [0, 1, 2, 2, 2, 3, 4, 0]);
});

test('giving never turns a day red', () => {
  const s = E.newState();
  put(s, 500, at(11, 3)); put(s, 50000, at(11, 4), 'zakat'); put(s, 200, at(11, 4), 'sadaqah');
  const d = E.calendar(s, NOW, NOW).cells[3];
  assert.deepEqual([d.level, d.out, d.give], [0, 0, 5020000]);
});

test('an empty ledger, February and udhaar', () => {
  const s = E.newState(), c = E.calendar(s, NOW, NOW);
  assert.equal(c.quiet, 0); assert.equal(c.top, null); assert.ok(c.steps[0] < c.steps[1] && c.steps[1] < c.steps[2]);
  assert.equal(E.calendar(s, at(2, 3, 12, 2028), at(3, 1, 12, 2028)).cells.length, 29);
  E.addByHand(s, { a: 100000, d: 'out', kind: 'udhaar', who: 'Ali', t: at(11, 3) });
  assert.equal(E.calendar(s, NOW, NOW).cells[2].out, 0); assert.equal(E.dayList(s, at(11, 3)).length, 1);
});

const Z = o => Object.assign({ cash: 0, gold: 0, goldRate: 0, silver: 0, silverRate: 0, goods: 0, owed: 0, saved: 0, debt: 0, nisab: E.NISAB, day: at(11, 1, 0) }, o);
test('zakat is 2.5% of what is left after debts, from the nisab up', () => {
  assert.equal(E.zakatOf(Z({ cash: 100000000 })).due, 2500000);                              // Rs 10 lakh gives Rs 25,000
  assert.equal(E.zakatOf(Z({ cash: 100000000, goods: 20000000, owed: 10000000, saved: 10000000, debt: 40000000 })).due, 2500000);
  assert.equal(E.zakatOf(Z({ cash: E.NISAB })).due, 1258900);                                // 12,588.225 goes up to a whole rupee
  assert.equal(E.zakatOf(Z({ cash: E.NISAB - 1 })).due, 0);
  assert.equal(E.zakatOf(Z({ cash: 100, debt: 100000000 })).due, 0); assert.equal(E.zakatOf(Z({ debt: 5 })).net, 0);
  const g = E.zakatOf(Z({ gold: 1000, goldRate: 40000000 }));                                // 10 tola at Rs 4 lakh
  assert.deepEqual([g.gold, g.due, g.onlyGold], [400000000, 10000000, false]);
  assert.equal(E.zakatOf(Z({ gold: 250, goldRate: 40000000 })).onlyGold, true);
  assert.equal(E.zakatOf(Z({ gold: 250, goldRate: 40000000, cash: 100 })).onlyGold, false);
  assert.equal(E.nisabFrom(959100), 50352750);                                               // 52.5 tola
});

test('the form starts from the ledger', () => {
  const s = E.newState();
  s.bal.hbl = { a: 20000000, t: at(11, 1) }; s.bal.cash = { a: 500000, t: at(11, 1) };
  E.addByHand(s, { a: 700000, d: 'out', kind: 'udhaar', who: 'Ali', t: at(10, 3) }); E.addByHand(s, { a: 300000, d: 'in', kind: 'udhaar', who: 'Sana', t: at(10, 4) });
  const z = E.zakatStart(s, NOW);
  assert.deepEqual([z.cash, z.owed, z.debt, z.nisab, z.day], [20500000, 700000, 300000, E.NISAB, at(11, 20, 0)]);
});

test('payments bring down what is left, and a new lunar year starts again', () => {
  const s = E.newState();
  assert.equal(E.zakatView(s, NOW), null);
  s.zakat = Z({ cash: 100000000 });
  put(s, 5000, at(10, 30), 'zakat'); put(s, 10000, at(11, 5), 'zakat'); put(s, 700, at(11, 6), 'sadaqah');
  let v = E.zakatView(s, NOW);
  assert.deepEqual([v.due, v.paid, v.left, v.again], [2500000, 1000000, 1500000, false]);
  put(s, 90000, at(11, 7), 'zakat'); assert.equal(E.zakatView(s, NOW).left, 0);
  v = E.zakatView(s, NOW + 354 * DAY); assert.equal(v.again, true);
  assert.deepEqual(E.sadaqahView(s, NOW), { month: 70000, year: 70000, aim: 0 });
});

test('trusts, zakat words and the person\'s own choice', () => {
  const s = E.newState(), c = (w, b) => E.categorise(s, 'out', w, b || '');
  assert.equal(c('EDHI FOUNDATION'), 'sadaqah'); assert.equal(c('Saylani Welfare Trust'), 'sadaqah'); assert.equal(c('SIUT TRUST ZAKAT'), 'zakat'); assert.equal(c('', 'Zakat deducted Rs 500'), 'zakat');
  assert.equal(c('NADRA'), 'other'); assert.equal(c('SIUT'), 'health');
  const a = put(s, 100, at(11, 1), 'sadaqah', { who: 'Edhi Foundation' }), b = put(s, 100, at(11, 2), 'sadaqah', { who: 'Edhi Foundation' }), p = put(s, 100, at(11, 3), 'other', { who: 'Bilal' }), q = put(s, 100, at(11, 4), 'other', { who: 'Bilal' });
  E.setCategory(s, a.id, 'zakat'); E.setCategory(s, p.id, 'sadaqah');
  assert.deepEqual([a.cat, b.cat, p.cat, q.cat], ['zakat', 'sadaqah', 'sadaqah', 'other']);
  assert.deepEqual(s.learned, {});
  E.setCategory(s, q.id, 'family'); assert.equal(p.cat, 'sadaqah');
});

test('giving is never a habit to cut, and zakat does not break the budget', () => {
  const s = E.newState();
  for (let i = 1; i < 6; i++) put(s, 5000, at(11, i), 'sadaqah', { who: 'Edhi Foundation' });
  assert.ok(!H.suggest(s, NOW).some(o => /edhi/.test(o.k)));
  E.setPlan(s, { income: 10000000, people: 3, fixed: {}, own: {} }, NOW);
  const before = E.planView(s, NOW); put(s, 60000, at(11, 9), 'zakat'); const after = E.planView(s, NOW);
  assert.equal(after.safe, before.safe); assert.equal(after.spent, before.spent); assert.equal(after.worst, null);
});

test('zakat answers survive a backup, and nonsense does not', () => {
  const s = E.newState(); s.zakat = Z({ cash: 100 }); s.give = 50000;
  const r = E.readBackup(JSON.stringify(s)); assert.deepEqual(r.zakat, s.zakat); assert.equal(r.give, 50000);
  for (const bad of [{}, 5, Z({ cash: -1 }), Z({ nisab: 0 }), Z({ gold: '3' })]) { s.zakat = bad; assert.equal(E.readBackup(JSON.stringify(s)).zakat, null); }
});
