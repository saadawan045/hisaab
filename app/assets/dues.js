/* What is coming up: bills, committees (kameti), zakat and backups. Also the ready-written messages, and hiding private details in a report.
 * Like engine.js: no network, no Android code, old JavaScript, money in whole paisa. */
(function (root) {
  'use strict';
  var node = typeof module !== 'undefined' && module.exports;
  var E = node ? require('./engine.js') : root.Engine, H = node ? require('./habits.js') : root.Habits, Banks = node ? require('./banks.js') : root.Banks;
  var DAY = 86400000, MAX_BILLS = 40, MAX_COMS = 12, EVERY = [1, 2, 3, 6, 12];
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function whole(v) { return typeof v === 'number' && isFinite(v) && v >= 0 && v % 1 === 0; }

  // ---------- dates ----------
  // Months are counted as one running number, so "every 3 months" is simple arithmetic.
  function monthNo(t) { var d = new Date(t); return d.getFullYear() * 12 + d.getMonth(); }
  // The 31st becomes the last day of a shorter month.
  function dateIn(no, day, hour) { var y = Math.floor(no / 12), m = no % 12, last = new Date(y, m + 1, 0).getDate(); return new Date(y, m, Math.min(day, last), hour || 0).getTime(); }
  function midnight(t) { var d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); }
  function daysTo(t, now) { return Math.round((midnight(t) - midnight(now)) / DAY); }      // rounding absorbs clock changes

  function newId(list, now) { var id = now; while (list.some(function (x) { return x.id === id; })) id++; return id; }

  // ---------- bills ----------
  // {id, name, cat, a: usual amount or 0 when it varies, day, every: months, from: first month, key: payee, done: {month: 1}}
  function addBill(state, o, now) {
    var b = { id: newId(state.bills, now), name: String(o.name).trim().slice(0, 40), cat: o.cat, a: o.a || 0, day: o.day, every: o.every || 1, from: o.from || monthNo(now), key: o.key || '', done: {}, t: midnight(now) };
    state.bills.push(b);
    return b;
  }
  function payee(x) { return H.vendor(x.who).toLowerCase(); }
  function buys(state) { return state.tx.filter(function (x) { return !x.why && x.kind === 'normal' && x.d === 'out'; }); }

  // Which months of which bill a recorded payment has settled. Each payment settles one bill once.
  function settled(state) {
    var used = {}, r = {}, seen, list = buys(state).sort(function (a, b) { return a.t - b.t; });
    state.bills.forEach(function (b) {
      var paid = r[b.id] = {};
      Object.keys(b.done).forEach(function (m) { paid[m] = 1; });
      seen = {};                                            // months that already have their own payment
      list.forEach(function (x) {
        if (used[x.id] || x.bill) return;                   // written down from the bill itself, so already ticked
        if (b.key ? payee(x) !== b.key : x.cat !== b.cat || payee(x) !== b.name.toLowerCase()) return;
        // A bill due on the 1st is often paid in the last days of the month before.
        var near = [-1, 0, 1].map(function (i) { return monthNo(x.t) + i; }).filter(function (m) { return on(b, m) && !seen[m]; })
          .map(function (m) { return { m: m, off: (x.t - dateIn(m, b.day)) / DAY }; }).filter(function (o) { return o.off >= -14 && o.off <= 28; })
          .sort(function (p, q) { return (q.off <= 20) - (p.off <= 20) || p.m - q.m; })[0];        // the oldest one still open, unless it is very late
        if (near) { paid[near.m] = seen[near.m] = 1; used[x.id] = 1; }
      });
    });
    return r;
  }
  function on(b, m) { return m >= b.from && (m - b.from) % b.every === 0; }

  // The bill's next unpaid date. A missed one stays until it is paid or the next is due.
  function nextBill(b, paid, now) {
    var here = monthNo(now), late = null, m, due;
    for (m = here - b.every - 1; m <= here + b.every + 1; m++) {
      if (!on(b, m)) continue;
      due = dateIn(m, b.day);
      if (due < midnight(now)) { late = !paid[m] && due >= b.t ? { m: m, due: due } : null; continue; }
      if (late && daysTo(due, now) > 5) return late;
      if (!paid[m]) return { m: m, due: due };
    }
    return late;
  }
  function billViews(state, now) {
    var paid = settled(state);
    return state.bills.map(function (b) {
      var n = nextBill(b, paid[b.id], now);
      return { b: b, m: n ? n.m : 0, due: n ? n.due : 0, days: n ? daysTo(n.due, now) : 0, paidNow: !!paid[b.id][monthNo(now)] };
    }).sort(function (p, q) { return p.due - q.due; });
  }
  function payBill(state, b, m, o) {                         // o: {a, from, t} writes the payment too
    b.done[m] = 1;
    if (!o) return null;
    var x = E.addByHand(state, { a: o.a, d: 'out', cat: b.cat, who: b.name, from: o.from, t: o.t });
    x.bill = b.id;
    return x;
  }

  // Payments that come back every month and could be a bill.
  var REPEAT = ['bills', 'home', 'school', 'fun', 'load', 'health', 'other'];
  function repeats(state, now) {
    var by = {}, here = monthNo(now), known = {};
    state.bills.forEach(function (b) { known['$' + (b.key || b.name.toLowerCase())] = 1; });
    buys(state).forEach(function (x) {
      if (!x.who || x.t > now || monthNo(x.t) < here - 3 || REPEAT.indexOf(x.cat) < 0) return;
      var k = '$' + payee(x), g = by[k] = by[k] || { key: payee(x), name: H.vendor(x.who), cat: x.cat, list: [], months: {} };
      g.list.push(x); g.months[monthNo(x.t)] = 1;
    });
    return Object.keys(by).filter(function (k) { return !known[k] && !has(state.noBill, k); }).map(function (k) { return by[k]; }).filter(function (g) {
      var n = Object.keys(g.months).length, all = g.list.map(function (x) { return x.a; }), low = Math.min.apply(0, all), high = Math.max.apply(0, all);
      g.days = g.list.map(function (x) { return new Date(x.t).getDate(); }).sort(function (a, b) { return a - b; });
      g.steady = high - low <= high * 0.02;
      // About once a month. Outside bills, rent and fees the amount must also stay the same.
      return n >= 3 && g.list.length <= n + 1 && (g.steady || ['bills', 'home', 'school'].indexOf(g.cat) >= 0) && g.days[g.days.length - 1] - g.days[0] <= 12;
    }).map(function (g) { return { key: g.key, name: g.name, cat: g.cat, a: g.steady ? g.list[g.list.length - 1].a : 0, day: g.days[Math.floor(g.days.length / 2)] }; }).slice(0, 5);
  }

  // ---------- committees ----------
  // Everyone pays the same amount every month and each turn receives the whole pot once: nobody gains or loses.
  // {id, name, a, n: turns, from: first month, day, mine: my turn or 0, runs: I collect the money, names, me: {turn: 1} I paid, paid: {turn: {place: 1}}, given: {turn: 1}}
  function addCom(state, o, now) {
    var c = { id: newId(state.coms, now), name: String(o.name).trim().slice(0, 40), a: o.a, n: o.n, from: o.from, day: o.day, mine: o.mine || 0, runs: !!o.runs, names: [], me: {}, paid: {}, given: {}, t: midnight(now) };
    for (var i = 0; i < c.n; i++) c.names.push(String((o.names || [])[i] || '').trim().slice(0, 40));
    // Joined late: the months before today are taken as paid, and a turn already past as received.
    for (i = 1; i <= c.n; i++) if (dateIn(c.from + i - 1, c.day) < c.t) { c.me[i] = 1; c.given[i] = 1; }
    state.coms.push(c);
    return c;
  }
  function comDate(c, turn) { return dateIn(c.from + turn - 1, c.day); }
  // My own payments found in the ledger: the exact amount, marked Committee.
  function myTurns(state, c, taken) {
    var paid = {}, seen = {}, i;
    for (i = 1; i <= c.n; i++) if (c.me[i]) paid[i] = 1;
    buys(state).forEach(function (x) {
      if (x.com || taken[x.id] || x.cat !== 'committee' || x.a !== c.a) return;
      for (var k = 1; k <= c.n; k++) { var off = (x.t - comDate(c, k)) / DAY; if (!seen[k] && off >= -15 && off < 16) { paid[k] = seen[k] = 1; taken[x.id] = 1; return; } }
    });
    return paid;
  }
  function comView(state, c, now, taken) {
    var paid = myTurns(state, c, taken || {}), v = { c: c, pot: c.a * c.n, turn: 0, paid: Object.keys(paid).length, late: 0, over: false, months: paid }, i;
    for (i = 1; i <= c.n; i++) {
      if (daysTo(comDate(c, i), now) <= 0) v.turn = i;
      if (!paid[i] && !v.next) v.next = i;
      if (!paid[i] && daysTo(comDate(c, i), now) < 0) v.late++;
    }
    v.over = v.turn === c.n && !v.next && daysTo(comDate(c, c.n), now) < 0;
    v.show = Math.max(1, Math.min(c.n, v.turn && c.given[v.turn] ? v.turn + 1 : v.turn || 1));       // the turn being collected
    v.put = v.paid * c.a;
    v.got = c.mine && c.given[c.mine] ? v.pot : 0;
    v.due = v.next ? comDate(c, v.next) : 0;
    v.days = v.next ? daysTo(v.due, now) : 0;
    v.mineDate = c.mine ? comDate(c, c.mine) : 0;
    v.collected = Object.keys(c.paid[v.show] || {}).length;
    // Money lent to the others so far, or still owed to them (at most the coming twelve months), for zakat.
    v.owed = Math.max(0, v.put - v.got);
    var left = 0;
    for (i = 1; i <= c.n; i++) if (!paid[i] && daysTo(comDate(c, i), now) <= 354) left++;
    v.debt = Math.min(Math.max(0, v.got - v.put), left * c.a);
    return v;
  }
  function comViews(state, now) { var taken = {}; return state.coms.map(function (c) { return comView(state, c, now, taken); }); }
  function payCom(state, c, turn, o) {
    c.me[turn] = 1;
    if (c.runs && c.mine) tick(c, turn, c.mine - 1, true);
    if (!o) return null;
    var x = E.addByHand(state, { a: c.a, d: 'out', cat: 'committee', who: c.name, from: o.from });
    x.com = c.id;                                            // already ticked, so it is not matched a second time
    return x;
  }
  function gotCom(state, c, o) {
    c.given[c.mine] = 1;
    return o ? E.addByHand(state, { a: c.a * c.n, d: 'in', cat: 'committee', who: c.name, from: o.from }) : null;
  }
  function tick(c, turn, place, yes) { var p = c.paid[turn] = c.paid[turn] || {}; if (yes) p[place] = 1; else delete p[place]; }

  // Draws lots for the turns that have not been given yet. rnd(n) returns a whole number below n.
  function draw(c, rnd) {
    var open = [], i;
    for (i = 1; i <= c.n; i++) if (!c.given[i]) open.push(i - 1);
    var old = c.names.slice(), order = open.slice(), moved = {};
    for (i = order.length - 1; i > 0; i--) { var j = rnd(i + 1), s = order[i]; order[i] = order[j]; order[j] = s; }
    open.forEach(function (at, k) { c.names[at] = old[order[k]]; moved[order[k]] = at; });
    if (c.mine && has(moved, c.mine - 1)) c.mine = moved[c.mine - 1] + 1;
    // Ticks belong to people, so they move with them.
    Object.keys(c.paid).forEach(function (t) { var n = {}; Object.keys(c.paid[t]).forEach(function (p) { n[has(moved, p) ? moved[p] : p] = 1; }); c.paid[t] = n; });
  }

  // For the zakat form: paid in but not received is money owed to me; received but not yet paid back is a debt.
  function comZakat(state, now) { return comViews(state, now).reduce(function (r, v) { r.owed += v.owed; r.debt += v.debt; return r; }, { owed: 0, debt: 0 }); }

  // ---------- coming up ----------
  function coming(state, now, within) {
    var list = [], to = within === undefined ? 14 : within;
    billViews(state, now).forEach(function (v) { if (v.due && v.days <= to) list.push({ k: 'bill', id: v.b.id, name: v.b.name, icon: v.b.cat, a: v.b.a, due: v.due, days: v.days, m: v.m }); });
    comViews(state, now).forEach(function (v) {
      var c = v.c;
      if (v.next && v.days <= to) list.push({ k: 'com', id: c.id, name: c.name, icon: 'committee', a: c.a, due: v.due, days: v.days, m: v.next });
      if (c.mine && !c.given[c.mine] && daysTo(v.mineDate, now) <= to) list.push({ k: 'turn', id: c.id, name: c.name, icon: 'committee', a: v.pot, due: v.mineDate, days: daysTo(v.mineDate, now), m: c.mine });
    });
    var z = E.zakatView(state, now);
    if (z && !z.again && z.due && daysTo(z.next, now) <= to) list.push({ k: 'zakat', id: 0, name: '', icon: 'zakat', a: 0, due: z.next, days: daysTo(z.next, now), m: 0 });
    return list.sort(function (a, b) { return a.due - b.due; });
  }

  // ---------- backup ----------
  var BACKUP = 30, SNOOZE = 14;
  function backupDue(state, now) {
    if (state.tx.length < 20) return 0;                      // little to lose yet
    var first = state.tx.reduce(function (m, x) { return Math.min(m, x.t); }, now), at = Math.max(state.saved ? state.saved + BACKUP * DAY : Math.min(first + 7 * DAY, now), state.saveAsk ? state.saveAsk + SNOOZE * DAY : 0);
    return at;
  }

  // ---------- phone reminders ----------
  // Worked out ahead for two months, because Hisaab may stay closed. hide: leave amounts out (the app lock is on).
  function say(text, parts) { return text.replace(/\{(\w)\}/g, function (_, k) { return parts[k]; }); }
  function iso(s) { return '\u2068' + s + '\u2069'; }
  function reminders(state, now, t, hide) {
    if (state.remind !== 1) return [];
    var list = [], end = now + 60 * DAY, paid = settled(state);
    function add(due, before, k, title, text) {
      before.forEach(function (n) {
        var d = new Date(due), at = new Date(d.getFullYear(), d.getMonth(), d.getDate() - n, 10).getTime();
        if (at > now && at <= end) list.push({ t: at, k: k, title: title(n), text: text });
      });
    }
    function when(n) { return n ? say(t.r_in, { n: n }) : t.today; }
    state.bills.forEach(function (b) {
      for (var m = monthNo(now); m <= monthNo(end); m++) if (on(b, m) && !paid[b.id][m]) add(dateIn(m, b.day), [2, 0], 'bill' + b.id, function (n) { return say(t.r_bill, { s: iso(b.name), d: when(n) }); }, (b.a && !hide ? iso(E.format(b.a)) + '. ' : '') + t.r_paid);
    });
    comViews(state, now).forEach(function (v) {
      var c = v.c;
      for (var i = 1; i <= c.n; i++) {
        if (!v.months[i]) add(comDate(c, i), [2, 0], 'com' + c.id, function (n) { return say(t.r_com, { s: iso(c.name), d: when(n) }); }, (hide ? '' : iso(E.format(c.a)) + '. ') + t.r_paid);
        if (i === c.mine && !c.given[i]) add(comDate(c, i), [0], 'turn' + c.id, function () { return say(t.r_turn, { s: iso(c.name) }); }, hide ? t.r_open : iso(E.format(v.pot)));
      }
    });
    var z = E.zakatView(state, now);
    if (z && z.due) add(z.next, [14, 0], 'zakat', function (n) { return n ? say(t.r_zakat, { n: n }) : t.zAgain; }, t.r_open);
    var b = backupDue(state, now);
    if (b) add(Math.max(b, now + DAY), [0], 'backup', function () { return t.k_title; }, t.k_how);
    return list.sort(function (p, q) { return p.t - q.t; }).slice(0, 60);
  }

  // ---------- a message that was read wrong ----------
  // Every number and every word that is not everyday bank language is hidden, so a report shows the shape of a message but not whose it is.
  var PLAIN = ('a ac account acct acc added admin alert amount an and app applicable apply approved at atm available avail avl bal balance bank banking been bill bills branch by c call card cash charge charged charges check cheque code complete completed confirm confirmed '
    + 'contact copy cr credit credited current customer date day dear debit debited declined deducted deposit deposited details dial did do dr due ending error failed fee fees for fraud from funds fund had has have helpline ibft id if in including inc incoming info insufficient into is it its '
    + 'less limit load loan local mobile money month name new no not number of on online or otp out outgoing over paid pay payment payments pending pin pkr please pos processed purchase raast received recd receipt ref reference refund refunded remaining request reversed rs rupees rupee sent service '
    + 'sms spent statement status success successful successfully swift tax tid time to today topup top total transaction transactions transfer transferred trx txn type unsuccessful up updated us using utility via visa mastercard paypak was wallet we were will with withdraw withdrawal withdrawn withheld wht fed '
    + 'you your yours am pm jan feb mar apr may jun jul aug sep sept oct nov dec january february march april june july august september october november december sir madam customer valued thank thanks').split(' ');
  var PLAIN_UR = 'روپے روپیہ رقم بینک اکاؤنٹ سے میں کو کا کی کے پر نے ہے ہیں ہو گئی گئے گیا بھیجی بھیجے موصول وصول ادا ادائیگی منتقل جمع نکالے بیلنس فیس آپ آپکے آپکی ٹرانزیکشن کامیاب ناکام نمبر تاریخ وقت اور'.split(' ');
  var plain = null;
  function redact(text) {
    if (!plain) {
      plain = {};
      PLAIN.concat(PLAIN_UR).forEach(function (w) { plain['$' + w] = 1; });
      Object.keys(Banks.NAMES).forEach(function (k) { Banks.NAMES[k].toLowerCase().split(/[^a-z]+/).forEach(function (w) { if (w) plain['$' + w] = 1; }); });
    }
    return String(text || '').slice(0, 1000).replace(/\S*(?:https?:|www\.|@|\.(?:com|pk|net|org)\b)\S*/gi, '[link]')
      .replace(/\[link\]|[0-9\u0660-\u0669\u06f0-\u06f9]|[A-Za-z\u00c0-\u024f\u0600-\u065f\u066e-\u06ef\u06fa-\u06ff\u0900-\u097f']+/g, function (w) {
        if (w === '[link]') return w;
        if (/^[0-9\u0660-\u0669\u06f0-\u06f9]$/.test(w)) return '9';
        return has(plain, '$' + w.toLowerCase()) ? w : 'xxx';
      });
  }

  // ---------- from a saved file ----------
  function ones(o, low, high) { var r = {}; Object.keys(o && typeof o === 'object' ? o : {}).forEach(function (k) { if (/^\d+$/.test(k) && +k >= low && +k <= high && o[k]) r[k] = 1; }); return r; }
  function text(v) { return typeof v === 'string' ? v.slice(0, 40) : ''; }
  function readBills(list) {
    return !Array.isArray(list) ? [] : list.filter(function (b) {
      return b && whole(b.id) && text(b.name) && E.OUT_CATS.indexOf(b.cat) >= 0 && whole(b.a) && whole(b.day) && b.day >= 1 && b.day <= 31 && EVERY.indexOf(b.every) >= 0 && whole(b.from) && whole(b.t);
    }).slice(0, MAX_BILLS).map(function (b) { return { id: b.id, name: text(b.name), cat: b.cat, a: b.a, day: b.day, every: b.every, from: b.from, key: text(b.key), done: ones(b.done, 0, 99999), t: b.t }; });
  }
  function readComs(list) {
    return !Array.isArray(list) ? [] : list.filter(function (c) {
      return c && whole(c.id) && text(c.name) && whole(c.a) && c.a > 0 && whole(c.n) && c.n >= 2 && c.n <= 60 && whole(c.from) && whole(c.day) && c.day >= 1 && c.day <= 31 && whole(c.mine) && c.mine <= c.n && whole(c.t);
    }).slice(0, MAX_COMS).map(function (c) {
      var r = { id: c.id, name: text(c.name), a: c.a, n: c.n, from: c.from, day: c.day, mine: c.mine, runs: !!c.runs, names: [], me: ones(c.me, 1, c.n), paid: {}, given: ones(c.given, 1, c.n), t: c.t };
      for (var i = 0; i < c.n; i++) r.names.push(text((c.names || [])[i]));
      Object.keys(ones(c.paid, 1, c.n)).forEach(function (t) { r.paid[t] = ones(c.paid[t], 0, c.n - 1); });
      return r;
    });
  }

  var api = { DAY: DAY, EVERY: EVERY, MAX_BILLS: MAX_BILLS, MAX_COMS: MAX_COMS, monthNo: monthNo, dateIn: dateIn, daysTo: daysTo, addBill: addBill, billViews: billViews, payBill: payBill, repeats: repeats,
    addCom: addCom, comDate: comDate, comView: comView, comViews: comViews, payCom: payCom, gotCom: gotCom, tick: tick, draw: draw, comZakat: comZakat, coming: coming, backupDue: backupDue, reminders: reminders, redact: redact, say: say, readBills: readBills, readComs: readComs };
  E.useDues(api);
  if (node) module.exports = api; else root.Dues = api;
})(this);
