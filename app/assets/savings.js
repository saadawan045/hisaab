/* Savings goals: a trip, college fees, Hajj. Money is only set aside, never moved: Hisaab remembers how much of each bank account, wallet
 * or cash belongs to which goal. Like engine.js: no network, no Android code, old JavaScript, money in whole paisa. */
(function (root) {
  'use strict';
  var node = typeof module !== 'undefined' && module.exports;
  var E = node ? require('./engine.js') : root.Engine, D = node ? require('./dues.js') : root.Dues;
  var DAY = 86400000, MAX = 12, KINDS = ['trip', 'study', 'hajj', 'wedding', 'house', 'ride', 'safety', 'other'];
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function whole(v) { return typeof v === 'number' && isFinite(v) && v >= 0 && v % 1 === 0; }

  // {id, kind, name, target, by: date or 0, t, done: date or 0, log: [{t, k: account, a: plus or minus, o: 1 when saved before the goal}], all: {account: {t, a: balance then}}}
  // all: everything in that account is for this goal, so it follows the balance by itself.
  function add(state, o, now) {
    var id = now;
    while (state.aims.some(function (g) { return g.id === id; })) id++;
    var g = { id: id, kind: o.kind, name: String(o.name).trim().slice(0, 40), target: o.target, by: o.by || 0, t: now, done: 0, log: [], all: {} };
    state.aims.push(g);
    return g;
  }
  function put(g, k, a, now, before) { if (a) { var x = { t: now, k: k, a: a }; if (before) x.o = 1; g.log.push(x); } }
  function logged(g, k) { return g.log.reduce(function (n, x) { return n + (x.k === k ? x.a : 0); }, 0); }

  function balances(state, now) { var r = {}; E.wallets(state, now).forEach(function (w) { r['$' + w.k] = w; }); return r; }

  // How much of this goal is in each account, largest first.
  function held(state, g, now, bal) {
    var by = {}, w = bal || balances(state, now);
    g.log.forEach(function (x) { if (!has(g.all, x.k)) by['$' + x.k] = (by['$' + x.k] || 0) + x.a; });
    Object.keys(g.all).forEach(function (k) { by['$' + k] = w['$' + k] && w['$' + k].bal !== null ? Math.max(0, w['$' + k].bal) : 0; });
    return Object.keys(by).filter(function (k) { return by[k] > 0 || has(g.all, k.slice(1)); }).map(function (k) { return { k: k.slice(1), a: by[k], all: has(g.all, k.slice(1)) }; }).sort(function (a, b) { return b.a - a.a; });
  }

  // One account: what each goal holds in it, and what is left over. free is null while the balance is not known.
  function inAccount(state, k, now, bal) {
    var w = (bal || balances(state, now))['$' + k], r = { k: k, bal: w ? w.bal : null, goals: [], set: 0, free: null, short: 0, owner: null };
    state.aims.forEach(function (g) {
      if (g.done) return;
      if (has(g.all, k)) r.owner = g;
      var h = held(state, g, now, bal).filter(function (x) { return x.k === k; })[0];
      if (h && h.a) { r.goals.push({ g: g, a: h.a }); r.set += h.a; }
    });
    if (r.bal !== null) { r.free = Math.max(0, r.bal - r.set); r.short = Math.max(0, r.set - Math.max(0, r.bal)); }
    return r;
  }

  // Ties a whole account to a goal. Returns the goal that already uses the account, if any.
  function takeAll(state, g, k, now) {
    var a = inAccount(state, k, now), other = a.goals.filter(function (o) { return o.g !== g; })[0];
    if (a.owner && a.owner !== g) return a.owner;
    if (other) return other.g;
    if (a.bal === null) return null;
    g.all[k] = { t: now, a: Math.max(0, a.bal) };
    return null;
  }
  // Loosens it again: the amount there today stays set aside.
  function letGo(state, g, k, now) {
    if (!has(g.all, k)) return;
    var h = held(state, g, now).filter(function (x) { return x.k === k; })[0], was = logged(g, k), link = g.all[k];
    delete g.all[k];
    if (!h) return;
    // Split into what was there at the start and what came later, so the monthly figures stay right.
    put(g, k, link.a - was, link.t, true);
    put(g, k, h.a - link.a, now);
  }

  function view(state, g, now, bal) {
    var w = bal || balances(state, now), list = held(state, g, now, w), saved = list.reduce(function (n, x) { return n + x.a; }, 0);
    var start = E.monthStart(now), before = 0, open = 0;       // saved when this month began; saved before the goal was made
    g.log.forEach(function (x) { if (has(g.all, x.k)) return; if (x.o || x.t < start) before += x.a; if (x.o) open += x.a; });
    Object.keys(g.all).forEach(function (k) {
      var one = w['$' + k], link = g.all[k], b = one && one.bal !== null ? Math.max(0, one.bal) : 0;
      before += link.t >= start ? link.a : Math.max(0, b - (one ? one.in - one.out : 0));
      open += link.a;
    });
    var v = { g: g, list: list, saved: saved, left: Math.max(0, g.target - saved), pc: Math.min(100, Math.floor(100 * saved / g.target)), full: saved >= g.target, month: saved - before,
      need: 0, more: 0, late: false, months: 0, ready: 0, short: [] };
    if (g.by && !v.full) {
      v.late = D.daysTo(g.by, now) < 0;
      v.months = Math.max(1, D.monthNo(g.by) - D.monthNo(now));
      // Fixed at the start of the month, so saving some of it does not change this month's figure. Up to the next Rs 10.
      v.need = Math.min(Math.ceil(Math.max(0, g.target - before) / v.months / 1000) * 1000, Math.max(0, g.target - before));
      v.more = Math.min(v.left, Math.max(0, v.need - v.month));
    }
    // Without a date: when it will be reached at the speed so far.
    var days = (now - g.t) / DAY, speed = (saved - open) / Math.max(days, 1);
    if (!v.full && days >= 14 && speed > 0) { var end = now + v.left / speed * DAY; if (end < now + 3650 * DAY) v.ready = end; }
    list.forEach(function (x) { var a = inAccount(state, x.k, now, w); if (a.short) v.short.push({ k: x.k, a: a.short }); });
    return v;
  }
  function views(state, now) {
    var w = balances(state, now);
    return state.aims.filter(function (g) { return !g.done; }).map(function (g) { return view(state, g, now, w); })
      .sort(function (a, b) { return a.full - b.full || (a.g.by || Infinity) - (b.g.by || Infinity) || a.g.t - b.g.t; });
  }
  // What all goals with a date need this month, and how much of it is still to be set aside.
  function month(state, now) { return views(state, now).reduce(function (r, v) { r.need += v.need; r.more += v.more; return r; }, { need: 0, more: 0 }); }

  // The best moment to save is when the salary comes. One offer a month, for the goal that is due first.
  function nudge(state, now) {
    var start = E.monthStart(now), pay = null;
    if (state.aimAsk >= start) return null;
    state.tx.forEach(function (x) { if (!x.why && x.kind === 'normal' && x.d === 'in' && x.cat === 'salary' && x.t >= start && x.t <= now && (!pay || x.t > pay.t)) pay = x; });
    if (!pay) return null;
    var v = views(state, now).filter(function (o) { return o.more > 0; })[0];
    return v ? { v: v, k: E.account(state, pay).k } : null;
  }

  // The person told us which bank an SMS number belongs to: money set aside there moves with it.
  function rename(state, from, to) {
    state.aims.forEach(function (g) {
      g.log.forEach(function (x) { if (x.k === from) x.k = to; });
      if (has(g.all, from)) { if (!has(g.all, to)) g.all[to] = g.all[from]; delete g.all[from]; }
    });
  }

  function read(list) {
    if (!Array.isArray(list)) return [];
    function key(k) { return typeof k === 'string' && k && k.length < 80; }
    return list.filter(function (g) { return g && whole(g.id) && typeof g.name === 'string' && g.name && whole(g.target) && g.target > 0 && whole(g.by) && whole(g.t); }).slice(0, 60).map(function (g) {
      var n = { id: g.id, kind: KINDS.indexOf(g.kind) >= 0 ? g.kind : 'other', name: g.name.slice(0, 40), target: g.target, by: g.by, t: g.t, done: whole(g.done) ? g.done : 0, log: [], all: {} };
      (Array.isArray(g.log) ? g.log : []).forEach(function (x) { if (x && whole(x.t) && key(x.k) && typeof x.a === 'number' && isFinite(x.a) && x.a % 1 === 0 && x.a) put(n, x.k, x.a, x.t, x.o); });
      Object.keys(g.all && typeof g.all === 'object' ? g.all : {}).forEach(function (k) { var l = g.all[k]; if (key(k) && k !== '__proto__' && l && whole(l.t) && whole(l.a)) n.all[k] = { t: l.t, a: l.a }; });
      return n;
    });
  }

  var api = { MAX: MAX, KINDS: KINDS, add: add, put: put, logged: logged, held: held, inAccount: inAccount, takeAll: takeAll, letGo: letGo, view: view, views: views, month: month, nudge: nudge, rename: rename, read: read };
  E.useSavings(api);
  if (node) module.exports = api; else root.Savings = api;
})(this);
