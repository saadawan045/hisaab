const test = require('node:test');
const assert = require('node:assert');
const H = require('../app/assets/habits.js');
const E = require('../app/assets/engine.js');
const at = (mo, d, h) => new Date(2026, mo - 1, d, h || 12).getTime();
const NOW = at(11, 20);
let n = 0;
const buy = (s, who, rs, t, cat) => { const x = E.addByHand(s, { a: rs * 100, d: 'out', cat: cat || E.categorise(s, 'out', who, ''), who, t: t + n++ }); return x; };

test('one shop, however the bank writes it', () => {
  for (const w of ['KFC', 'POS 4411 KFC GULBERG LAHORE PK', 'Kfc Dha']) assert.equal(H.vendor(w), 'KFC');
  assert.equal(H.vendor('FOODPANDA*ORDER 88121'), 'Foodpanda');
  assert.equal(H.vendor('POS AL MADINA BROAST KARACHI PK'), 'Al Madina Broast');
  assert.equal(H.vendor('QUETTA CAFE'), 'Quetta Cafe');
  assert.equal(H.vendor('Imtiaz Ahmed'), 'Imtiaz Ahmed');       // a person, not the supermarket
  assert.equal(H.vendor('IMTIAZ SUPER MARKET'), 'Imtiaz');
  assert.equal(H.vendor(''), '');
});

test('junk food counts eating out, not groceries', () => {
  const s = E.newState(), g = H.make('junk', '', 500000, NOW);
  buy(s, 'KFC GULBERG', 1200, at(11, 3)); buy(s, 'KFC DHA', 800, at(11, 9)); buy(s, 'FOODPANDA', 900, at(11, 12));
  buy(s, 'IMTIAZ SUPER MARKET', 7000, at(11, 5)); buy(s, 'KFC', 5000, at(10, 5));
  const v = H.view(s, g, NOW);
  assert.equal(v.spent, 290000);
  assert.deepEqual(v.shops.map(x => [x.name, x.a, x.n]), [['KFC', 200000, 2], ['Foodpanda', 90000, 1]]);
  assert.equal(v.level, 'ok');
  assert.equal(v.left, 210000);
  assert.equal(v.daysLeft, 11);
  H.choose(g, 'Imtiaz', true); H.choose(g, 'KFC', false);
  assert.equal(H.view(s, g, NOW).spent, 790000);
});

test('red only once the limit is passed', () => {
  const s = E.newState(), g = H.make('junk', '', 100000, NOW);
  buy(s, 'KFC', 700, at(11, 3)); assert.equal(H.view(s, g, NOW).level, 'near');
  buy(s, 'KFC', 300, at(11, 4)); assert.equal(H.view(s, g, NOW).level, 'near');
  buy(s, 'KFC', 1, at(11, 5)); const v = H.view(s, g, NOW);
  assert.equal(v.level, 'over'); assert.equal(v.left, -100); assert.equal(v.perDay, 0);
  assert.equal(H.view(s, g, at(12, 1)).spent, 0);               // a new month starts empty
});

test('unanswered, incoming and moved money is not a habit', () => {
  const s = E.newState(), g = H.make('shop', '', 100000, NOW);
  buy(s, 'Daraz', 500, at(11, 3)).why = 'unsure'; buy(s, 'Daraz', 500, at(11, 3)).kind = 'move'; buy(s, 'Daraz', 500, at(11, 3)).d = 'in';
  assert.equal(H.view(s, g, NOW).spent, 0);
});

test('warns when the limit will run out early', () => {
  const s = E.newState(), g = H.make('ride', '', 300000, NOW);
  buy(s, 'Careem', 1000, at(11, 2)); buy(s, 'Bykea', 1000, at(11, 9));
  assert.equal(H.view(s, g, at(11, 10)).ends, 15);
  assert.equal(H.view(s, g, at(11, 25)).ends, 0);
  assert.equal(H.daysOf(g, 100000, NOW), 10);
});

test('suggests real habits and favourite shops, with smaller limits', () => {
  const s = E.newState();
  buy(s, 'Rent', 1, at(9, 1), 'home');
  for (const m of [9, 10]) for (const d of [4, 12, 20]) buy(s, 'KFC', 1000, at(m, d));
  const l = H.suggest(s, NOW);
  assert.deepEqual(l.slice(0, 2).map(x => [x.k, x.a]), [['junk', 300000], ['v:kfc', 300000]]);
  assert.deepEqual(H.limits(300000).map(x => x.a), [270000, 225000, 150000]);
  s.goals.push(H.make('v:kfc', 'KFC', 100000, NOW));
  assert.ok(!H.suggest(s, NOW).some(x => x.k === 'v:kfc'));
  assert.equal(H.usual(s, s.goals[0], NOW), 300000);
});

test('cash written on a goal counts, also for a habit the person named', () => {
  const s = E.newState(), g = H.make('own:chips', 'Chips', 50000, NOW);
  E.addByHand(s, { a: 10000, d: 'out', cat: 'other', who: '', habit: g.k, t: NOW });
  assert.equal(H.view(s, g, NOW).spent, 10000);
  assert.equal(H.view(s, g, NOW).shops[0].name, '');
});

test('goals survive a backup and bad ones are dropped', () => {
  const s = E.newState(), g = H.make('junk', '', 500000, NOW);
  H.choose(g, '__proto__', true); H.see(g, 100, NOW); g.skips.push({ t: NOW, a: 50000 });
  s.goals = [g];
  const b = E.readBackup(JSON.stringify(s));
  assert.deepEqual(b.goals, [g]);
  assert.equal(H.seen(b.goals[0], NOW), 100);
  assert.equal(H.seen(b.goals[0], at(12, 2)), 0);
  s.goals = [{ k: 'junk', limit: 0 }, { k: 'nope', limit: 5 }, null, { k: 'junk', limit: 'x' }];
  assert.deepEqual(E.readBackup(JSON.stringify(s)).goals, []);
  delete s.goals;                                              // a file from an older version
  assert.deepEqual(E.readBackup(JSON.stringify(s)).goals, []);
});

test('bank alerts reach the goal with the shop name', () => {
  const s = E.newState(), g = H.make('junk', '', 500000, NOW);
  E.addMessages(s, [{ s: 'HBL', b: 'PKR 950.00 has been debited from your A/C at CHEEZIOUS ISLAMABAD on 19-11-26', t: at(11, 19) },
    { s: 'HBL', b: 'Your card was charged PKR 650 KFC DHA', t: at(11, 20, 9) }]);
  assert.deepEqual(H.view(s, g, NOW).shops.map(x => x.name), ['Cheezious', 'KFC']);
  assert.ok(s.tx.every(x => x.cat === 'food'));
});
