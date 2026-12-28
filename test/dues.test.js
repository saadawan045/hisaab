const test = require('node:test');
const assert = require('node:assert');
const E = require('../app/assets/engine.js');
const H = require('../app/assets/habits.js');
const D = require('../app/assets/dues.js');
const fs = require('fs'), vm = require('vm');
const S = vm.runInNewContext(fs.readFileSync(__dirname + '/../app/assets/strings.js', 'utf8') + ';STRINGS');
const at = (y, mo, d, h) => new Date(y, mo - 1, d, h === undefined ? 12 : h).getTime();
const NOW = at(2026, 12, 28);
let n = 0;
const pay = (s, who, rs, t, cat, d) => { const x = { id: 'b' + n++, t, a: rs * 100, f: 0, d: d || 'out', kind: 'normal', who, src: 'HBL', ref: '', cat: cat || E.categorise(s, 'out', who, ''), why: '' }; s.tx.push(x); return x; };
const bill = (s, o, now) => D.addBill(s, Object.assign({ name: 'Rent', cat: 'home', a: 1500000, day: 1 }, o), now || NOW);
const com = (s, o, now) => D.addCom(s, Object.assign({ name: 'Family', a: 1000000, n: 5, from: D.monthNo(NOW), day: 5, mine: 3 }, o), now || NOW);
const plus = (t, days) => { const d = new Date(t); d.setDate(d.getDate() + days); return d.getTime(); };

test('a bill comes round every month, also on the 31st and over the new year', () => {
  const s = E.newState(); bill(s, { day: 31 }, at(2026, 1, 1));
  const due = now => { const v = D.billViews(s, now)[0]; s.bills[0].done[v.m] = 1; const x = new Date(v.due); return [x.getMonth() + 1, x.getDate(), x.getFullYear()]; };
  assert.deepEqual(due(at(2026, 1, 10)), [1, 31, 2026]);
  assert.deepEqual(due(at(2026, 2, 1)), [2, 28, 2026]);
  assert.deepEqual(due(at(2026, 4, 2)), [3, 31, 2026]);      // March was missed, so it comes first
  assert.deepEqual(due(at(2026, 4, 2)), [4, 30, 2026]);
  s.bills = []; bill(s, { day: 5 });                         // added on 28 December: next is January, not a missed December
  assert.deepEqual(due(NOW), [1, 5, 2027]);
});

test('school fees every three months', () => {
  const s = E.newState(); bill(s, { every: 3, day: 10, from: D.monthNo(at(2026, 11, 1)) }, at(2026, 11, 1));
  assert.equal(D.billViews(s, at(2026, 11, 3))[0].days, 7);
  s.bills[0].done[D.monthNo(at(2026, 11, 1))] = 1;
  const v = D.billViews(s, at(2026, 11, 12))[0];
  assert.equal(new Date(v.due).getMonth() + 1, 2);
});

test('a missed bill stays until paid, then the next month shows', () => {
  const s = E.newState(), b = bill(s, { day: 5 }, at(2026, 12, 1));
  let v = D.billViews(s, at(2026, 12, 9))[0];
  assert.equal(v.days, -4);
  D.payBill(s, b, v.m, { a: 1500000, from: 'cash', t: at(2026, 12, 25) });
  v = D.billViews(s, at(2026, 12, 25))[0];
  assert.equal(new Date(v.due).getMonth(), 0);              // January is still to pay although December was paid late
  assert.equal(s.tx[0].cat, 'home');
});

test('a bank payment settles the bill it belongs to, once', () => {
  const s = E.newState();
  bill(s, { name: 'K-Electric', key: 'k-electric', cat: 'bills', a: 0, day: 15 }, at(2026, 11, 1));
  pay(s, 'K-Electric', 4500, at(2026, 11, 12)); 
  assert.equal(new Date(D.billViews(s, at(2026, 11, 13))[0].due).getMonth() + 1, 12);
  s.bills = []; s.tx = [];                                  // two meters, one company
  bill(s, { name: 'Home meter', key: 'k-electric', cat: 'bills', a: 0, day: 15 }, at(2026, 11, 1));
  bill(s, { name: 'Shop meter', key: 'k-electric', cat: 'bills', a: 0, day: 15 }, at(2026, 11, 1));
  pay(s, 'K-Electric', 4500, at(2026, 11, 12));
  assert.deepEqual(D.billViews(s, at(2026, 11, 13)).map(v => new Date(v.due).getMonth() + 1), [11, 12]);
  // ticked by hand first, then the alert for the same payment arrives: January is not settled by it
  s.bills = []; s.tx = [];
  const b = bill(s, { key: 'landlord', day: 1 }, at(2026, 11, 20));
  D.payBill(s, b, D.monthNo(at(2026, 12, 1)));
  pay(s, 'Landlord', 15000, at(2026, 12, 20), 'home');
  assert.equal(new Date(D.billViews(s, at(2026, 12, 21))[0].due).getMonth() + 1, 1);
});

