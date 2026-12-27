const test = require('node:test');
const assert = require('node:assert');
const V = require('../app/assets/vendors.js'), H = require('../app/assets/habits.js'), E = require('../app/assets/engine.js');
const NOW = new Date(2026, 10, 20, 14).getTime();
const cat = (who, body) => E.categorise(E.newState(), 'out', who, body || '');

test('every shop on the list is found by each of its names, and no name is on two lines', () => {
  const owner = {}, bad = [];
  for (const [c, habit, names] of V.LIST) {
    assert.ok(E.OUT_CATS.includes(c), c); assert.ok(['', 'junk', 'ride', 'shop', 'subs', 'smoke', 'fun'].includes(habit), habit);
    for (const item of names.split('|')) {
      const all = item.split('=');
      for (const raw of all) {
        const n = V.plain(raw), v = V.find(n);
        if (owner[n] && owner[n] !== all[0]) bad.push(n + ' twice');
        owner[n] = all[0];
        if (!v) { if (raw !== all[0] || all.length < 2) bad.push(raw + ' not found'); } else if (v.name !== all[0] || v.cat !== c) bad.push(raw + ' -> ' + v.name);
      }
    }
  }
  assert.deepEqual(bad, []);
  assert.ok(V.count > 700);
});

test('people are never taken for shops', () => {
  const people = 'Imtiaz Ahmed|IMTIAZ|Naheed Akhtar|Warda Khan|Nishat Fatima|Fazal Din|Mahir Ali|Ali Chughtai|Salman Hemani|Dr Essa Khan|Junaid Khan|J Khan|Sana Bibi|Maria Bashir|Hafeez Ullah|Bilal Ahmed|Faisal Mehmood|Saeed Anwar|Karim Bux|Jamil Ahmed|Javed Iqbal|Zahid Hussain|Rasheed Ahmed|Khalifa Umar|Shaheen Akhtar|Kausar Parveen|Hameed Khan|Farooq Azam|Jalal Khan|Nabila Aslam|Zubaida Khatoon|Hamza Shell|Edhi Bilquis|Agha Ali|Bin Yamin|Sapna Go|Amir Khan|Rahim Yar|Dawood Sons|Metro Khan|Chase Smith|Generation Next|Ego Khan|Saya Ali|Steam Ali|Haji Karim|Data Ali|Student Ali|Shifa Noor|Indus Ali|Iqra Aziz|Iqra Khan|Allied Khan';
  const hit = people.split('|').filter(p => V.find(p) && p !== 'Hamza Shell').map(p => p + ' -> ' + V.find(p).name);
  assert.deepEqual(hit, []);
  assert.deepEqual((people + '|Asad Zuberi|Shelley Khan|Ahmed Batalvi|Tabassum Mallick|Usman Autor').split('|').filter(p => p !== 'Hamza Shell' && cat(p) !== 'other'), []);
});

