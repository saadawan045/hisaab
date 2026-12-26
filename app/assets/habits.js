/* "Spend less" goals: which payments belong to a habit, which shop took the money, and how much of the limit is gone.
 * Like engine.js: no network, no Android code, old JavaScript, money in whole paisa. */
(function (root) {
  'use strict';
  var DAY = 86400000, MAX = 5;
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }

  // [shown name, how it appears in bank text, habit]. Names that people also have (Imtiaz, Naheed) need a second word.
  var BRANDS = [
    ['Foodpanda', /food ?panda/i, 'junk'], ['KFC', /\bkfc\b/i, 'junk'], ["McDonald's", /mc ?donald/i, 'junk'], ['Pizza Hut', /pizza ?hut/i, 'junk'],
    ["Domino's", /domino'?s/i, 'junk'], ['Subway', /\bsubway\b/i, 'junk'], ["Hardee's", /hardee/i, 'junk'], ['Burger King', /burger ?king/i, 'junk'], ['Burger Lab', /burger ?lab/i, 'junk'],
    ['OPTP', /\boptp\b/i, 'junk'], ['Cheezious', /cheezious/i, 'junk'], ['Savour Foods', /savou?r ?foods?/i, 'junk'], ['Howdy', /\bhowdy\b/i, 'junk'], ['Ranchers', /\branchers\b/i, 'junk'],
    ['Johnny & Jugnu', /johnny.{0,5}jugnu/i, 'junk'], ['Broadway Pizza', /broadway ?pizza/i, 'junk'], ['14th Street Pizza', /14th ?st/i, 'junk'], ['Kababjees', /kababjees/i, 'junk'],
    ['Hot N Spicy', /hot ?.?n.? ?spicy/i, 'junk'], ['Gloria Jeans', /gloria ?jean/i, 'junk'], ['Tim Hortons', /tim ?horton/i, 'junk'], ['Second Cup', /second ?cup/i, 'junk'], ['Chaaye Khana', /chaa?ye? ?khana/i, 'junk'],
    ['Careem', /\bcareem\b/i, 'ride'], ['Uber', /\buber\b/i, 'ride'], ['inDrive', /\bin ?driver?\b/i, 'ride'], ['Yango', /\byango\b/i, 'ride'], ['Bykea', /\bbykea\b/i, 'ride'],
    ['Daraz', /\bdaraz\b/i, 'shop'], ['Khaadi', /\bkhaadi\b/i, 'shop'], ['Outfitters', /\boutfitters\b/i, 'shop'], ['Gul Ahmed', /gul ?ahmed/i, 'shop'], ['Sapphire', /\bsapphire\b/i, 'shop'], ['Temu', /\btemu\b/i, 'shop'], ['AliExpress', /ali ?express/i, 'shop'],
    ['Netflix', /\bnetflix\b/i, 'subs'], ['Spotify', /\bspotify\b/i, 'subs'], ['YouTube', /\byoutube\b/i, 'subs'], ['Google Play', /google ?\*? ?play/i, 'subs'], ['PUBG', /\bpubg\b/i, 'subs'], ['Steam', /\bsteam ?(?:games|purchase|power)/i, 'subs'],
    ['Imtiaz', /\bimtiaz ?(?:super|mega|store|mart|market|express)/i, ''], ['Carrefour', /carrefour/i, ''], ['Al-Fatah', /\bal-? ?fatah\b/i, ''], ['Naheed', /\bnaheed ?(?:super|store|market)/i, ''], ['Chase Up', /\bchase ?up\b/i, ''], ['PSO', /\bpso\b/i, '']
  ];
  var WORDS = [
    ['junk', /pizza|burger|broast|shawarma|zinger|fried chicken|restaurant|\bcaf[eé]\b|fast ?food|ice ?cream|\bsweets\b|karahi|biryani|\bbbq\b|\bgrill\b|coffee|\bchai\b|\btikka\b/i],
    ['smoke', /tobacco|cigar|\bvapes?\b|\bpaan\b|\bpan ?shop\b|sheesha|naswar/i],
    ['ride', /\b(?:taxi|cab|rickshaw)\b/i],
    ['subs', /\bgam(?:es?|ing)\b|subscription|itunes|apple\.com/i]
  ];
  // Habits offered to the person. cat: every payment in this category also belongs.
  var HABITS = [{ k: 'junk', cat: 'food' }, { k: 'shop', cat: 'shop', all: 1 }, { k: 'ride', cat: 'travel' }, { k: 'smoke', cat: 'other' }, { k: 'subs', cat: 'other' }, { k: 'load', cat: 'load', all: 1 }];
  function habit(k) { return HABITS.filter(function (b) { return b.k === k; })[0]; }

  function brand(text) { for (var i = 0; i < BRANDS.length; i++) if (BRANDS[i][1].test(text)) return BRANDS[i]; return null; }
  function tag(text) {
    var b = brand(text);
    if (b) return b[2];
    for (var i = 0; i < WORDS.length; i++) if (WORDS[i][1].test(text)) return WORDS[i][0];
    return '';
  }

  // "POS 4411 KFC GULBERG LAHORE PK" and "Kfc Dha" are one shop to the person.
  function vendor(who) {
    who = String(who || '').trim();
    var b = brand(who);
    if (b) return b[0];
    var s = who.replace(/[*_#|]+/g, ' ').replace(/^(?:(?:pos|purchase|card|online|payment|paid|transaction|ecom(?:merce)?|at|to)\b[\s:.-]*)+/i, '').replace(/\b\d{3,}\b/g, ' ').replace(/\s+/g, ' ').trim(), cut;
    while ((cut = s.replace(/[\s,.-]+(?:karachi|lahore|islamabad|rawalpindi|faisalabad|multan|peshawar|quetta|hyderabad|sialkot|gujranwala|pk|pak|pakistan)\.?$/i, '')) !== s) s = cut;
    if (s.length < 2) s = who;
    return s.length > 4 && s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s&.-])([a-z])/g, function (m, a, c) { return a + c.toUpperCase(); }) : s;
  }
  function key(name) { return '$' + name.toLowerCase(); }

  function counts(x) { return x.kind === 'normal' && x.d === 'out' && !x.why; }
  function belongs(g, x) {
    if (!counts(x)) return false;
    if (x.habit === g.k) return true;
    var name = vendor(x.who), k = key(name);
    if (name && has(g.shops, k)) return !!g.shops[k];         // the person's own choice comes first
    if (g.k.indexOf('v:') === 0) return !!name && 'v:' + name.toLowerCase() === g.k;
    var b = habit(g.k);
    return !!b && ((!!b.all && x.cat === b.cat) || (!!name && tag(x.who) === g.k));
  }

  function start(now, shift) { var d = new Date(now); return new Date(d.getFullYear(), d.getMonth() + (shift || 0), 1).getTime(); }
  function inMonth(state, now, shift) { var a = start(now, shift), b = start(now, (shift || 0) + 1); return state.tx.filter(function (x) { return x.t >= a && x.t < b; }); }
  function total(list) { return list.reduce(function (n, x) { return n + x.a; }, 0); }

  // Average of up to three past months that Hisaab saw from the start.
  function usual(state, g, now) {
    var first = state.tx.reduce(function (m, x) { return Math.min(m, x.t); }, Infinity), sum = 0, n = 0;
    for (var i = 1; i <= 3; i++) if (first < start(now, -i) + 5 * DAY) { n++; sum += total(inMonth(state, now, -i).filter(function (x) { return belongs(g, x); })); }
    return n ? Math.round(sum / n) : 0;
  }

  function vendors(list) {
    var by = {}, out = [];
    list.forEach(function (x) {
      var name = vendor(x.who), k = key(name);
      if (!by[k]) out.push(by[k] = { name: name, a: 0, n: 0 });
      by[k].a += x.a; by[k].n++;
    });
    return out.sort(function (a, b) { return b.a - a.a; });
  }

  function view(state, g, now) {
    var list = inMonth(state, now).filter(function (x) { return belongs(g, x); }).sort(function (a, b) { return b.t - a.t; });
    var d = new Date(now), day = d.getDate(), days = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(), spent = total(list), r = spent / g.limit;
    var skips = g.skips.filter(function (s) { return s.t >= start(now); });
    var v = { spent: spent, n: list.length, limit: g.limit, left: g.limit - spent, ratio: r, level: r > 1 ? 'over' : r >= 0.7 ? 'near' : 'ok', last: list[0] || null, shops: vendors(list),
      day: day, days: days, daysLeft: days - day + 1, usual: usual(state, g, now), ends: 0, skipped: total(skips), skips: skips.length };
    v.perDay = Math.max(0, Math.floor(v.left / v.daysLeft / 100) * 100);
    // The day the limit runs out if spending goes on like this. Too early in the month it would only be a guess.
    if (day >= 5 && v.n > 1 && r < 1) { var end = Math.ceil(g.limit / (spent / day)); if (end <= days) v.ends = Math.max(end, day); }
    return v;
  }
  // How many days of the limit an amount uses up.
  function daysOf(g, a, now) { var d = new Date(now); return Math.round(a / (g.limit / new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); }

  function make(k, name, limit, now) { return { k: k, name: name || '', limit: limit, t: now, shops: {}, skips: [], seen: null }; }

  // What to offer: the usual habits, then shops the person keeps going back to; the most expensive first.
  function suggest(state, now) {
    var used = {};
    state.goals.forEach(function (g) { used[g.k] = 1; });
    function cost(g) { return usual(state, g, now) || total(inMonth(state, now).filter(function (x) { return belongs(g, x); })); }
    var list = HABITS.map(function (b) { return { k: b.k, name: '', a: cost(make(b.k, '', 1, now)) }; });
    var recent = state.tx.filter(function (x) { return counts(x) && x.t >= start(now, -2) && x.t <= now && (['food', 'shop', 'travel', 'load'].indexOf(x.cat) >= 0 || brand(x.who)); });
    vendors(recent).filter(function (v) { return v.name && v.n >= 3; }).slice(0, 4).forEach(function (v) { var k = 'v:' + v.name.toLowerCase(); list.push({ k: k, name: v.name, a: cost(make(k, v.name, 1, now)) }); });
    return list.filter(function (o) { return !used[o.k]; }).map(function (o, i) { o.i = i; return o; }).sort(function (a, b) { return b.a - a.a || a.i - b.i; });
  }
  // Easier limits than the usual, in whole Rs 50.
  function limits(a) {
    var seen = {};
    return [0.9, 0.75, 0.5].map(function (p) { return { p: Math.round(100 - p * 100), a: Math.round(a * p / 5000) * 5000 }; }).filter(function (o) { var ok = o.a > 0 && !seen[o.a]; seen[o.a] = 1; return ok; });
  }

  // Shops the person can add to or take out of a goal.
  function choices(state, g, now) {
    return vendors(state.tx.filter(function (x) { return counts(x) && x.t >= start(now, -2) && x.who; })).slice(0, 40).map(function (v) {
      v.on = belongs(g, { kind: 'normal', d: 'out', who: v.name, cat: '' }) || state.tx.some(function (x) { return x.t >= start(now, -2) && key(vendor(x.who)) === key(v.name) && belongs(g, x); });
      return v;
    });
  }
  function choose(g, name, on) { g.shops[key(name)] = on ? 1 : 0; }

  // How much was already shown for this month, so only new spending is animated.
  function seen(g, now) { return g.seen && g.seen.m === start(now) ? g.seen.a : 0; }
  function see(g, a, now) { if (g.seen && g.seen.m === start(now) && g.seen.a === a) return false; g.seen = { m: start(now), a: a }; return true; }

  // From a saved file: keep only goals that make sense.
  function read(list) {
    if (!Array.isArray(list)) return [];
    function whole(v) { return typeof v === 'number' && isFinite(v) && v >= 0 && v % 1 === 0; }
    return list.filter(function (g) { return g && typeof g.k === 'string' && (habit(g.k) || /^(?:v|own):/.test(g.k)) && whole(g.limit) && g.limit > 0; }).slice(0, MAX).map(function (g) {
      var n = make(g.k, typeof g.name === 'string' ? g.name.slice(0, 40) : '', g.limit, whole(g.t) ? g.t : 0);
      Object.keys(g.shops || {}).forEach(function (k) { if (k.charAt(0) === '$') n.shops[k] = g.shops[k] ? 1 : 0; });
      if (Array.isArray(g.skips)) n.skips = g.skips.filter(function (s) { return s && whole(s.t) && whole(s.a); }).slice(-200);
      if (g.seen && whole(g.seen.m) && whole(g.seen.a)) n.seen = { m: g.seen.m, a: g.seen.a };
      return n;
    });
  }

  var api = { MAX: MAX, HABITS: HABITS, habit: habit, brand: brand, tag: tag, vendor: vendor, belongs: belongs, view: view, usual: usual, daysOf: daysOf, make: make, suggest: suggest, limits: limits, choices: choices, choose: choose, seen: seen, see: see, read: read };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Habits = api;
})(this);