test('payments that repeat are offered as bills; shopping is not', () => {
  const s = E.newState();
  for (const m of [9, 10, 11]) { pay(s, 'K-Electric', 3000 + m * 100, at(2026, m, 10 + m % 3)); pay(s, 'Malik Sahib', 25000, at(2026, m, 2), 'home'); pay(s, 'KFC', 900, at(2026, m, 5)); pay(s, 'Rashid', 100 * m, at(2026, m, 6), 'other'); }
  const r = D.repeats(s, NOW);
  assert.deepEqual(r.map(x => [x.name, x.a, x.cat]), [['K-Electric', 0, 'bills'], ['Malik Sahib', 2500000, 'home']]);
  D.addBill(s, { name: 'Light', cat: 'bills', a: 0, day: r[0].day, key: r[0].key }, NOW);
  s.noBill['$malik sahib'] = 1;
  assert.deepEqual(D.repeats(s, NOW), []);
});

test('in a committee everyone pays in and takes out the same', () => {
  for (const size of [2, 5, 12, 60]) {
    const s = E.newState(), c = com(s, { n: size, mine: size });
    const v = D.comView(s, c, NOW);
    assert.equal(v.pot, c.a * size);                        // each turn receives exactly what one person pays in all
    for (let i = 1; i <= size; i++) D.payCom(s, c, i);
    D.gotCom(s, c);
    const e = D.comView(s, c, plus(D.comDate(c, size), 2));
    assert.equal(e.put, e.got); assert.equal(e.owed + e.debt, 0); assert.ok(e.over);
  }
});

test('committee payments: from the bank, by hand, and missed', () => {
  const s = E.newState(), c = com(s, { from: D.monthNo(at(2026, 10, 1)) }, at(2026, 10, 1));
  pay(s, 'Auntie', 10000, at(2026, 10, 4), 'committee'); pay(s, 'Auntie', 9000, at(2026, 11, 4), 'committee');
  D.payCom(s, c, 3, { from: 'cash' }); s.tx[s.tx.length - 1].t = at(2026, 12, 25);
  const v = D.comView(s, c, NOW);
  assert.deepEqual(Object.keys(v.months), ['1', '3']);       // the Rs 9,000 is something else, and the hand entry counts once
  assert.equal(v.late, 1); assert.equal(v.next, 2);
});

test('joining a committee that has already started', () => {
  const s = E.newState(), v = D.comView(s, com(s, { from: D.monthNo(at(2026, 10, 1)), mine: 2 }), NOW);
  assert.equal(v.paid, 3); assert.equal(v.got, v.pot); assert.equal(v.late, 0); assert.equal(v.next, 4);
  assert.equal(v.debt, 2000000);
});

test('zakat: money in a committee is owed to me until my turn, and a debt after it', () => {
  const s = E.newState(), c = com(s, { from: D.monthNo(at(2026, 10, 1)), mine: 5 });
  assert.equal(E.zakatStart(s, NOW).owed, 3000000);
  c.mine = 1; c.given = { 1: 1 };
  const z = E.zakatStart(s, NOW);
  assert.equal(z.debt, 2000000); assert.equal(z.owed, 0);
  c.n = 40; c.names.length = 40;                            // only what must be paid within the coming lunar year is taken off
  assert.equal(E.zakatStart(s, NOW).debt, 12 * 1000000);
});

test('a committee pot is not income for the plan', () => {
  const s = E.newState();
  for (const m of [9, 10, 11]) pay(s, 'Office', 40000, at(2026, m, 1), 'salary', 'in');
  for (const m of [9, 10, 11]) pay(s, 'Family', 50000, at(2026, m, 3), 'committee', 'in');
  assert.equal(E.guess(s, NOW).income, 4000000);
  assert.equal(E.month(s, at(2026, 11, 9)).in, 9000000);
});

