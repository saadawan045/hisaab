const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), vm = require('vm'), path = require('path');
const A = path.join(__dirname, '../app/assets/');
const W = require(A + 'warn.js'), E = require(A + 'engine.js'), H = require(A + 'habits.js');
const STRINGS = vm.runInNewContext(fs.readFileSync(A + 'strings.js', 'utf8') + ';STRINGS');
const NOW = new Date(2026, 10, 20, 14).getTime(), MIN = 60000;
const plain = s => s.replace(/[\u2068\u2069]/g, '');
const hbl = (body, ago = 1) => ({ p: 'com.hbl.android.hblmobilebanking', s: 'HBL Mobile', b: body, t: NOW - ago * MIN });
const kfc = (rs, ago) => hbl('You paid PKR ' + rs + ' to KFC GULBERG', ago);
function ledger(limit, spent, more) {
  const s = E.newState();
  s.lang = 'en'; s.warn = 1; s.goals = [H.make('junk', '', limit * 100, NOW)];
  if (spent) E.addByHand(s, { a: spent * 100, d: 'out', cat: 'food', who: 'KFC', t: NOW - 5 * 86400000 });
  return Object.assign(s, more);
}
const check = (s, list, said = {}, now = NOW) => W.check(STRINGS, JSON.stringify(s), list, said, now);

test('says the shop, the amount and what is left', () => {
  const r = check(ledger(5000, 1000), [kfc(650)]);
  assert.equal(r.show.length, 1);
  assert.equal(plain(r.show[0].title), 'Junk food and eating out: Rs 3,350 left');
  assert.match(plain(r.show[0].text), /^KFC took Rs 650\. Rs 304 a day/);
  assert.deepEqual([r.show[0].k, r.show[0].level, r.show[0].pc], ['junk', 'ok', 33]);
});

test('near, exactly at, and past the limit', () => {
  const near = check(ledger(5000, 4000), [kfc(650)]).show[0];
  assert.equal(plain(near.title), 'Junk food and eating out: only Rs 350 left');
  assert.match(plain(near.text), /One more like that will break the box/);
  assert.match(check(ledger(5000, 4350), [kfc(650)]).show[0].title, /limit is used up/);
  const over = check(ledger(5000, 4700), [kfc(650)]).show[0];
  assert.equal(plain(over.title), 'Junk food and eating out: Rs 350 over your limit');
  assert.deepEqual([over.level, over.pc], ['over', 100]);
});

test('one warning per payment while Hisaab stays closed', () => {
  const s = ledger(5000, 1000), first = check(s, [kfc(650, 60)]);
  assert.deepEqual(check(s, [kfc(650, 60)], first.warned).show, []);                    // the check runs again, nothing new
  const next = check(s, [kfc(650, 60), kfc(300, 1)], first.warned);
  assert.match(plain(next.show[0].text), /^KFC took Rs 300/);
  assert.match(plain(next.show[0].title), /Rs 3,050 left/);
});

test('payments already in the ledger are not warned about', () => {
  const s = ledger(5000, 0); E.addMessages(s, [kfc(650)]);
  assert.deepEqual(check(s, [kfc(650)]).show, []);
  assert.match(plain(check(s, [kfc(650), kfc(200, 0)]).show[0].text), /^KFC took Rs 200/);
});

test('an SMS and an app alert for one payment make one warning', () => {
  const s = ledger(5000, 0), sms = { s: 'HBL', b: 'PKR 650.00 has been debited from your A/C at KFC GULBERG. Avl Bal: PKR 14,200.50', t: NOW - MIN };
  const r = check(s, [kfc(650), sms]);
  assert.match(plain(r.show[0].title), /Rs 4,350 left/);
  assert.match(plain(check(s, [sms]).show[0].text), /^KFC took Rs 650/);
});

test('stays quiet for everything else', () => {
  const s = ledger(5000, 1000);
  assert.deepEqual(check(s, [hbl('You paid PKR 2,500.00 to Imtiaz Super Market')]).show, []);
  assert.deepEqual(check(s, [hbl('You received PKR 2,500.00 from KFC GULBERG')]).show, []);
  assert.deepEqual(check(s, [kfc(650, 13 * 60)]).show, []);                              // arrived far too late
  assert.deepEqual(check(s, [{ p: 'pk.unknown.app', s: 'Unknown', b: 'You paid PKR 650 to KFC', t: NOW }]).show, []);
  for (const o of [{ warn: 0 }, { warn: 2 }, { goals: [] }]) assert.deepEqual(check(ledger(5000, 1000, o), [kfc(650)]).show, []);
  for (const bad of ['', 'unreadable', '{}']) assert.deepEqual(W.check(STRINGS, bad, [kfc(650)], {}, NOW).show, []);
});

test('a new month starts again', () => {
  const s = ledger(5000, 0), dec = new Date(2026, 11, 1, 15).getTime(), old = check(s, [kfc(4000)]);
  const r = check(s, [kfc(4000), { ...kfc(200), t: dec - MIN }], old.warned, dec);
  assert.match(plain(r.show[0].title), /Rs 4,800 left/);
});

test('two shops at once are not blamed on one', () => {
  assert.match(plain(check(ledger(5000, 0), [kfc(500, 3), hbl('You paid PKR 700 to FOODPANDA')]).show[0].text), /^You just spent Rs 1,200\./);
});

test('Urdu has every warning, with no gaps', () => {
  for (const spent of [0, 4000, 4350, 4900]) {
    const m = check(ledger(5000, spent, { lang: 'ur' }), [kfc(650)]).show[0];
    assert.match(m.title, /[\u0600-\u06ff]/); assert.doesNotMatch(m.title + m.text, /undefined|[{}]/);
  }
  const k = l => Object.keys(STRINGS[l]).sort().join();
  assert.equal(k('en'), k('ur'));
});

test('the page only reads, and always answers', () => {
  const said = [], phone = { load: () => JSON.stringify(ledger(5000, 1000)), readNotes: () => JSON.stringify({ n: 1, list: [kfc(650)] }), readSms: () => '[]', warned: () => '{}', tell: (a, b) => said.push([JSON.parse(a), JSON.parse(b)]) };
  W.run(phone, STRINGS, NOW);
  assert.equal(said[0][0].length, 1); assert.equal(said[0][1].$junk.a, 165000);
  W.run({ ...phone, readNotes: () => 'broken' }, STRINGS, NOW);
  assert.deepEqual(said[1], [[], {}]);
});

test('the choice survives saving', () => {
  assert.equal(E.readBackup(JSON.stringify(ledger(5000, 0))).warn, 1);
  const s = E.newState(); delete s.warn;
  assert.equal(E.readBackup(JSON.stringify(s)).warn, 0);
});

test('every Urdu text keeps the same blanks as the English one', () => {
  const blanks = s => (String(s).match(/\{\w\}/g) || []).sort().join();
  (function walk(e, u, p) {
    assert.deepEqual(Object.keys(u).sort(), Object.keys(e).sort());
    for (const k in e) {
      if (typeof e[k] === 'object') walk(e[k], u[k], p + k + '.');
      else if (typeof e[k] === 'string') { assert.ok(u[k], p + k); assert.equal(blanks(u[k]), blanks(e[k]), p + k); }
    }
  })(STRINGS.en, STRINGS.ur, '');
});
