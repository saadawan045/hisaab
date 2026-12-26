/* Ledger rules. No network, no AI, no Android code: runs the same in Node, a browser and the app.
 * All money is whole paisa, so sums never drift.
 * Kept to old JavaScript on purpose: cheap phones can have a WebView from 2016. */
(function (root) {
  'use strict';

  var MIN = 60000;

  // ---------- reading one message ----------

  var NUM = '(\\d[\\d,]*(?:\\.\\d{1,2})?)';
  var MONEY = new RegExp('(?:\\b(?:rs|pkr|rupees)\\b\\.?|₨)\\s*[:.]?\\s*' + NUM + '|' + NUM + '\\s*(?:pkr\\b|rs\\b|rupees\\b|/-)', 'gi');

  // Words that say a payment really happened.
  var IN_STRONG = /\b(you(?: have|'ve)? (?:successfully )?received|received (?:rs|pkr|from|in your)|sent you|credited|(?:transferred|deposited|added) (?:to|in|into) your|refunded|reversed)\b/i;
  var OUT_STRONG = /\b(debited|deducted|withdrawn|you(?: have|'ve)? (?:successfully )?(?:sent|paid|transferred|purchased)|(?:sent|paid|transferred) to (?!you))\b/i;
  var IN_WEAK = /\b(received|deposit(?:ed)?|salary|refund|cash ?in)\b/i;
  var OUT_WEAK = /\b(sent|paid|payment|purchased?|spent|charged|withdrawal|transferred|cash ?out)\b/i;

  var CODE = /\b(?:otp|code|pin|password)\b[^.\d]{0,30}\d{4,8}\b|\b\d{4,8}\b is (?:your|the)\b/i;
  var FAILED = /\b(failed|declined|unsuccessful|rejected|insufficient|could ?n[o']t|cannot|not (?:been )?(?:processed|completed|successful))\b/i;
  var PROMO = /\b(win|offer|discount|up ?to|apply|loan|subscribe|click|hurry|avail|lucky|prize|get (?:rs|pkr|free))\b/i;
  var NOT_YET = /\b(due|payable|last date|pay (?:by|before|now)|will be|requested|request)\b/i;
  var BILLER_THANKS = /\bpayment\b.*\breceived\b/i;
  var ATM = /\b(atm|cash ?withdraw(?:al|n)?|cash ?out)\b/i;

  function toPaisa(text) {
    var clean = String(text).replace(/[,\s]/g, '');
    if (!/^\d{1,10}(\.\d{1,2})?$/.test(clean)) return 0;
    var p = clean.split('.');
    return parseInt(p[0], 10) * 100 + (p[1] ? parseInt((p[1] + '0').slice(0, 2), 10) : 0);
  }

  // Banks and wallets send from a name (HBL) or a short code. A normal mobile number is a person,
  // and "you received Rs..." from a person is a common scam.
  function isPersonal(sender) {
    var s = String(sender || '').replace(/[\s()-]/g, '');
    return /^\+?\d{7,}$/.test(s);
  }

  function findParty(body, dir) {
    var words = dir === 'in' ? 'from|by' : 'to|at|for';
    var re = new RegExp('\\b(?:' + words + ')\\s+([A-Za-z][A-Za-z .&\'-]{1,38}?)' +
      '(?=\\s+(?:on|via|from|to|in|at|a/c|ac|acct|account|through|dated|ref|trx|txn|tid|fee|using|with|by|has|is|was|of|as)\\b|\\s*[,;:()\\d*]|\\.(?:\\s|$)|\\s*$|\\s*\\n)', 'gi');
    var m;
    while ((m = re.exec(body))) {
      var name = m[1].replace(/\s+/g, ' ').trim();
      if (!/^(your?|a\/?c|ac|acct|account|rs|pkr|the|this|any|more|help|details|info|mobile|card)\b/i.test(name)) return name;
    }
    return '';
  }

  function parse(sender, body) {
    body = String(body || '').replace(/[\u200b-\u200f\u202a-\u202e]/g, '');
    var m, main = 0, fee = 0;
    MONEY.lastIndex = 0;
    while ((m = MONEY.exec(body))) {
      var value = toPaisa(m[1] || m[2]);
      var before = body.slice(Math.max(0, m.index - 28), m.index);
      if (/(?:bal(?:ance)?|avl|available|limit)\b[^\d]{0,20}$/i.test(before)) continue;
      if (/(?:fees?|charges?|tax|fed|wht|commission)\b[^\d]{0,14}$/i.test(before)) { fee += value; continue; }
      if (!main) main = value;
    }
    if (!main) return null;

    var inS = IN_STRONG.test(body), outS = OUT_STRONG.test(body);
    var inW = inS || IN_WEAK.test(body), outW = outS || OUT_WEAK.test(body);
    var happened = inS || outS;

    if (CODE.test(body) && !happened) return null;
    if (FAILED.test(body) && !happened) return null;
    if ((PROMO.test(body) || NOT_YET.test(body)) && !happened) return null;
    if (!inW && !outW) return null;

    var dir, sure = true;
    if (inS !== outS) dir = inS ? 'in' : 'out';
    else if (inW !== outW) dir = inW ? 'in' : 'out';
    else { dir = 'out'; sure = false; }
    if (!inS && !outS && BILLER_THANKS.test(body)) { dir = 'out'; sure = false; }
    if (happened && PROMO.test(body) && /https?:|www\./i.test(body)) sure = false;

    if (FAILED.test(body) && !/cannot recogni[sz]e/i.test(body)) sure = false;

    var why = sure ? '' : 'unsure';
    if (isPersonal(sender)) why = 'fake';

    var ref = /\b(?:trx|txn|tid|trans(?:action)?|ref(?:erence)?|stan)\b\.?\s*(?:id|no|number)?\.?\s*[:#]?\s*([A-Z0-9]*\d[A-Z0-9]{4,})/i.exec(body);
    return {
      a: main, f: fee, d: dir,
      kind: dir === 'out' && ATM.test(body) ? 'cash' : 'normal',
      who: findParty(body, dir), ref: ref ? ref[1].toUpperCase() : '', why: why
    };
  }

  // ---------- categories ----------

  var OUT_CATS = ['food', 'bills', 'load', 'travel', 'shop', 'health', 'school', 'home', 'committee', 'family', 'other'];
  var IN_CATS = ['salary', 'sales', 'family', 'other'];
  var RULES = [
    ['bills', /k-?electric|\bkel\b|lesco|mepco|fesco|iesco|gepco|pesco|hesco|qesco|sepco|sngpl|ssgc|sui (?:gas|northern|southern)|wasa|ptcl|nayatel|stormfiber|electric|\bgas bill|\bbill\b|internet/i],
    ['load', /\b(?:load|top-?up|recharge|bundle|zong|telenor|ufone|jazz(?!cash)|scom)\b/i],
    ['food', /foodpanda|kfc|mcdonald|restaurant|cafe|bakery|bakers|sweets|kiryana|grocery|imtiaz|carrefour|metro cash|al-?fatah|chase up|\bmart\b|food|hotel/i],
    ['travel', /careem|uber|indrive|yango|bykea|daewoo|faisal movers|railway|petrol|fuel|\bpso\b|shell|total parco|attock|caltex|toll|m-?tag/i],
    ['health', /hospital|clinic|pharmacy|medical|chemist|medico|dvago|laborator|\blab\b|doctor/i],
    ['school', /school|college|university|academy|tuition|books/i],
    ['shop', /daraz|khaadi|outfitters|gul ahmed|sapphire|bata|store|traders|garments|mall/i],
    ['committee', /\b(?:committee|kameti|instal?lments?|loan)\b/i],
    ['home', /\brent\b|landlord|hardware|furniture/i]
  ];

  function learnKey(d, who) { return d + ':' + String(who || '').toLowerCase().replace(/[^a-z\u0600-\u06ff]+/g, ' ').trim(); }

  function categorise(state, d, who, body) {
    var key = learnKey(d, who);
    if (who && Object.prototype.hasOwnProperty.call(state.learned, key)) return state.learned[key];
    if (d === 'in') return /\bsalary\b|payroll/i.test(body || '') ? 'salary' : 'other';
    var text = (who || '') + ' ' + (body || '');
    for (var i = 0; i < RULES.length; i++) if (RULES[i][1].test(text)) return RULES[i][0];
    return 'other';
  }

  // ---------- ledger ----------

  function newState() {
    return { v: 1, lang: '', smsAsked: false, plan: null, lastSms: 0, learned: {}, tx: [] };
  }

  // Adds messages [{s: sender, b: body, t: time}] and returns how many entries were made.
  function addMessages(state, list) {
    var added = 0;
    var seen = {};
    state.tx.forEach(function (x) { seen[x.id] = 1; });
    list.slice().sort(function (a, b) { return a.t - b.t; }).forEach(function (msg) {
      if (msg.t > state.lastSms) state.lastSms = msg.t;
      var id = 'sms:' + msg.t + ':' + msg.s;
      if (seen[id]) return;
      var p = parse(msg.s, msg.b);
      if (!p) return;
      var x = { id: id, t: msg.t, a: p.a, f: p.f, d: p.d, kind: p.kind, who: p.who, src: msg.s, ref: p.ref,
        cat: categorise(state, p.d, p.who, msg.b), why: p.why, h: hash(msg.b) };

      for (var i = state.tx.length - 1; i >= 0; i--) {
        var o = state.tx[i];
        if (o.src === 'hand' || o.a !== x.a) continue;
        var gap = Math.abs(x.t - o.t);
        // The same alert delivered twice.
        if (o.src === x.src && o.d === x.d && ((x.ref && o.ref === x.ref) || (o.h === x.h && gap < 10 * MIN))) return;
        // A vague message matching a recent entry is probably about that same payment.
        if (x.why === 'unsure' && !o.why && o.d === x.d && gap < 3 * 24 * 60 * MIN) { x.why = 'twice'; break; }
        if (o.src === x.src || x.why || o.why) continue;
        // Out of one account and into another: own money moving. Totals net to zero either way.
        if (o.d !== x.d && gap <= 10 * MIN && o.kind === 'normal' && x.kind === 'normal') { o.kind = x.kind = 'move'; break; }
        // Two companies reporting one payment: ask rather than count twice.
        if (o.d === x.d && gap <= 3 * MIN) { x.why = 'twice'; break; }
      }
      if (x.why) x.body = msg.b;   // only kept until the person answers
      seen[id] = 1;
      state.tx.push(x);
      added++;
    });
    return added;
  }

  function hash(s) {
    var h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
    return h;
  }

  function find(state, id) {
    for (var i = 0; i < state.tx.length; i++) if (state.tx[i].id === id) return state.tx[i];
    return null;
  }

  function addByHand(state, o) {
    var t = o.t || Date.now(), id = 'hand:' + t, n = 0;
    while (find(state, id)) id = 'hand:' + t + '-' + (++n);
    var x = { id: id, t: t, a: o.a, f: 0, d: o.d, kind: o.kind || 'normal', who: (o.who || '').trim(), src: 'hand', ref: '', cat: o.cat || 'other', why: '' };
    state.tx.push(x);
    return x;
  }

  function remove(state, id) { state.tx = state.tx.filter(function (x) { return x.id !== id; }); }

  function confirm(state, id, dir) {
    var x = find(state, id);
    if (!x) return;
    if (x.d !== dir) { x.d = dir; x.kind = 'normal'; x.cat = categorise(state, dir, x.who, x.body); }
    x.why = '';
    delete x.body;
  }

  function setCategory(state, id, cat) {
    var x = find(state, id);
    if (!x) return;
    x.cat = cat;
    if (!x.who) return;
    var key = learnKey(x.d, x.who);
    state.learned[key] = cat;
    state.tx.forEach(function (y) { if (y.kind === 'normal' && learnKey(y.d, y.who) === key) y.cat = cat; });
  }

  function monthStart(now, shift) { var d = new Date(now); return new Date(d.getFullYear(), d.getMonth() + (shift || 0), 1).getTime(); }
  function sum(o) { return Object.keys(o).reduce(function (n, k) { return n + o[k]; }, 0); }

  // Everything counted in the month that contains `now`.
  function month(state, now) {
    var start = monthStart(now), end = monthStart(now, 1);
    var r = { start: start, in: 0, out: 0, cats: {}, days: {}, places: {}, cashLeft: 0, count: 0 };
    state.tx.forEach(function (x) {
      if (x.why || x.t < start || x.t >= end) return;
      var spent = x.f || 0;                       // fees are always a real cost
      if (x.kind === 'normal') { r.count++; if (x.d === 'in') r.in += x.a; else spent += x.a; }
      if (x.kind === 'cash') r.cashLeft += x.a;
      if (x.src === 'hand' && x.d === 'out') r.cashLeft -= x.a;
      if (!spent) return;
      var buy = x.kind === 'normal' && x.d === 'out', c = buy ? x.cat : 'other', day = new Date(x.t).getDate();
      r.out += spent;
      r.cats[c] = (r.cats[c] || 0) + spent;
      r.days[day] = r.days[day] || {};
      r.days[day][c] = (r.days[day][c] || 0) + spent;
      if (buy && x.who) {
        var k = '$' + x.who.toLowerCase();
        r.places[k] = r.places[k] || { who: x.who, n: 0, a: 0 };
        r.places[k].n++; r.places[k].a += x.a;
      }
    });
    r.cashLeft = Math.max(0, r.cashLeft);
    return r;
  }

  function summary(state, now) {
    var r = month(state, now);
    r.ask = state.tx.filter(function (x) { return x.why; });
    r.today = sum(r.days[new Date(now).getDate()] || {});
    return r;
  }

  // ---------- spending plan ----------
  // 1. Set aside what must be paid (rent, bills, fees, committee).
  // 2. Share out the rest, food first, using the person's own past months where known.
  // 3. If it does not fit, cut wants first, then travel/load/family, then savings, and food last.
  // Every rupee of income ends up in exactly one place; whatever is spare goes to savings.

  var FIXED = ['home', 'bills', 'school', 'committee'];
  var FLEX = ['food', 'health', 'travel', 'load', 'family', 'shop', 'other'];
  // Starting shares of the money left after fixed costs. Judgement calls, not official figures: tune them here.
  var SHARE = { travel: 0.10, load: 0.03, health: 0.05, family: 0.05, shop: 0.07, other: 0.05 };
  var FOOD_FIRST = 0.45, FOOD_EACH = 0.04, FOOD_MAX = 0.65, FOOD_CAP_EACH = 2500000; // cap: Rs 25,000 a person
  var STEP = 5000;                                                                    // round to Rs 50

  // Past months the app saw from the start; a half-seen month would make spending look too low.
  function fullMonths(state, now) {
    var first = state.tx.reduce(function (m, x) { return Math.min(m, x.t); }, Infinity), list = [];
    for (var i = 1; i <= 3; i++) {
      var start = monthStart(now, -i);
      if (first < start + 5 * 24 * 60 * MIN) list.push(month(state, start));
    }
    return list;
  }

  // What past months say; a person can correct all of it.
  function guess(state, now) {
    var past = fullMonths(state, now), g = { income: 0, cats: {} };
    var incomes = past.map(function (m) { return m.in; }).filter(Boolean).sort(function (a, b) { return a - b; });
    if (incomes.length) g.income = incomes[Math.floor((incomes.length - 1) / 2)];   // middle month, lower if even
    FIXED.concat(FLEX).forEach(function (c) {
      var total = past.reduce(function (n, m) { return n + (m.cats[c] || 0); }, 0);
      if (total) g.cats[c] = Math.round(total / past.length);
    });
    return g;
  }

  function share(input, history) {
    var t = {}, own = input.own || {}, rest = input.income;
    FIXED.forEach(function (c) { t[c] = own[c] || input.fixed[c] || 0; rest -= t[c]; });
    FLEX.forEach(function (c) { if (own[c]) { t[c] = own[c]; rest -= own[c]; } });
    var open = FLEX.filter(function (c) { return !own[c]; });
    if (rest < 0) {
      open.forEach(function (c) { t[c] = 0; });
      return { t: t, save: 0, short: -rest, tight: true };
    }
    var people = Math.max(1, input.people || 1), base = {};
    open.forEach(function (c) {
      base[c] = c === 'food' ? Math.min(rest * Math.min(FOOD_MAX, FOOD_FIRST + FOOD_EACH * (people - 1)), FOOD_CAP_EACH * people) : rest * SHARE[c];
      var h = history[c];
      // Cash often goes unrecorded, so history never lowers food or health.
      t[c] = !h ? base[c] : c === 'food' || c === 'health' ? Math.max(h, base[c]) : (h + base[c]) / 2;
    });
    var save = Math.min(input.income * 0.10, rest * 0.20);
    var over = open.reduce(function (n, c) { return n + t[c]; }, 0) + save - rest;
    function cut(cats, part) {
      if (over <= 0) return;
      cats = cats.filter(function (c) { return !own[c]; });
      var can = cats.reduce(function (n, c) { return n + t[c] * part; }, 0);
      if (!can) return;
      var k = Math.min(1, over / can) * part;
      cats.forEach(function (c) { over -= t[c] * k; t[c] -= t[c] * k; });
    }
    cut(['shop', 'other'], 0.5);
    cut(['travel', 'load', 'family'], 0.25);
    if (over > 0) { var less = Math.min(save, over); save -= less; over -= less; }
    cut(['shop', 'other'], 1);
    cut(['travel', 'load', 'family'], 0.5);
    cut(open, 1);
    var used = 0;
    open.forEach(function (c) { t[c] = Math.max(0, Math.floor(t[c] / STEP + 1e-6) * STEP); used += t[c]; });
    save = rest - used;
    return { t: t, save: save, short: 0, tight: save < input.income * 0.03 };
  }

  // input: { income, people, fixed: {home, bills, school, committee}, own: {category: amount} }
  function setPlan(state, input, now) {
    var r = share(input, guess(state, now).cats);
    state.plan = { income: input.income, people: input.people, fixed: input.fixed, own: input.own || {}, m: monthStart(now),
      t: r.t, save: r.save, short: r.short, tight: r.tight };
  }

  // A new month gets a fresh plan that has learned from the last one.
  function refreshPlan(state, now) {
    if (!state.plan || state.plan.m === monthStart(now)) return false;
    setPlan(state, state.plan, now);
    return true;
  }

  function planView(state, now) {
    var p = state.plan, m = month(state, now), d = new Date(now), day = d.getDate();
    var days = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(), left = days - day + 1;
    var today = m.days[day] || {}, budget = 0, before = 0, now_ = 0, extra = 0;
    var rows = FIXED.concat(FLEX).map(function (c) {
      var target = p.t[c] || 0, spent = m.cats[c] || 0, fixed = FIXED.indexOf(c) >= 0;
      if (fixed) extra += Math.max(0, spent - target);
      else { budget += target; now_ += today[c] || 0; before += spent - (today[c] || 0); }
      var state_ = spent > target ? 'over' : !fixed && spent && spent / target > day / days + 0.15 ? 'fast' : 'ok';
      return { c: c, fixed: fixed, target: target, spent: spent, left: target - spent, state: state_,
        perDay: fixed ? 0 : Math.max(0, Math.floor((target - spent) / left / 100) * 100) };
    }).filter(function (r) { return r.target || r.spent; });
    var worst = null;
    rows.forEach(function (r) {
      if (r.state === 'ok' || r.fixed) return;       // nobody can hold back on rent
      if (r.c === 'other' && worst) return;          // a named category is more useful advice; "other" comes last
      if (!worst || r.spent - r.target * day / days > worst.spent - worst.target * day / days) worst = r;
    });
    var seen = guess(state, now).income;
    return { rows: rows, save: p.save, short: p.short, tight: p.tight, daysLeft: left, worst: worst, total: p.income - p.save, spent: m.out,
      safe: Math.floor((budget - extra - before) / left) - now_,
      newIncome: seen && Math.abs(seen - p.income) > p.income * 0.15 ? seen : 0 };
  }

  function readPlan(p) {
    function money(v) { return typeof v === 'number' && v >= 0 && v % 1 === 0; }
    function all(o) { return o && typeof o === 'object' && Object.keys(o).every(function (k) { return OUT_CATS.indexOf(k) >= 0 && money(o[k]); }); }
    return p && money(p.income) && p.income > 0 && money(p.people) && all(p.fixed) && all(p.own) && all(p.t) && money(p.save) && money(p.short) && isFinite(p.m) ? p : null;
  }

  // ---------- month story ----------

  // Facts for the story of the month containing `when`, or null if there is too little to tell.
  function story(state, when, now) {
    var m = month(state, when);
    if (m.count < 3 || !m.out) return null;
    var d = new Date(when), first = state.tx.reduce(function (n, x) { return Math.min(n, x.t); }, Infinity);
    var days = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    var from = first > m.start ? new Date(first).getDate() : 1;
    var to = monthStart(now) === m.start ? new Date(now).getDate() : days;
    var r = { start: m.start, out: m.out, in: m.in, saved: m.in - m.out, quiet: 0, big: null, top: null, place: null, before: 0 };
    for (var i = from; i <= to; i++) {
      var spent = sum(m.days[i] || {});
      if (!spent) r.quiet++;
      if (!r.big || spent > r.big.a) r.big = { day: i, a: spent };
    }
    r.cats = Object.keys(m.cats).map(function (c) { return { c: c, a: m.cats[c], pc: Math.round(100 * m.cats[c] / m.out) }; })
      .sort(function (a, b) { return b.a - a.a; });
    r.top = r.cats[0];
    Object.keys(m.places).forEach(function (k) { var p = m.places[k]; if (p.n > 1 && (!r.place || p.n > r.place.n || (p.n === r.place.n && p.a > r.place.a))) r.place = p; });
    if (first < monthStart(when, -1) + 5 * 24 * 60 * MIN) r.before = month(state, monthStart(when, -1)).out;
    r.type = m.in && m.out <= m.in * 0.8 ? 'saver' : { food: 'foodie', travel: 'mover', family: 'heart', shop: 'style', school: 'scholar', health: 'carer' }[r.top.c] || 'keeper';
    return r;
  }

  // Positive: they owe me. Negative: I owe them.
  function people(state) {
    var by = {}, order = [];
    state.tx.forEach(function (x) {
      if (x.kind !== 'udhaar') return;
      var k = '$' + x.who.toLowerCase();
      if (!by[k]) { by[k] = { who: x.who, bal: 0, t: 0 }; order.push(by[k]); }
      by[k].bal += x.d === 'out' ? x.a : -x.a;
      by[k].t = Math.max(by[k].t, x.t);
    });
    return order.sort(function (a, b) { return (b.bal !== 0) - (a.bal !== 0) || b.t - a.t; });
  }

  // A damaged or foreign backup must never replace good data.
  function readBackup(text) {
    var s;
    try { s = JSON.parse(text); } catch (e) { return null; }
    if (!s || s.v !== 1 || !Array.isArray(s.tx)) return null;
    var kinds = { normal: 1, cash: 1, move: 1, udhaar: 1 };
    var ok = s.tx.every(function (x) {
      return x && typeof x.id === 'string' && typeof x.who === 'string' && typeof x.src === 'string' && isFinite(x.t) &&
        typeof x.a === 'number' && x.a > 0 && x.a % 1 === 0 && typeof x.f === 'number' && x.f >= 0 &&
        (x.d === 'in' || x.d === 'out') && kinds[x.kind] === 1;
    });
    if (!ok) return null;
    var n = newState();
    n.lang = s.lang === 'ur' ? 'ur' : 'en';
    n.smsAsked = !!s.smsAsked;
    n.plan = readPlan(s.plan);
    n.lastSms = s.lastSms > 0 ? s.lastSms : 0;
    n.learned = s.learned && typeof s.learned === 'object' ? s.learned : {};
    n.tx = s.tx;
    return n;
  }

  function format(paisa) {
    var neg = paisa < 0, v = Math.abs(paisa), r = Math.floor(v / 100), p = v % 100;
    return (neg ? '-' : '') + 'Rs ' + String(r).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (p ? '.' + ('0' + p).slice(-2) : '');
  }

  var api = { parse: parse, toPaisa: toPaisa, isPersonal: isPersonal, categorise: categorise, newState: newState, addMessages: addMessages,
    addByHand: addByHand, find: find, remove: remove, confirm: confirm, setCategory: setCategory, summary: summary,
    month: month, monthStart: monthStart, guess: guess, setPlan: setPlan, refreshPlan: refreshPlan, planView: planView, story: story, FIXED: FIXED, FLEX: FLEX, people: people,
    readBackup: readBackup, format: format, OUT_CATS: OUT_CATS, IN_CATS: IN_CATS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Engine = api;
})(this);