test('drawing lots keeps everyone, their ticks and the turns already given', () => {
  const s = E.newState(), names = ['Ali', 'Sana', 'Bilal', 'Hina', 'Omar', 'Zoya'];
  for (let k = 0; k < 200; k++) {
    s.coms = []; const c = com(s, { n: 6, names, mine: 4, runs: 1 });
    c.given = { 1: 1 }; D.tick(c, 2, 2, true); D.tick(c, 2, 0, true);
    let seed = k * 7 + 1; D.draw(c, m => (seed = seed * 1103515245 + 12345 & 0x7fffffff) % m);
    assert.deepEqual(c.names.slice().sort(), names.slice().sort());
    assert.equal(c.names[0], 'Ali'); assert.equal(c.names[c.mine - 1], 'Hina');
    assert.deepEqual(Object.keys(c.paid[2]).map(p => c.names[p]).sort(), ['Ali', 'Bilal']);
  }
});

test('coming up lists what is near, soonest first', () => {
  const s = E.newState(); bill(s, { day: 3 }); com(s, { from: D.monthNo(at(2027, 1, 1)), day: 1, mine: 1 }); bill(s, { name: 'Far', day: 25 });
  assert.deepEqual(D.coming(s, NOW).map(x => [x.k, x.days]), [['com', 4], ['turn', 4], ['bill', 6]]);
});

