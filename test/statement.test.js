// These statements are MADE UP. The first copies the column layout NayaPay is believed to use; check it against a real one.
const test = require('node:test');
const assert = require('node:assert');
const S = require('../app/assets/statement.js');
const E = require('../app/assets/engine.js');
const at = (mo, d, h, m) => new Date(2026, mo - 1, d, h, m || 0).getTime();
const NOW = at(12, 26, 12), MIN = 60000;

const NAYA = `Customer Name,Test Person
Account,NayaPay 0300
Opening Balance,"Rs. 1,000"

TIMESTAMP,TYPE,DESCRIPTION,AMOUNT,BALANCE
02 Dec 2026 11:17 PM,Raast In,"Incoming fund transfer from Ali Raza
easypaisa Bank-1234|Transaction ID 67a1","+5,000.00","6,000.00"
03 Dec 2026 09:05 AM,Raast Out,"Outgoing fund transfer to Sana Bibi
JazzCash-5678|Transaction ID 67a2","-2,000","4,000"
04 Dec 2026 01:30 PM,Online Transaction,"Paid to Foodpanda
Karachi PK|Transaction ID 67a3",-899.50,"3,100.50"
04 Dec 2026 01:30 PM,Mobile Top-up,"Mobile top-up purchased|Zong 0300",-100,"3,000.50"
05 Dec 2026 06:00 PM,ATM,"ATM cash withdrawal",-1000,"2,000.50"
`;
const imp = (s, text, bank) => { const r = E.planImport(s, S.read(text).rows, bank || 'nayapay'); E.applyImport(s, r); return r; };

test('reads a NayaPay-style statement', () => {
  const r = S.read(NAYA);
  assert.equal(r.rows.length, 5);
  assert.equal(r.checked, true);
  assert.equal(r.bad, 0);
  assert.match(r.before, /NayaPay/);
  assert.equal(r.rows[0].t, at(12, 2, 23, 17));
  const s = E.newState();
  imp(s, NAYA);
  assert.deepEqual(s.tx.map(x => [x.d, x.a, x.who, x.kind, x.cat]), [['in', 500000, 'Ali Raza', 'normal', 'other'], ['out', 200000, 'Sana Bibi', 'normal', 'other'],
    ['out', 89950, 'Foodpanda', 'normal', 'food'], ['out', 10000, 'Mobile top-up purchased', 'normal', 'load'], ['out', 100000, 'ATM cash withdrawal', 'cash', 'other']]);
  const w = E.wallets(s, NOW).find(x => x.k === 'nayapay');
  assert.equal(w.bal, 200050);
  assert.equal(w.name, 'NayaPay');
});

test('debit and credit columns, newest first, day/month dates, no times', () => {
  const r = S.read(`Date;Particulars;Cheque No;Debit;Credit;Balance
15/12/2026;POS IMTIAZ;;2,500.00;;7,500.00
03/12/2026;SALARY ACME;;;10,000.00;10,000.00
;Total;;2,500.00;10,000.00;`);
  assert.deepEqual(r.rows.map(x => [x.d, x.a, x.timed]), [['in', 1000000, false], ['out', 250000, false]]);
  assert.equal(new Date(r.rows[0].t).getDate(), 3);
  assert.equal(r.checked, true);
});

test('unsigned amounts: direction comes from the balance or the type', () => {
  const r = S.read('Transaction Date,Details,Type,Amount,Balance\n2026-12-01 10:00,A,Credit,500,500\n2026-12-02 10:00,B,x,200,300\n2026-12-03 10:00,C,x,50,350');
  assert.deepEqual(r.rows.map(x => x.d), ['in', 'out', 'in']);
  const q = S.read('Date,Description,Amount\n01-Dec-26,A,500 DR\n02-Dec-26,B,(300)\n03-Dec-26,C,200 CR');
  assert.deepEqual(q.rows.map(x => x.d), ['out', 'out', 'in']);
  const u = S.read('Date,Description,Amount\n01-Dec-26,A,500\n02-Dec-26,B,300');
  assert.deepEqual(u.rows.map(x => x.d), ['', '']);
  const s = E.newState();
  E.applyImport(s, E.planImport(s, u.rows, 'hbl'));
  assert.ok(s.tx.every(x => x.why === 'unsure'));
});