test('bank spellings of well-known shops', () => {
  for (const [text, name, c] of [
    ['FOODPANDA*ORDER 88121', 'Foodpanda', 'food'], ['WWW.FOODPANDA.PK', 'Foodpanda', 'food'], ["MC DONALD'S DHA PH 6", "McDonald's", 'food'], ['POS 4411 KFC GULBERG LAHORE PK', 'KFC', 'food'],
    ['BURGERKING CLIFTON', 'Burger King', 'food'], ['IMTIAZ SUPER MARKET', 'Imtiaz', 'food'], ['METRO CASH & CARRY', 'Metro Cash & Carry', 'food'], ['METRO SHOES DOLMEN', 'Metro Shoes', 'shop'], ['METRO BUS LAHORE', 'Metro Bus', 'travel'],
    ['SHELL PAKISTAN LTD', 'Shell', 'travel'], ['PSO PETROL PUMP', 'PSO', 'travel'], ['TOTAL PARCO F-10', 'Total Parco', 'travel'], ['DAEWOO EXPRESS', 'Daewoo Express', 'travel'], ['SNGPL', 'SNGPL', 'bills'], ['K-ELECTRIC', 'K-Electric', 'bills'],
    ['STORM FIBER', 'StormFiber', 'bills'], ['ZONG', 'Zong', 'load'], ['GUL AHMED TEXTILE', 'Gul Ahmed', 'shop'], ['POS 4411 EGO LAHORE PK', 'Ego', 'shop'], ['ALKARAM STUDIO', 'Alkaram', 'shop'], ['BATA PAKISTAN', 'Bata', 'shop'],
    ['CHUGHTAI LAB', 'Chughtai Lab', 'health'], ['DVAGO PHARMACY', 'Dvago', 'health'], ['SHAUKAT KHANUM MEMORIAL', 'Shaukat Khanum', 'health'], ['BEACONHOUSE SCHOOL', 'Beaconhouse', 'school'], ['INTERWOOD MOBEL', 'Interwood', 'home'],
    ['QIST BAZAAR', 'QistBazaar', 'committee'], ['NETFLIX.COM', 'Netflix', 'fun'], ['فوڈ پانڈا', 'Foodpanda', 'food'], ['J. JUNAID JAMSHED', 'J.', 'shop']
  ]) { assert.equal(H.vendor(text), name, text); assert.equal(cat(text), c, text); }
});

test('shops that are not on the list are sorted by the words in their name', () => {
  for (const [who, c] of [['AL MADINA BROAST', 'food'], ['BISMILLAH GENERAL STORE', 'food'], ['Rehan Milk Shop', 'food'], ['Ahmed Medicos', 'health'], ['AL NOOR MEDICAL STORE', 'health'], ['Ali Filling Station', 'travel'], ['Malik Tyre Shop', 'travel'],
    ['HASSAN FABRICS', 'shop'], ['Noor Boutique', 'shop'], ['Bright Future Grammar', 'school'], ['Khan Sanitary', 'home'], ['Bilal Ahmed', 'other']]) assert.equal(cat(who), c, who);
});

test('the bank\'s own words do not decide', () => {
  assert.equal(cat('Bilal Ahmed', 'PKR 500 sent to Bilal Ahmed via Internet Banking'), 'other');
  assert.equal(cat('Bilal Ahmed', 'Rs 500 sent to Bilal Ahmed from HabibMetro Mobile App'), 'other');
  assert.equal(cat('Bilal Ahmed', 'Rs 500 sent to Bilal Ahmed for house rent'), 'home');
  for (const t of ['Telenor Microfinance Bank', 'Jazz Cash', 'Habib Metro Bank', 'Download it from Google Play', 'Paid with Samsung Pay']) assert.equal(V.find(t), null, t);
  assert.equal(V.find('KFC paid with Samsung Pay').name, 'KFC');
});

test('correcting one branch corrects the shop, and other shops stay', () => {
  const s = E.newState(), put = (who, t) => { const x = E.addByHand(s, { a: 100, d: 'out', cat: 'food', who, t }); return x; };
  const a = put('KFC GULBERG', NOW), b = put('POS 12 KFC DHA', NOW + 1), c = put('Foodpanda', NOW + 2);
  s.learned['out:kfc dha'] = 'food';
  E.setCategory(s, a.id, 'family');
  assert.deepEqual([a.cat, b.cat, c.cat], ['family', 'family', 'food']);
  assert.equal(E.categorise(s, 'out', 'KFC CLIFTON', ''), 'family');
  assert.equal(E.categorise(s, 'out', 'POS 12 KFC DHA', ''), 'family');
  assert.equal(E.categorise(s, 'out', 'Kfcee Ali', ''), 'other');
});

