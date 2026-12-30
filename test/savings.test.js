const test = require('node:test');
const assert = require('node:assert');
const E = require('../app/assets/engine.js');
const G = require('../app/assets/savings.js');
const at = (y, mo, d, h) => new Date(y, mo - 1, d, h === undefined ? 12 : h).getTime();
const NOW = at(2026, 12, 10);
let n = 0;
const tx = (s, from, d, rs, t, cat) => { const x = E.addByHand(s, { a: rs * 100, d, cat: cat || 'other', from, t: t + n++ }); return x; };
const start = o => { const s = E.newState(); s.bal = Object.assign({ hbl: { a: 5000000, t: at(2026, 12, 1) }, nayapay: { a: 1000000, t: at(2026, 12, 1) }, cash: { a: 300000, t: at(2026, 12, 1) } }, o); return s; };
const goal = (s, o, now) => G.add(s, Object.assign({ kind: 'trip', name: 'Hunza', target: 6000000 }, o), now || NOW);
const banks = v => v.list.map(x => [x.k, x.a / 100]);

test('one goal across several accounts', () => {
  const s = start(), g = goal(s);
  G.put(g, 'hbl', 2000000, NOW); G.put(g, 'nayapay', 500000, NOW); G.put(g, 'cash', 100000, NOW); G.put(g, 'hbl', -300000, NOW);
  const v = G.view(s, g, NOW);
  assert.deepEqual(banks(v), [['hbl', 17000], ['nayapay', 5000], ['cash', 1000]]);
  assert.deepEqual([v.saved, v.left, v.pc, v.full], [2300000, 3700000, 38, false]);
  const a = G.inAccount(s, 'hbl', NOW); assert.deepEqual([a.set, a.free, a.short], [1700000, 3300000, 0]);
});

test('setting money aside is not spending and moves nothing', () => {
  const s = start(), before = JSON.stringify([E.month(s, NOW), E.wallets(s, NOW)]);
  G.put(goal(s), 'hbl', 2000000, NOW);
  assert.equal(JSON.stringify([E.month(s, NOW), E.wallets(s, NOW)]), before);
});

test('several goals in one account, and a warning when the account runs low', () => {
  const s = start(), a = goal(s), b = goal(s, { name: 'College', kind: 'study' });
  assert.notEqual(a.id, b.id);
  G.put(a, 'hbl', 2000000, NOW); G.put(b, 'hbl', 2500000, NOW);
  assert.equal(G.inAccount(s, 'hbl', NOW).free, 500000);
  tx(s, 'hbl', 'out', 10000, at(2026, 12, 9));               // 40,000 left, but 45,000 is set aside
  assert.equal(G.inAccount(s, 'hbl', NOW).short, 500000);
  assert.deepEqual(G.view(s, b, NOW).short, [{ k: 'hbl', a: 500000 }]);
  assert.equal(G.inAccount(s, 'meezan', NOW).free, null);    // not known is not the same as nothing
});

test('a whole account follows its balance, and belongs to one goal only', () => {
  const s = start(), a = goal(s), b = goal(s, { name: 'College' });
  assert.equal(G.takeAll(s, a, 'nayapay', NOW), null);
  tx(s, 'nayapay', 'in', 4000, NOW); 
  assert.equal(G.view(s, a, NOW + 999).saved, 1400000);
  assert.equal(G.takeAll(s, b, 'nayapay', NOW), a);
  G.put(b, 'hbl', 100000, NOW); assert.equal(G.takeAll(s, a, 'hbl', NOW), b);
  G.letGo(s, a, 'nayapay', NOW + 999);
  assert.equal(G.view(s, a, NOW + 999).saved, 1400000); assert.equal(G.view(s, a, NOW + 999).month, 400000);
  tx(s, 'nayapay', 'in', 1000, NOW); assert.equal(G.view(s, a, NOW + 999).saved, 1400000);
});

test('money already set aside is not counted twice when the whole account is chosen', () => {
  const s = start(), g = goal(s);
  G.put(g, 'nayapay', 200000, NOW); G.takeAll(s, g, 'nayapay', NOW);
  assert.equal(G.view(s, g, NOW).saved, 1000000);
  G.letGo(s, g, 'nayapay', NOW); assert.equal(G.view(s, g, NOW).saved, 1000000);
});