test('date styles', () => {
  for (const d of ['02 Dec 2026 11:17 PM', '2026-12-02 23:17:00', '02/12/2026 23:17', '2-Dec-26 11:17 pm', 'Dec 2, 2026 11:17 PM', '02-12-2026 23:17'])
    assert.equal(S.when(d).t, at(12, 2, 23, 17), d);
  assert.equal(S.when('31/02/2026'), null);
  assert.equal(S.when('Total'), null);
  assert.equal(new Date(S.read('Date,Amount\n12/25/2026,-5\n01/02/2026,-6').rows[0].t).getMonth(), 0);
});

test('wrong files are named, not guessed', () => {
  assert.equal(S.read('%PDF-1.7 ...').error, 'pdf');
  assert.equal(S.read('PK\u0003\u0004...').error, 'excel');
  assert.equal(S.read('hello,world\n1,2').error, 'columns');
  assert.equal(S.read('').error, 'empty');
  assert.equal(S.read('Date,Amount\n').error, 'empty');
});

test('same statement twice, or overlapping months, adds nothing twice', () => {
  const s = E.newState();
  imp(s, NAYA);
  assert.equal(imp(s, NAYA).already, 5);
  const more = NAYA + '06 Dec 2026 06:00 PM,Raast Out,"Outgoing fund transfer to Bilal",-500,"1,500.50"\n';
  assert.equal(imp(s, more).add.length, 1);
  assert.equal(s.tx.length, 6);
});

test('two identical rows in one statement both count', () => {
  const s = E.newState();
  imp(s, 'Date,Description,Amount\n01-Dec-26,Tea,-50\n01-Dec-26,Tea,-50');
  assert.equal(E.summary(s, NOW).out, 10000);
});

test('payments already in from alerts or typed by hand are matched, and stay matched', () => {
  const s = E.newState();
  E.addMessages(s, [{ p: 'com.nayapay.app', s: 'NayaPay', b: 'You sent PKR 2,000 to Sana', t: at(12, 3, 9, 6) }]);
  E.addByHand(s, { a: 89950, d: 'out', cat: 'food', t: at(12, 4, 20), from: 'nayapay' });
  const r = imp(s, NAYA);
  assert.equal(r.match.length, 2);
  assert.equal(r.add.length, 3);
  assert.equal(E.summary(s, NOW).out, 200000 + 89950 + 10000);
  assert.equal(imp(s, NAYA).already, 5);
});

test('an alert that arrives after its statement row is not added again', () => {
  const s = E.newState();
  imp(s, NAYA);
  E.addMessages(s, [{ p: 'com.nayapay.app', s: 'NayaPay', b: 'You sent PKR 2,000 to Sana', t: at(12, 3, 9, 6) }]);
  assert.equal(s.tx.length, 5);
});

test('cash and other banks with the same amount are left alone', () => {
  const s = E.newState();
  E.addByHand(s, { a: 200000, d: 'out', t: at(12, 3, 9) });
  assert.equal(imp(s, NAYA).match.length, 0);
});

test('the statement settles a payment that was waiting for an answer', () => {
  const s = E.newState();
  E.addMessages(s, [{ p: 'com.nayapay.app', s: 'NayaPay', b: 'Transaction completed: PKR 5,000 - Ali', t: at(12, 2, 23, 18) }]);
  assert.equal(s.tx[0].why, 'unsure');
  imp(s, NAYA);
  assert.equal(s.tx[0].why, '');
  assert.equal(s.tx[0].d, 'in');
  assert.equal(s.tx.length, 5);
});

test('late card settlement is asked about, not counted twice', () => {
  const s = E.newState();
  E.addMessages(s, [{ p: 'com.nayapay.app', s: 'NayaPay', b: 'You spent PKR 899.50 at Foodpanda', t: at(12, 2, 9) }]);
  assert.equal(imp(s, NAYA).ask, 1);
  assert.equal(E.summary(s, NOW).out, 200000 + 89950 + 10000);
});

test('transfer between two own statements is one move', () => {
  const s = E.newState();
  imp(s, NAYA);
  imp(s, 'Date,Description,Debit,Credit\n02 Dec 2026 11:15 PM,Transfer,"5,000",', 'hbl');
  assert.equal(s.tx.filter(x => x.kind === 'move').length, 2);
  assert.equal(E.summary(s, NOW).in, 0);
});

