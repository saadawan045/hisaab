const test = require('node:test');
const assert = require('node:assert');
const H = require('../app/assets/habits.js');
const E = require('../app/assets/engine.js');
const at = (mo, d) => new Date(2026, mo - 1, d, 12).getTime();
const NOW = at(11, 20);
let n = 0;
const goal = () => H.make('smoke', '', 500000, NOW);
const pay = (s, who, rs, t) => { const x = { id: 'b' + n, t: (t || at(11, 5)) + n++, a: rs * 100, f: 0, d: 'out', kind: 'normal', who, src: 'HBL', ref: '', cat: E.categorise(s, 'out', who, ''), why: '' }; s.tx.push(x); return x; };
const spent = (s, k) => H.view(s, k ? H.make(k, '', 500000, NOW) : goal(), NOW).spent / 100;

test('names that say paan, tobacco or vape are found; look-alikes are not', () => {
  const s = E.newState();
  for (const w of ['Ami Pan Shop', 'FAUJI PAN SHOP KARACHI PK', 'Golden Pan House', 'Bismillah Paan Corner', 'Ali Tobacco', 'Vape Mall', 'Karachi Vapers Bahria', 'الف پان شاپ']) assert.equal(E.categorise(s, 'out', w, ''), 'smoke', w);
  for (const w of ['Pan Pacific', 'Japan Motors', 'پانی والا', 'جاپان', 'Sheesha Ghar', 'Pankaj Kumar', 'Company Store', 'Evape Oration', 'Smoke House Grill']) assert.notEqual(E.categorise(s, 'out', w, ''), 'smoke', w);
  assert.equal(E.categorise(s, 'out', '', 'Rs 200 paid for cigarettes'), 'smoke');
});

test('cash written down as cigarettes counts, with or without a goal', () => {
  const s = E.newState();
  E.addByHand(s, { a: 30000, d: 'out', cat: 'smoke', t: NOW });
  assert.equal(spent(s), 300);
  assert.equal(H.suggest(s, NOW)[0].k, 'smoke');
});

test('a payment to a small shop can be marked, and later ones follow', () => {
  const s = E.newState(), x = pay(s, 'Rashid Khan', 250);
  assert.equal(spent(s), 0);
  assert.equal(E.setCategory(s, x.id, 'smoke'), true);
  assert.equal(pay(s, 'RASHID KHAN', 100).cat, 'smoke');
  assert.equal(spent(s), 350);
  E.setCategory(s, x.id, 'family');
  assert.equal(spent(s), 0);
});

test('cigarettes from a grocery or restaurant change that payment only', () => {
  const s = E.newState(), x = pay(s, 'IMTIAZ SUPER MARKET', 400), y = pay(s, 'IMTIAZ SUPER MARKET', 5000), k = pay(s, 'KFC', 300);
  assert.equal(E.setCategory(s, x.id, 'smoke'), false);
  E.setCategory(s, k.id, 'smoke');
  assert.equal(y.cat, 'food'); assert.equal(pay(s, 'IMTIAZ SUPER MARKET', 10).cat, 'food');
  assert.equal(spent(s), 700); assert.equal(spent(s, 'junk'), 0);
  assert.equal(H.choices(s, goal(), NOW).filter(v => v.on).length, 0);
  E.setCategory(s, y.id, 'shop');                       // sorting the shop leaves the marked payment alone
  assert.equal(x.cat, 'smoke');
  s.sorted = 0; const b = E.readBackup(JSON.stringify(s));   // and so does an update
  assert.equal(spent(b), 700);
  E.setCategory(s, x.id, 'food');
  assert.equal(spent(s), 300);
});

test('a shop already sorted as something else keeps its place', () => {
  const s = E.newState(), a = pay(s, 'Rashid Khan', 90), b = pay(s, 'Rashid Khan', 500);
  E.setCategory(s, a.id, 'food');
  assert.equal(E.setCategory(s, b.id, 'smoke'), false);
  assert.equal(a.cat, 'food'); assert.equal(spent(s), 500);
});

test('older entries move over after the update; zakat marks are kept', () => {
  const s = E.newState();
  const h = E.addByHand(s, { a: 10000, d: 'out', cat: 'other', habit: 'smoke', t: NOW }), p = pay(s, 'Vape Mall', 900), z = pay(s, 'Edhi Foundation', 1000);
  p.cat = 'other'; z.cat = 'zakat'; s.sorted = 3;
  const b = E.readBackup(JSON.stringify(s)), cat = id => E.find(b, id).cat;
  assert.deepEqual([cat(h.id), cat(p.id), cat(z.id)], ['smoke', 'smoke', 'zakat']);
  assert.equal(spent(b), 1000);
  E.setCategory(b, h.id, 'food');                       // corrected: no longer smoking
  assert.equal(spent(b), 900);
});

test('the plan counts smoking under other, and the money left is right', () => {
  const s = E.newState(), sum = r => r.reduce((a, x) => a + x.spent, 0);
  E.setPlan(s, { income: 5000000, people: 2, fixed: {} }, NOW);
  const before = E.planView(s, NOW);
  E.addByHand(s, { a: 50000, d: 'out', cat: 'smoke', t: NOW });
  const v = E.planView(s, NOW);
  assert.equal(v.rows.find(r => r.c === 'other').spent, 50000);
  assert.ok(!v.rows.some(r => r.c === 'smoke'));
  assert.equal(sum(v.rows), v.spent); assert.equal(before.safe - v.safe, 50000);
});