test('reminders: two days before and on the day, only when wanted', () => {
  const s = E.newState(); const b = bill(s, { day: 3 }); com(s, { from: D.monthNo(at(2027, 1, 1)), day: 10, mine: 1 });
  assert.deepEqual(D.reminders(s, NOW, S.en), []);
  s.remind = 1;
  const r = D.reminders(s, NOW, S.en), days = r.map(x => new Date(x.t).toDateString().slice(4, 10) + ' ' + x.k.replace(/\d/g, ''));
  assert.deepEqual(days.slice(0, 5), ['Jan 01 bill', 'Jan 03 bill', 'Jan 08 com', 'Jan 10 com', 'Jan 10 turn']);
  assert.match(r[0].title, /Rent/); assert.match(r[0].text, /15,000/);
  for (const x of D.reminders(s, NOW, S.ur, true)) { assert.doesNotMatch(x.title + x.text, /15,000|10,000|50,000|undefined|\{/); }
  for (const x of D.reminders(s, NOW, S.ur)) assert.doesNotMatch(x.title + x.text, /undefined|\{/);
  b.done[D.monthNo(at(2027, 1, 1))] = 1;
  assert.ok(!D.reminders(s, NOW, S.en).some(x => x.k.startsWith('bill') && new Date(x.t).getMonth() === 0 && new Date(x.t).getDate() < 5));
});

test('backup is asked for monthly, and not on day one', () => {
  const s = E.newState();
  for (let i = 0; i < 25; i++) pay(s, 'KFC', 100, plus(NOW, -40 + i));
  assert.ok(D.backupDue(s, NOW) <= NOW);
  s.saved = plus(NOW, -10); assert.ok(D.backupDue(s, NOW) > NOW);
  s.saved = plus(NOW, -31); assert.ok(D.backupDue(s, NOW) <= NOW);
  s.saveAsk = NOW; assert.ok(D.backupDue(s, NOW) > plus(NOW, 13));
  s.tx.length = 5; assert.equal(D.backupDue(s, NOW), 0);
});

test('a split payment counts in both places and the total never changes', () => {
  const s = E.newState(), x = pay(s, 'IMTIAZ SUPER MARKET', 500, at(2026, 12, 20)), before = E.month(s, NOW);
  assert.equal(E.split(s, x.id, 20000, 'smoke'), true);
  assert.equal(x.a, 50000);
  const m = E.month(s, NOW), g = k => H.view(s, H.make(k, '', 100000, NOW), NOW).spent;
  assert.equal(m.out, before.out); assert.equal(m.count, 1); assert.deepEqual([m.cats.food, m.cats.smoke], [30000, 20000]);
  assert.equal(m.places['$imtiaz super market'].n, 1); assert.equal(m.places['$imtiaz super market'].a, 50000);
  assert.equal(g('smoke'), 20000); assert.equal(g('junk'), 0); assert.equal(g('v:imtiaz'), 50000);
  assert.equal(E.split(s, x.id, 5000, 'sadaqah'), true);
  assert.equal(E.sadaqahView(s, NOW).month, 5000);
  const c = E.calendar(s, NOW, NOW).cells[19]; assert.deepEqual([c.out, c.give, c.n], [45000, 5000, 1]);
  assert.equal(E.wallets(s, NOW).find(w => w.name === 'HBL').out, 50000);
  for (const bad of [[25000, 'shop'], [0, 'shop'], [-5, 'shop'], [1000, 'nope'], [1000, 'food']]) assert.equal(E.split(s, x.id, ...bad), false);
  assert.equal(E.split(s, x.id, 1000, 'smoke'), true); assert.equal(x.parts.length, 3);
  const b = E.readBackup(JSON.stringify(s)); assert.deepEqual(b.tx[0].parts, x.parts);
  s.tx[0].parts[0].a++; assert.equal(E.readBackup(JSON.stringify(s)).tx[0].parts, undefined);
  E.unsplit(s, x.id); assert.equal(E.month(s, NOW).cats.food, 50000);
});

test('a split bank payment is still recognised when the bank repeats itself', () => {
  const s = E.newState(), t = at(2026, 12, 20);
  E.addMessages(s, [{ s: 'HBL', b: 'PKR 500.00 has been debited from your A/C at IMTIAZ SUPER MARKET.', t }]);
  E.split(s, s.tx[0].id, 20000, 'smoke');
  E.addMessages(s, [{ s: 'HBL Mobile', p: 'com.hbl.android.hblmobilebanking', b: 'You paid PKR 500.00 to Imtiaz Super Market', t: t + 60000 }]);
  assert.equal(s.tx.length, 1);
});

test('a report hides names, numbers and links but keeps the shape', () => {
  const r = D.redact('Dear SAADIA KHAN, PKR 12,345.50 debited from A/C 0123-4567 to Bilal Ahmed (0300-1234567) IBAN PK36SCBL0000001123456702 on 19-Nov-26. Visit www.bank.com/x or a.b@mail.pk');
  assert.doesNotMatch(r, /saadia|khan|bilal|ahmed|scbl|bank\.com|mail/i); assert.doesNotMatch(r, /[0-8]/);
  assert.match(r, /PKR 99,999\.99 debited from A\/C 9999-9999 to xxx xxx/); assert.match(r, /99-Nov-99/);
  const u = D.redact('علی رضا کو ۵۰۰ روپے بھیجے گئے'); assert.doesNotMatch(u, /علی|رضا|۵/); assert.match(u, /روپے/);
  assert.equal(D.redact(''), '');
});

test('bills and committees survive a backup, damaged ones do not', () => {
  const s = E.newState(), b = bill(s), c = com(s, { names: ['Ali', '<b>x</b>'] }); b.done[24323] = 1; D.tick(c, 1, 0, true); s.remind = 1; s.simple = 1; s.noBill['$x'] = 1;
  const r = E.readBackup(JSON.stringify(s));
  assert.deepEqual([r.bills, r.coms, r.remind, r.simple, r.noBill], [s.bills, s.coms, 1, 1, { $x: 1 }]);
  s.bills.push(null, { id: 1 }, Object.assign({}, b, { day: 40 }), Object.assign({}, b, { every: 5 })); s.coms.push(Object.assign({}, c, { n: 1 }), Object.assign({}, c, { a: 'x' }), Object.assign({}, c, { mine: 9 }));
  const q = E.readBackup(JSON.stringify(s)); assert.equal(q.bills.length, 1); assert.equal(q.coms.length, 1);
  delete s.bills; delete s.coms; delete s.noBill; assert.deepEqual(E.readBackup(JSON.stringify(s)).coms, []);
});

test('the version shown in reports is the version of the app', () => {
  const m = /versionCode="(\d+)" android:versionName="(\d+)"/.exec(fs.readFileSync(__dirname + '/../app/AndroidManifest.xml', 'utf8'));
  assert.equal(m[1], m[2]);
  assert.match(fs.readFileSync(__dirname + '/../app/assets/app.js', 'utf8'), new RegExp('VERSION = ' + m[1] + ','));
});