test('a big statement is quick and a backup keeps it', () => {
  const rows = ['Date,Description,Amount'];
  for (let i = 0; i < 5000; i++) rows.push(`${1 + i % 28}-${['Jan', 'Feb', 'Mar', 'Apr'][i % 4]}-26 10:${10 + i % 50},Shop ${i},-${100 + i % 300}`);
  const s = E.newState(), t0 = Date.now();
  s.lang = 'en';
  imp(s, rows.join('\n'));
  assert.equal(s.tx.length, 5000);
  assert.ok(Date.now() - t0 < 3000);
  assert.deepEqual(E.readBackup(JSON.stringify(s)), s);
});


test('money received in the first row is never counted as spent', () => {
  const H = 'TIMESTAMP,TYPE,DESCRIPTION,AMOUNT,BALANCE\n';
  const file = (type, out, top) => (top || '') + H + `2026-11-02 10:00,${type},Ali Khan,"1,700","2,700"\n2026-11-03 10:00,Raast Out,KFC,"${out}500","2,200"\n2026-11-04 10:00,Raast Out,PSO,"${out}300","1,900"`;
  for (const type of ['Payment received', 'Incoming payment', 'Refund of purchase', 'Purchase Reversal']) for (const out of ['', '-']) assert.equal(S.read(file(type, out)).rows[0].d, 'in', type + out);
  assert.equal(S.read(file('Payment', '-')).rows[0].d, 'in');                               // only outgoing rows are marked
  assert.equal(S.read(file('Payment', '', 'Opening Balance,"Rs. 1,000"\n')).rows[0].d, 'in');  // the opening balance proves it
  assert.equal(S.read(file('Payment', '', 'Opening Balance,"Rs. 4,400"\n')).rows[0].d, 'out');
});

test('adding a statement again corrects a payment an older version read the wrong way', () => {
  const s = E.newState(), text = 'TIMESTAMP,TYPE,DESCRIPTION,AMOUNT,BALANCE\n2026-11-02 10:00,Payment received,Ali Khan,"1,700","2,700"\n2026-11-03 10:00,Raast Out,KFC,-500,"2,200"';
  imp(s, text);
  s.tx[0].d = 'out';
  assert.equal(E.month(s, at(11, 15, 1)).out, 220000);
  const r = imp(s, text);
  assert.deepEqual([r.add.length, r.already, r.fix.length], [0, 2, 1]);
  assert.equal(E.month(s, at(11, 15, 1)).out, 50000);
  assert.equal(E.month(s, at(11, 15, 1)).in, 170000);
  E.flip(s, s.tx[0].id);                                   // the person's own word is final
  assert.equal(imp(s, text).fix.length, 0);
  assert.equal(s.tx[0].d, 'out');
});

test('a fee already inside the amount is not added again', () => {
  const H = 'Date,Details,Amount,Fee,Balance\n01-11-2026,A,-100,0,900\n';
  assert.equal(S.read(H + '02-11-2026,B,-200,15,700').rows[1].f, 0);
  assert.equal(S.read(H + '02-11-2026,B,-200,15,685').rows[1].f, 1500);
});

test('the same month laid out differently by the bank counts once; equal real payments still count', () => {
  const H = 'TIMESTAMP,TYPE,DESCRIPTION,AMOUNT,BALANCE\n', s = E.newState();
  imp(s, H + '2026-11-02 10:00:05,Raast Out,Ali,-1700,5000\n2026-11-02 11:00,Raast Out,Ali,-1700,3300');
  assert.equal(imp(s, H + '02 Nov 2026 10:00 AM,Raast Out,Ali,"-1,700.00","5,000.00"\n02 Nov 2026 11:00 AM,Raast Out,Ali,"-1,700.00","3,300.00"').already, 2);
  assert.equal(imp(s, H + '2026-11-02 11:00,Raast Out,Ali,-1700,3300\n2026-11-02 12:00,Raast Out,Ali,-1700,1600').add.length, 1);
  assert.equal(E.month(s, at(11, 15, 1)).out, 510000);
});

test('the list behind a month adds up to its total', () => {
  const s = E.newState();
  imp(s, NAYA);
  E.addByHand(s, { a: 170000, d: 'out', cat: 'food', t: at(12, 9, 12) });
  s.tx[1].f = 1500;
  const m = E.spending(s, NOW);
  assert.equal(m.out, E.month(s, NOW).out);
  assert.equal(m.accounts.reduce((n, a) => n + a.out, 0), m.out);
  assert.deepEqual(m.accounts.map(a => [a.k, a.n]), [['nayapay', 3], ['cash', 1]]);
});