test('what to save each month reaches the target by the date', () => {
  for (const [target, had, by] of [[6000000, 0, at(2027, 6, 15)], [10000000, 1234500, at(2027, 12, 1)], [100100, 0, at(2027, 3, 1)], [5000, 0, at(2028, 1, 1)]]) {
    const s = start(), g = goal(s, { target, by }); G.put(g, 'hbl', had, NOW, true);
    for (let m = 0; m < 40; m++) {
      const now = new Date(2026, 11 + m, 10, 12).getTime(), v = G.view(s, g, now);
      if (v.full) break;
      assert.ok(!v.late, 'late'); assert.ok(v.more > 0);
      G.put(g, 'hbl', v.more, now);
      const w = G.view(s, g, now); assert.ok(w.full || (w.more === 0 && w.need === v.need));
    }
    assert.equal(G.view(s, g, by).saved, target);
  }
});

test('money from before the goal is not this month\'s saving', () => {
  const s = start(), g = goal(s, { by: at(2027, 6, 1) });
  G.put(g, 'hbl', 3000000, NOW, true);
  let v = G.view(s, g, NOW); assert.deepEqual([v.month, v.need, v.more], [0, 500000, 500000]);
  G.put(g, 'cash', 200000, NOW); v = G.view(s, g, NOW); assert.deepEqual([v.month, v.need, v.more], [200000, 500000, 300000]);
  G.put(g, 'hbl', -100000, NOW); assert.equal(G.view(s, g, NOW).more, 400000);
});

test('a whole account counts what came in this month', () => {
  const s = start({ nayapay: { a: 1000000, t: at(2026, 11, 1) } }), g = goal(s, { by: at(2027, 6, 1) }, at(2026, 11, 1));
  G.takeAll(s, g, 'nayapay', at(2026, 11, 1)); tx(s, 'nayapay', 'in', 3000, at(2026, 11, 20)); tx(s, 'nayapay', 'in', 2000, at(2026, 12, 5));
  assert.deepEqual([G.view(s, g, NOW).saved, G.view(s, g, NOW).month], [1500000, 200000]);
});

test('past its date, reached, and how long it will take', () => {
  const s = start(), g = goal(s, { by: at(2026, 12, 1) });
  assert.equal(G.view(s, g, NOW).late, true);
  const h = goal(s, { target: 1000000 }, at(2026, 11, 10)); G.put(h, 'hbl', 250000, at(2026, 11, 20));
  const r = (G.view(s, h, NOW).ready - NOW) / 86400000; assert.ok(Math.abs(r - 90) < 1);      // a quarter took 30 days
  G.put(h, 'hbl', 750000, NOW); const v = G.view(s, h, NOW); assert.deepEqual([v.full, v.left, v.more, v.ready], [true, 0, 0, 0]);
});

test('offered when the salary comes, once a month', () => {
  const s = start(), g = goal(s, { by: at(2027, 6, 1) });
  assert.equal(G.nudge(s, NOW), null);
  tx(s, 'hbl', 'in', 60000, at(2026, 12, 2), 'salary');
  const o = G.nudge(s, NOW); assert.deepEqual([o.k, o.v.more], ['hbl', 1000000]);
  s.aimAsk = NOW; assert.equal(G.nudge(s, NOW), null);
  tx(s, 'hbl', 'in', 60000, at(2027, 1, 2), 'salary'); assert.ok(G.nudge(s, at(2027, 1, 3)));
  s.aimAsk = 0; G.put(g, 'hbl', 1000000, NOW); assert.equal(G.nudge(s, NOW), null);
});

test('naming the bank behind an SMS number keeps the savings', () => {
  const s = start(), g = goal(s); G.put(g, 'sms:9999', 100000, NOW); G.put(g, 'meezan', 50000, NOW); g.all['sms:1'] = { t: NOW, a: 5 };
  G.rename(s, 'sms:9999', 'meezan'); G.rename(s, 'sms:1', 'ubl');
  assert.equal(G.logged(g, 'meezan'), 150000); assert.deepEqual(Object.keys(g.all), ['ubl']);
});

test('savings goals survive a backup, damaged ones do not', () => {
  const s = start(), g = goal(s, { by: at(2027, 6, 1) }); G.put(g, 'hbl', 5, NOW, true); G.put(g, 'cash', -3, NOW); G.takeAll(s, g, 'nayapay', NOW);
  assert.deepEqual(E.readBackup(JSON.stringify(s)).aims, [g]);
  s.aims.push(null, { id: 1 }, Object.assign({}, g, { target: 0 }), Object.assign({}, g, { log: 'x', all: [1], kind: 'zzz' }));
  const b = E.readBackup(JSON.stringify(s)).aims; assert.equal(b.length, 2); assert.deepEqual([b[1].log, b[1].all, b[1].kind], [[], {}, 'other']);
  delete s.aims; assert.deepEqual(E.readBackup(JSON.stringify(s)).aims, []);
});