test('old payments are sorted again once, but never against the person', () => {
  const s = E.newState();
  const put = (who, c, src) => { const x = E.addByHand(s, { a: 100, d: 'out', cat: c, who, t: NOW }); x.src = src || 'HBL'; return x; };
  put('INTERWOOD', 'other'); put('IMTIAZ SUPER MARKET', 'shop'); put('Khaadi', 'food', 'hand'); put('Bilal Ahmed', 'family'); put('Rehan Milk Shop', 'other'); put('Sapphire', 'family');
  s.learned['out:sapphire'] = 'family'; delete s.sorted;
  const n = E.readBackup(JSON.stringify(s));
  assert.deepEqual(n.tx.map(x => x.cat), ['home', 'food', 'food', 'family', 'food', 'family']);
  n.tx[0].cat = 'gift';
  assert.equal(E.readBackup(JSON.stringify(n)).tx[0].cat, 'gift');
});

test('fast enough for a cheap phone', () => {
  const t = process.hrtime.bigint();
  for (let i = 0; i < 20000; i++) V.find('POS ' + i + ' SOME SHOP NAME IN LAHORE');
  assert.ok(Number(process.hrtime.bigint() - t) / 1e6 < 1500);
});

const P = require('../app/assets/places.js');
test('smaller places from the map are known, with or without what the bank adds', () => {
  assert.ok(P.count > 9000, String(P.count));
  const seen = {};
  for (const c in P.NAMES) for (const e of P.NAMES[c].slice(1, -1).split('|')) { assert.match(e, /^[a-z0-9 ]+=[a-i]$/); assert.equal(e[0], c); assert.ok(!seen[e]); seen[e] = 1; }
  for (const [who, c] of [['LARISH GUEST HOUSE', 'travel'], ['POS 881 LAZZAT FOODS KARACHI PK', 'food'], ['COSY WATER PARK', 'fun'], ['Alpine Gelato Gulberg', 'food'], ['CINEPAX', 'fun'], ['Netflix', 'fun'], ['Body Fit Gym', 'fun']]) assert.equal(cat(who), c, who);
  assert.equal(H.vendor('POS 881 LAZZAT FOODS KARACHI PK'), 'Lazzat Foods');
});

test('no mix of common names is taken for a place', () => {
  const n = 'Muhammad Ahmed Ali Hassan Hussain Khan Malik Butt Chaudhry Shah Syed Mirza Qureshi Siddiqui Abbasi Awan Rajput Khattak Afridi Baloch Memon Abdul Rehman Rahim Karim Aziz Rashid Bilal Usman Umar Hamza Imran Irfan Iqbal Kamran Nadeem Naveed Noman Saad Saeed Sajid Salman Shahid Tariq Waqas Zahid Zubair Faisal Farhan Adnan Asad Asim Fatima Ayesha Sana Hina Maryam Rabia Sadia Saima Shazia Sidra Uzma Zainab Kiran Nida Bibi Begum'.split(' ');
  const hit = [];
  for (const a of n) { if (H.shop(a)) hit.push(a); for (const b of n) { if (H.shop(a + ' ' + b)) hit.push(a + ' ' + b); if (H.shop('Muhammad ' + a + ' ' + b)) hit.push('Muhammad ' + a + ' ' + b); } }
  assert.deepEqual(hit, []);
});

test('looking up a new payee stays quick', () => {
  const t = process.hrtime.bigint();
  for (let i = 0; i < 2000; i++) H.shop('Some New Shop Name ' + i + 'x');
  assert.ok(Number(process.hrtime.bigint() - t) / 1e6 < 1000, String(Number(process.hrtime.bigint() - t) / 1e6));
});

test('a plan made before outings existed is shared out again', () => {
  const s = E.newState(); E.setPlan(s, { income: 5000000, people: 4, fixed: { home: 1500000 }, own: {} }, NOW);
  assert.ok(s.plan.t.fun > 0); delete s.plan.t.fun;
  const n = E.readBackup(JSON.stringify(s));
  assert.equal(E.refreshPlan(n, NOW), true); assert.ok(n.plan.t.fun > 0); assert.equal(E.refreshPlan(n, NOW), false);
});
