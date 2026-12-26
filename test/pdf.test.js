// Every statement here is MADE UP. The files in pdf/ were printed by Edge; the rest are written by make-pdf.js. Needs a JDK.
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { execFileSync } = require('node:child_process');
const S = require('../app/assets/statement.js'), E = require('../app/assets/engine.js'), make = require('./make-pdf.js');
const root = path.join(__dirname, '..'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hisaab-pdf-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const lock = (l, more) => ({ lock: l, password: '1234', ...more }), good = make();
const cases = { // name: [bytes, password]
  naya: ['naya'], centred: ['centred'], noyear: ['noyear'], tight: ['tight'],
  plain: [good], a85: [make({ filter: 'a85' })], lzw: [make({ filter: 'lzw' })], rotated: [make({ rotate: 1 })], packed: [make({ packed: 1 })], badIndex: [make({ breakIndex: 1 })],
  editOnly: [make({ lock: 'aes-128', password: '' })], cut: [good.subarray(0, good.length - 300)],
  noise: [Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.from(Array.from({ length: 5000 }, (_, i) => (i * 7919) % 251))])],
  picture: [Buffer.from('%PDF-1.4\n1 0 obj <</Type/Catalog/Pages 2 0 R>> endobj 2 0 obj <</Kids[3 0 R]/Count 1>> endobj 3 0 obj <</Type/Page/Parent 2 0 R>> endobj trailer <</Root 1 0 R>>')],
  loop: [Buffer.from('%PDF-1.4\n1 0 obj <</Type/Catalog/Pages 2 0 R>> endobj 2 0 obj <</Kids[2 0 R 2 0 R]>> endobj 4 0 obj 4 0 R endobj trailer <</Root 1 0 R>>')]
};
for (const l of ['rc4-40', 'rc4-128', 'aes-128', 'aes-256']) {
  cases[l] = [make(lock(l)), '1234']; cases[l + ' packed'] = [make(lock(l, { packed: 1 })), '1234'];
  cases[l + ' none'] = [make(lock(l)), '']; cases[l + ' wrong'] = [make(lock(l)), '12345'];
}
const got = {};
test.before(() => {
  execFileSync('javac', ['-encoding', 'UTF-8', '-d', tmp, path.join(root, 'app/src/pk/hisaab/ledger/PdfText.java'), path.join(__dirname, 'PdfCli.java')]);
  const names = Object.keys(cases), args = names.map((n, i) => {
    let f = path.join(__dirname, 'pdf', cases[n][0] + '.pdf');
    if (typeof cases[n][0] !== 'string') fs.writeFileSync(f = path.join(tmp, i + '.pdf'), cases[n][0]);
    return f + '=' + (cases[n][1] || '');
  });
  execFileSync('java', ['-cp', tmp, 'pk.hisaab.ledger.PdfCli', ...args], { maxBuffer: 1e8 }).toString('utf8').trim().split('\n').forEach((l, i) => { got[names[i]] = JSON.parse(l); });
});
const day = t => { const d = new Date(t); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].join('-'); };

test('the same small statement, stored in every way', () => {
  for (const n of Object.keys(cases)) {
    if (!/^(plain|a85|lzw|rotated|packed|badIndex|editOnly|cut)$|^(rc4|aes)-\d+( packed)?$/.test(n)) continue;
    const r = S.readPdf(got[n]);
    assert.ok(r.rows, n);
    assert.deepEqual(r.rows.map(x => [day(x.t), x.d, x.a, x.bal, x.desc]), [['2026-12-2', 'in', 4500000, 4600000, 'SALARY (ACME)'], ['2026-12-3', 'out', 1500000, 3100000, 'House rent'], ['2026-12-14', 'out', 145050, 2954950, 'Foodpanda']], n);
    assert.equal(r.checked, true, n);
  }
});

test('a locked file is never opened without its password', () => {
  for (const l of ['rc4-40', 'rc4-128', 'aes-128', 'aes-256']) { assert.equal(got[l + ' none'], 'locked'); assert.equal(got[l + ' wrong'], 'locked'); }
});

test('broken files and pictures are named, not guessed', () => {
  for (const n of ['noise', 'loop', 'picture']) assert.ok(got[n] === 'unreadable' || S.readPdf(got[n]).error === 'scan', n);
  assert.equal(S.readPdf([[{ y: 1, s: 9, w: [[0, 20, 'Hello'], [22, 40, 'there']] }]]).error, 'columns');
});

test('NayaPay-style pages: wrapped text, times under dates, headings on each page', () => {
  const r = S.readPdf(got.naya);
  assert.equal(got.naya.length > 1, true);
  assert.equal(r.rows.length, 48);
  assert.deepEqual([r.checked, r.bad, r.off], [true, 0, 0]);
  assert.match(r.before, /NayaPay/);
  assert.ok(r.rows.every(x => x.timed));
  const s = E.newState();
  E.applyImport(s, E.planImport(s, r.rows, 'nayapay'));
  assert.deepEqual([...new Set(s.tx.map(x => x.who))], ['Ali Raza', 'Sana Bibi', 'Foodpanda', 'Mobile top-up purchased']);
  assert.equal(E.planImport(s, r.rows, 'nayapay').already, 48);
});

test('bank-style table: stacked headings, centred rows, two dates, empty cells', () => {
  const r = S.readPdf(got.centred);
  assert.equal(r.rows.length, 40);
  assert.deepEqual([r.checked, r.bad, r.off], [true, 0, 0]);
  assert.equal(r.rows[2].desc, 'POS PURCHASE IMTIAZ SUPER MARKET KARACHI PAKISTAN CARD 1234 REF 998877');
  assert.equal(r.rows[0].ref, '004411');
});

test('rows without a year, and columns close together', () => {
  assert.deepEqual(S.readPdf(got.noyear).rows.map(x => [day(x.t), x.d, x.a]), [['2025-12-28', 'out', 230000], ['2025-12-31', 'in', 1000000], ['2026-1-2', 'out', 62000]]);
  const r = S.readPdf(got.tight);
  assert.deepEqual(r.rows.map(x => [x.d, x.a, x.desc]), [['out', 150000, 'Transfer to Bilal Ahmed'], ['in', 1200000, 'Received from Hina'], ['out', 432175, 'K-Electric bill']]);
  assert.equal(r.checked, true);
});

test('a missing row is noticed', () => {
  const p = JSON.parse(JSON.stringify(got.plain));
  p[0] = p[0].filter(l => !l.w.some(w => w[2] === 'House'));
  const r = S.readPdf(p);
  assert.deepEqual([r.checked, r.off], [false, 1]);
});

test('the same month as PDF and as CSV counts once, in either order', () => {
  const csv = S.read('Date,Description,Debit,Credit,Balance\n02/12/2026,SALARY (ACME),,"45,000.00","46,000.00"\n03/12/2026,House rent,"15,000.00",,"31,000.00"\n14/12/2026,Foodpanda,"1,450.50",,"29,549.50"\n14/12/2026,Foodpanda,"1,450.50",,"28,099.00"').rows, pdf = S.readPdf(got.plain).rows;
  for (const [a, b, left] of [[csv, pdf, 0], [pdf, csv, 1]]) {
    const s = E.newState();
    E.applyImport(s, E.planImport(s, a, 'hbl'));
    const r = E.planImport(s, b, 'hbl');
    assert.deepEqual([r.already, r.add.length], [3, left]);
    E.applyImport(s, r);
    assert.equal(E.planImport(s, a, 'hbl').add.length + E.planImport(s, b, 'hbl').add.length, 0);
    assert.equal(E.planImport(s, a, 'meezan').add.length, a.length);
  }
});
