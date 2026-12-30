/* Ledger rules. No network, no AI, no Android code: runs the same in Node, a browser and the app.
 * All money is whole paisa, so sums never drift.
 * Kept to old JavaScript on purpose: cheap phones can have a WebView from 2016. */
(function (root) {
  'use strict';

  var MIN = 60000, DAY = 24 * 60 * MIN;
  var Banks = typeof module !== 'undefined' && module.exports ? require('./banks.js') : root.Banks;
  var Habits = typeof module !== 'undefined' && module.exports ? require('./habits.js') : root.Habits;
  var Vendors = typeof module !== 'undefined' && module.exports ? require('./vendors.js') : root.Vendors;
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }

  // ---------- reading one message ----------

  var NUM = '(\\d[\\d,]*(?:\\.\\d{1,2})?)';
  var MONEY = new RegExp('(?:\\b(?:rs|pkr|rupees)(?![a-z])\\.?|₨|روپے|روپیہ)\\s*[:.]?\\s*' + NUM + '|' + NUM + '\\s*(?:pkr\\b|rs\\b|rupees\\b|/-|روپے|روپیہ)', 'gi');

  // Words that say a payment really happened.
  var IN_STRONG = /\b(you(?: have|'ve)? (?:successfully )?received|received (?:rs|pkr|from|in your)|sent you|credited|(?:transferred|deposited|added|loaded) (?:to|in|into) your|refunded|reversed)\b/i;
  var OUT_STRONG = /\b(debited|deducted|withdrawn|you(?: have|'ve)? (?:successfully )?(?:sent|paid|transferred|purchased|spent)|(?:sent|paid|transferred) to (?!you))\b/i;
  var IN_WEAK = /\b(received|deposit(?:ed)?|salary|refund|cash ?in|incoming|topped up)\b/i;
  var OUT_WEAK = /\b(sent|paid|payment|purchased?|spent|charged|withdrawal|transferred|transfer (?:of|to)|cash ?out|outgoing|top-?up|recharge)\b/i;
  var FROM_SOMEONE = /\breceived\b.*\bfrom (?!your?\b)/i;
  // Urdu alerts. \b does not work on Urdu letters, so words are matched directly.
  var IN_URDU = /موصول|وصول|جمع (?:ہو|کر)|نے آپ کو/;
  var OUT_URDU = /بھیج|ادائیگی|(?:^|\s)ادا (?:کی|کر|ہو)|خرچ|نکال|نکلوا|کٹوتی|خریداری/;

  var CODE = /\b(?:otp|code|pin|password)\b[^.\d]{0,30}\d{4,8}\b|\b\d{4,8}\b is (?:your|the)\b/i;
  var FAILED = /\b(failed|declined|unsuccessful|rejected|insufficient|could ?n[o']t|cannot|not (?:been )?(?:processed|completed|successful))\b|ناکام/i;
  var PROMO = /\b(win|offer|discount|up ?to|apply|loan|subscribe|click|hurry|avail|lucky|prize|save|earn|off|free|enjoy|deals?|sale|rewards?|refer|invite|cashback|get (?:rs|pkr|free))\b|جیت|آفر|پائیں|حاصل کریں/i;
  var NOT_MONEY = /\b(vouchers?|coupons?|reward points)\b/i;
  var NOT_YET = /\b(due|payable|last date|pay (?:by|before|now)|will be|requested|requests?|pending|scheduled|in progress|being processed)\b|واجب الادا|درخواست/i;
  var ASKING = /\b(?:sent you|received) (?:a |an )?(?:new )?(?:money |payment |fund )?request|\brequest(?:ed|s|ing)? (?:rs|pkr|money)|\b(?:money|payment) request\b/i;
  var BILLER_THANKS = /\byour payment\b.*\breceived\b|\bpayment\b.*\breceived\b.*\bthank/i;
  var ATM = /\b(atm|cash ?withdraw(?:al|n)?|cash ?out)\b/i;

  // Urdu and Arabic keyboards type their own digits.
  function latin(s) { return String(s).replace(/[\u06f0-\u06f9]/g, function (c) { return c.charCodeAt(0) - 0x6f0; }).replace(/[\u0660-\u0669]/g, function (c) { return c.charCodeAt(0) - 0x660; }); }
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
    var giver = dir === 'in' && /(?:^|[.:!]\s*)([A-Za-z][A-Za-z .'-]{1,38}?) (?:has )?sent you\b/i.exec(body);
    if (giver) return giver[1].replace(/\s+/g, ' ').trim();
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

  // Some apps write "You received 500 from Ali" with no "Rs". Only trusted for apps known to be banks, and always asked about.
  var BARE = /\b(?:received|sent|paid|spent|debited|credited|transferred|withdrawn|amount|payment of|transfer of)\b[^\d%*]{0,20}(\d[\d,]*(?:\.\d{1,2})?)(?![\d%*xX-]|\s*(?:usd|eur|gbp|aed|%))/i;

  // bank: true when this is an app the person or our list says is a bank. Then a doubtful alert is asked about, not dropped.
  // fromApp: the text came from a banking app's notification, so there is no sender number to distrust.
  function parse(sender, body, fromApp, bank) {
    body = String(body || '').replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\u2019/g, "'").replace(/\u00a0/g, ' ')
      .replace(/[۰-۹]/g, function (c) { return c.charCodeAt(0) - 0x6f0; }).replace(/[٠-٩]/g, function (c) { return c.charCodeAt(0) - 0x660; });
    var m, main = 0, fee = 0, bal = null, bare = false;
    MONEY.lastIndex = 0;
    while ((m = MONEY.exec(body))) {
      var value = toPaisa(m[1] || m[2]);
      var before = body.slice(Math.max(0, m.index - 28), m.index);
      if (/(?:bal(?:ance)?|avl|available|limit)\b[^\d]{0,20}$/i.test(before)) { if (!/limit\b[^\d]{0,20}$/i.test(before)) bal = value; continue; }
      if (/(?:fees?|charges?|tax|fed|wht|commission)\b[^\d]{0,14}$/i.test(before)) { fee += value; continue; }
      if (!main) main = value;
    }
    if (!main && bank && (m = BARE.exec(body))) { main = toPaisa(m[1]); bare = true; }
    if (!main) return null;

    var inS = IN_STRONG.test(body), outS = OUT_STRONG.test(body);
    var inW = inS || IN_WEAK.test(body) || IN_URDU.test(body), outW = outS || OUT_WEAK.test(body) || OUT_URDU.test(body);
    var happened = inS || outS;

    if (ASKING.test(body)) return null;
    if (CODE.test(body) && !happened) return null;
    if (FAILED.test(body) && !happened) return null;
    if ((PROMO.test(body) || NOT_YET.test(body)) && !happened) return null;
    if (!inW && !outW && !bank) return null;

    var dir, sure = true;
    if (inS !== outS) dir = inS ? 'in' : 'out';
    else if (!inS && FROM_SOMEONE.test(body) && !BILLER_THANKS.test(body)) dir = 'in';
    else if (inW !== outW) dir = inW ? 'in' : 'out';
    else { dir = 'out'; sure = false; }
    if (!inS && !outS && BILLER_THANKS.test(body)) { dir = 'out'; sure = false; }
    if (NOT_MONEY.test(body)) sure = false;
    if (happened && PROMO.test(body) && /https?:|www\./i.test(body)) sure = false;

    if (FAILED.test(body) && !/cannot recogni[sz]e/i.test(body)) sure = false;

    if (bare) sure = false;
    var why = sure ? '' : 'unsure';
    if (!fromApp && isPersonal(sender)) why = 'fake';

    var ref = /\b(?:trx|txn|tid|trans(?:action)?|ref(?:erence)?|stan)\b\.?\s*(?:id|no|number)?\.?\s*[:#]?\s*([A-Z0-9]*\d[A-Z0-9]{4,})/i.exec(body);
    return {
      a: main, f: fee, d: dir,
      kind: dir === 'out' && ATM.test(body) ? 'cash' : 'normal',
      who: findParty(body, dir), ref: ref ? ref[1].toUpperCase() : '', why: why, bal: bal
    };
  }

  // ---------- categories ----------

  var OUT_CATS = ['food', 'bills', 'load', 'travel', 'shop', 'health', 'school', 'home', 'committee', 'family', 'fun', 'smoke', 'sadaqah', 'zakat', 'other'];
  var ZAKAT = /\bzak[ai]a?[th]\b|زکو|زکات/i;
  var IN_CATS = ['salary', 'sales', 'family', 'committee', 'other'];
  // Words for shops that are not in vendors.js. No shop names here: "uber" is also inside "Zuberi".
  var RULES = [
    ['smoke', Habits.SMOKE],
    ['bills', /\bkel\b|\belectric(?:ity)?\b|\bsui gas|\bgas bill|\bbill\b|internet(?! ?bank)|broadband|\bfiber\b|\bcable ?(?:net|tv|network)|water board|sewerage/i],
    ['load', /\b(?:load|top-?up|recharge|bundle)\b/i],
    ['food', /restaurant|\bcaf[eé]\b|bakery|bakers|\bsweets\b|kiryana|karyana|grocer|\bmart\b|\bfoods?\b|\bhotel\b|(?:general|super) ?stores?\b|super ?market|cash ?(?:and|&|n)? ?carry|\b(?:dairy|milk|chicken|meat|beef|mutton|butcher|fruits?|sabzi|vegetables?|tandoor|naan|nihari|biryani|karahi|kabab|pizza|burger|broast|shawarma|juice|dhaba|departmental)\b/i],
    ['travel', /railway|petrol|\bfuel|\btoll\b|m-?tag|\bcng\b|filling station|service station|\btyres?\b|\bautos?\b|parking|airlines?\b|\btravels?\b|\bmotors\b/i],
    ['health', /hospital|clinic|pharmacy|medical|chemist|medico|laborator|\blabs?\b|doctor|\bpharma\b|medicos|dental|dentist|optic(?:al|s)|diagnostic|homeo/i],
    ['school', /school|college|university|academy|tuition|books|montessori|stationer|grammar|kindergarten|madr[ae]ss?ah?/i],
    ['shop', /\bstores?\b|traders|garments|\bmall\b|boutique|fabrics?|\bcloth|shoes|footwear|jewell?er|electronics|cosmetics|tailor|collection|fashion|\bmobiles?\b(?! (?:app|bank|account|number|no\b|load|top))/i],
    ['sadaqah', /\bsada?qa|donation|\bcharity\b|khairat|fitrana|\bfitra\b|\bwelfare\b|yateem|orphan|صدق|خیرات|فطرانہ/i],
    ['fun', /cinema|cineplex|multiplex|\bgym\b|fitness|snooker|bowling|swimming|museum|\bzoo\b|aquarium|amusement|play ?land|play ?area|\bgaming\b|arcade|water ?park|\bresort\b|art gallery|picnic|safari/i],
    ['committee', /\b(?:committee|kameti|instal?lments?|loan)\b/i],
    ['home', /\brent\b|landlord|hardware|furniture|sanitary|\bpaints?\b|plumber|electrician/i]
  ];

  function learnKey(d, who) { return d + ':' + String(who || '').toLowerCase().replace(/[^a-z\u0600-\u06ff]+/g, ' ').trim(); }

  // Every branch of a known shop is remembered as that one shop.
  function brandKey(d, who) { var v = Habits.shop(who); return v ? d + ':#' + v.name : ''; }
  function learnt(state, d, who) {
    var key = learnKey(d, who), shop = brandKey(d, who);
    return !who ? '' : has(state.learned, key) ? state.learned[key] : shop && has(state.learned, shop) ? state.learned[shop] : '';
  }

  // First what the person taught us, then the list of shops, then words in the name, and only then the rest of the message.
  function categorise(state, d, who, body) {
    var mine = learnt(state, d, who);
    if (mine) return mine;
    if (d === 'in') return /\bsalary\b|payroll/i.test(body || '') ? 'salary' : 'other';
    if (ZAKAT.test((who || '') + ' ' + (body || ''))) return 'zakat';
    var v = who ? Habits.shop(who) : Habits.brand(body || '');
    if (v) return v.cat;
    return byWords(who) || byWords(body) || 'other';
  }
  function byWords(text) {
    if (!text) return '';
    for (var i = 0; i < RULES.length; i++) if (RULES[i][1].test(text)) return RULES[i][0];
    return { junk: 'food', ride: 'travel', shop: 'shop' }[Habits.tag(text)] || '';
  }

  // After an update brings more shops, payments already written down are sorted again. The person's own choices stay.
  function resort(state) {
    if (state.sorted === Vendors.VERSION) return 0;
    var n = 0;
    state.tx.forEach(function (x) {
      if (x.habit === 'smoke' && x.cat === 'other') { x.cat = 'smoke'; n++; }       // written down before version 14
      if (x.one || giving(x.cat)) return;
      if (x.kind !== 'normal' || x.d !== 'out' || x.src === 'hand' || !x.who || learnt(state, x.d, x.who)) return;
      var v = Habits.shop(x.who);
      if (v ? v.cat !== x.cat : x.cat === 'other' && byWords(x.who)) { x.cat = v ? v.cat : byWords(x.who); n++; }
    });
    state.sorted = Vendors.VERSION;
    return n;
  }

  // ---------- ledger ----------

  function newState() {
    return { v: 1, lang: '', smsAsked: false, noteAsked: false, apps: {}, links: {}, bal: {}, skipped: [], heard: {}, plan: null, goals: [], goalNo: false, warn: 0, zakat: null, give: 0, aims: [], aimAsk: 0, bills: [], coms: [], noBill: {}, remind: 0, saved: 0, saveAsk: 0, simple: 0, lastSms: 0, sorted: Vendors.VERSION, learned: {}, tx: [] };
  }

  // Which bank a message is about, whether it came by SMS or from the bank's app.
  function bankOf(state, src, app) {
    if (app) return has(Banks.APPS, app) ? Banks.APPS[app] : app;
    if (has(state.links, src)) return state.links[src];
    for (var i = 0; i < Banks.SENDERS.length; i++) if (Banks.SENDERS[i][1].test(src)) return Banks.SENDERS[i][0];
    return '';
  }

  // The bank, wallet or cash an entry belongs to: {k: key, name: shown name}. An empty name means cash.
  function account(state, x) {
    if (x.src === 'hand' || x.src === 'file') return x.from ? { k: x.from, name: nameOf(state, x.from) } : { k: 'cash', name: '' };
    var k = bankOf(state, x.src, x.app);
    if (k && has(Banks.NAMES, k)) return { k: k, name: Banks.NAMES[k] };
    return { k: k || 'sms:' + x.src, name: x.src };
  }
  function nameOf(state, k) {
    if (has(Banks.NAMES, k)) return Banks.NAMES[k];
    for (var i = state.tx.length - 1; i >= 0; i--) if (state.tx[i].src !== 'hand' && account(state, state.tx[i]).k === k) return state.tx[i].src;
    return k.replace(/^sms:/, '');
  }

  // Every account with this month's flows and, where a starting point is known, its balance now.
  // The starting point is the newest of: a balance written in an alert, or one the person typed.
  function wallets(state, now) {
    var by = {}, start = monthStart(now);
    function get(k, name) { return by['$' + k] || (by['$' + k] = { k: k, name: name, in: 0, out: 0, n: 0, last: 0, bal: null, base: null, sms: '' }); }
    get('cash', '');
    Object.keys(state.bal).forEach(function (k) { get(k, k === 'cash' ? '' : nameOf(state, k)).base = { a: state.bal[k].a, t: state.bal[k].t }; });
    var list = state.tx.filter(function (x) { return !x.why; }), moves = [];
    list.forEach(function (x) {
      var acc = account(state, x), w = get(acc.k, acc.name), amount = (x.d === 'in' ? x.a : -x.a) - (x.f || 0);
      w.n++; w.last = Math.max(w.last, x.t);
      if (acc.k.indexOf('sms:') === 0) w.sms = x.src;
      if (typeof x.bal === 'number' && (!w.base || x.t >= w.base.t)) w.base = { a: x.bal, t: x.t };
      moves.push([w, amount, x.t]);
      if (x.kind === 'cash') moves.push([get('cash', ''), x.a, x.t]);
    });
    moves.forEach(function (m) {
      if (m[2] >= start && m[2] <= now) { if (m[1] > 0) m[0].in += m[1]; else m[0].out -= m[1]; }
      if (m[0].base && m[2] > m[0].base.t) m[0].base.more = (m[0].base.more || 0) + m[1];
    });
    return Object.keys(by).map(function (k) { return by[k]; }).filter(function (w) { return w.n || w.in || w.base; }).map(function (w) {
      if (w.base) w.bal = w.base.a + (w.base.more || 0);
      return w;
    }).sort(function (a, b) { return b.last - a.last; });
  }

  // Adds messages and returns how many entries were made.
  // SMS: {s: sender, b: body, t: time}. App notification: the same plus p: the app's package ID, with s its name.
  function addMessages(state, list) {
    var added = 0, seen = {};
    state.tx.forEach(function (x) { seen[x.id] = 1; });
    list.slice().sort(function (a, b) { return a.t - b.t; }).forEach(function (msg) {
      var app = msg.p || '', h = hash(msg.b);
      if (!app && msg.t > state.lastSms) state.lastSms = msg.t;
      var id = app ? 'app:' + msg.t + ':' + app + ':' + h : 'sms:' + msg.t + ':' + msg.s;
      if (seen[id]) return;
      var known = !app || (has(state.apps, app) ? state.apps[app] : has(Banks.APPS, app) ? 1 : -1);
      if (!known) return;                                   // the person said this is not a bank
      var p = parse(msg.s, msg.b, !!app, app && known === 1);
      if (app && known === 1) {
        state.heard[app] = { s: msg.s, t: Math.max(msg.t, has(state.heard, app) ? state.heard[app].t : 0) };
        if (!p) skip(state, msg);
      }
      if (!p) return;
      if (!p.who && p.d === 'out') { var shop = Habits.brand(msg.b); if (shop) p.who = shop.name; }
      var x = { id: id, t: msg.t, a: p.a, f: p.f, d: p.d, kind: p.kind, who: p.who, src: msg.s, ref: p.ref,
        cat: categorise(state, p.d, p.who, msg.b), why: known === -1 ? 'app' : p.why, h: h };
      if (app) x.app = app;
      if (p.bal !== null) x.bal = p.bal;
      if (known !== -1 && merge(state, x)) return;
      if (!x.why || x.why === 'unsure') compare(state, x);
      if (x.why) x.body = msg.b;                            // only kept until the person answers
      seen[id] = 1;
      state.tx.push(x);
      added++;
    });
    return added;
  }

  // Bank alerts we did not count, newest first, so a missed payment can be seen and added. One-time codes are never kept.
  function skip(state, msg) {
    if (/\b(otp|code|pin|password|passcode)\b|کوڈ/i.test(msg.b)) return;
    if (state.skipped.some(function (x) { return x.p === msg.p && x.t === msg.t && x.b === msg.b; })) return;
    state.skipped.unshift({ s: msg.s, p: msg.p, b: msg.b.slice(0, 300), t: msg.t });
    state.skipped.length = Math.min(state.skipped.length, 20);
  }
  function countSkipped(state, i, d, amount) {
    var m = state.skipped[i], body = m.b, x = { id: 'app:' + m.t + ':' + m.p + ':' + hash(body), t: m.t, a: amount, f: 0, d: d, kind: 'normal', who: findParty(body, d), src: m.s, app: m.p, ref: '', why: '', h: hash(body) };
    x.cat = categorise(state, d, x.who, body);
    state.skipped.splice(i, 1);
    state.tx.push(x);
    return x;
  }
  function guessAmount(body) { MONEY.lastIndex = 0; var m = MONEY.exec(body) || BARE.exec(body); return m ? toPaisa(m[1] || m[2]) : 0; }

  // True if x is another copy of a payment already in the ledger.
  function merge(state, x) {
    var bank = bankOf(state, x.src, x.app);
    for (var i = state.tx.length - 1; i >= 0; i--) {
      var o = state.tx[i], gap = Math.abs(x.t - o.t);
      if (o.src === 'hand' || o.a !== x.a || o.d !== x.d || o.why === 'app') continue;
      // Already in from that bank's statement.
      if (o.src === 'file' && !o.both && bank && o.from === bank && x.why !== 'fake' && near(o, x.t)) { o.both = 1; return true; }
      var same = o.src === x.src && (o.app || '') === (x.app || '');
      if (same && x.ref && o.ref === x.ref) return true;    // the same alert again
      if (same && o.h === x.h && gap < 2 * MIN) return true;
      // One bank telling us twice: once by SMS, once in its app. Each entry can absorb only one such copy,
      // so two real payments of the same size still count as two.
      if (!!o.app !== !!x.app && !o.both && !o.why && x.why !== 'fake' && bank && bank === bankOf(state, o.src, o.app) && gap <= 15 * MIN) {
        o.both = 1;
        if (!o.who && x.who) { o.who = x.who; if (o.cat === 'other') o.cat = x.cat; }
        if (!o.f && x.f) o.f = x.f;
        if (typeof x.bal === 'number') o.bal = x.bal;
        if (o.kind === 'normal' && x.kind === 'cash') o.kind = 'cash';
        return true;
      }
    }
    return false;
  }

  function compare(state, x) {
    for (var i = state.tx.length - 1; i >= 0; i--) {
      var o = state.tx[i], gap = Math.abs(x.t - o.t);
      if (o.src === 'hand' || o.a !== x.a || o.why) continue;
      var same = o.src === x.src && (o.app || '') === (x.app || '');
      if (same && o.d === x.d && o.h === x.h && gap < 10 * MIN) { x.why = 'twice'; return; }
      // A vague message matching a recent entry is probably about that same payment.
      if (x.why === 'unsure' && o.d === x.d && gap < 3 * 24 * 60 * MIN) { x.why = 'twice'; return; }
      if (same || x.why) continue;
      // Out of one account and into another: own money moving. Totals net to zero either way.
      if (o.d !== x.d && gap <= 10 * MIN && o.kind === 'normal' && x.kind === 'normal') { o.kind = x.kind = 'move'; o.mate = x.id; x.mate = o.id; return; }
      // Two sources reporting what may be one payment: ask rather than count twice.
      var cross = !!o.app !== !!x.app;
      if (o.src !== 'file' && o.d === x.d && !(cross && o.both) && gap <= (cross ? 15 : 3) * MIN) {
        x.why = 'twice';
        var sms = x.app ? o : x, app = x.app ? x : o;
        if (cross && !bankOf(state, sms.src)) x.pair = { s: sms.src, b: bankOf(state, app.src, app.app) };
        return;
      }
    }
  }

  // ---------- bank statements ----------
  function sameDay(a, b) { var p = new Date(a), q = new Date(b); return p.getDate() === q.getDate() && p.getMonth() === q.getMonth() && p.getFullYear() === q.getFullYear(); }
  // Is time t close enough to be the payment in o? Some statements give only the day.
  function near(o, t) { return o.day ? sameDay(o.t, t) : Math.abs(o.t - t) <= 30 * MIN; }

  // Works out what a statement would change, without changing anything.
  // rows come from Statement.read; bank is the account they belong to.
  function planImport(state, rows, bank) {
    var have = {}, stated = {}, byAmount = {}, taken = {}, r = { add: [], match: [], fix: [], already: 0, ask: 0, in: 0, out: 0, from: 0, to: 0, bank: bank };
    state.tx.forEach(function (x) {
      have[x.id] = 1;
      if (x.file) have[x.file] = 1;
      var fid = x.file || (x.src === 'file' ? x.id : '');
      if (fid.indexOf('file:' + bank + ':') === 0) (stated[x.a] = stated[x.a] || []).push({ x: x, id: fid, pdf: fid.indexOf(':pdf') > 0 });
      if (x.file || x.src === 'file' || account(state, x).k !== bank) return;
      [x.a, x.a + (x.f || 0)].forEach(function (a, i) { if (!i || x.f) (byAmount[a] = byAmount[a] || []).push(x); });
    });
    var late = [], ids = {};
    function idOf(row) { return 'file:' + bank + ':' + (row.pdf ? 'pdf' : '') + hash(row.key) + ':' + row.a; }
    rows.forEach(function (row) { ids[idOf(row)] = 1; });
    // Already in, but an older version of Hisaab may have read its direction or fee wrongly. The person's own correction is kept.
    function known(x, row) {
      r.already++;
      if (x && x.src === 'file' && !x.why && !x.set && !x.mate && ((row.d && row.d !== x.d) || (row.f || 0) !== x.f)) r.fix.push({ x: x, d: row.d || x.d, f: row.f || 0, text: row.type + ' ' + row.desc });
    }
    function pick(row, test) {
      var best = null;
      (byAmount[row.a] || []).forEach(function (x) {
        if (taken[x.id] || !test(x) || (x.d !== row.d && x.why !== 'unsure')) return;
        // A settled entry is a better match than one still waiting for an answer.
        if (!best || (!x.why && best.why) || (!x.why === !best.why && Math.abs(x.t - row.t) < Math.abs(best.t - row.t))) best = x;
      });
      if (best) taken[best.id] = 1;
      return best;
    }
    rows.forEach(function (row) {
      r.from = r.from ? Math.min(r.from, row.t) : row.t;
      r.to = Math.max(r.to, row.t);
      var id = idOf(row);
      if (have[id]) { known(find(state, id), row); return; }
      // The same month may have been added before from the other kind of file, or from one the bank laid out differently.
      var twin = (stated[row.a] || []).filter(function (s) {
        var sameBalance = row.bal !== null && s.x.bal === row.bal;
        return !s.used && !ids[s.id] && (s.pdf !== !!row.pdf || sameBalance) && (!row.d || s.x.d === row.d || (sameBalance && s.x.src === 'file')) && (sameDay(s.x.t, row.t) || Math.abs(s.x.t - row.t) <= 30 * MIN) &&
          (row.bal === null || typeof s.x.bal !== 'number' || s.x.bal === row.bal);
      })[0];
      if (twin) { twin.used = true; known(twin.x, row); return; }
      have[id] = 1;
      var old = pick(row, function (x) { return row.timed && x.src !== 'hand' ? Math.abs(x.t - row.t) <= 30 * MIN : sameDay(x.t, row.t); });
      if (old) r.match.push({ x: old, row: row, id: id }); else late.push({ row: row, id: id });
    });
    late.forEach(function (l) {
      var row = l.row, d = row.d || 'out', text = row.type + ' ' + row.desc, line = row.desc.split(/[\n|]/)[0].replace(/\s+/g, ' ').trim();
      var who = findParty(row.desc.replace(/\|/g, '\n'), d) || line.replace(/[\d*xX-]{5,}.*$/, '').trim().slice(0, 40);
      var x = { id: l.id, t: row.t, a: row.a, f: row.f, d: d, kind: d === 'out' && ATM.test(text) ? 'cash' : 'normal', who: who, src: 'file', from: bank, ref: row.ref.slice(0, 40), why: '', h: hash(row.key) };
      x.cat = categorise(state, d, who, text);
      if (!row.timed) x.day = 1;
      if (row.bal !== null) x.bal = row.bal;
      // Card payments can reach the statement a few days after the alert.
      var maybe = !row.d ? null : pick(row, function (o) { return !o.why && Math.abs(o.t - row.t) <= 4 * 24 * 60 * MIN; });
      if (!row.d || maybe) { x.why = row.d ? 'twice' : 'unsure'; x.body = row.desc || row.type; r.ask++; }
      else if (d === 'in') r.in += x.a; else r.out += x.a;
      r.add.push(x);
    });
    return r;
  }

  function turn(state, x, d, text) {
    delete x.parts; delete x.one;
    x.d = d; x.kind = d === 'out' && ATM.test(text) ? 'cash' : 'normal'; x.cat = categorise(state, d, x.who, text);
  }
  // The person says a payment went the other way.
  function flip(state, id) {
    var x = find(state, id);
    if (!x || x.kind !== 'normal') return;
    turn(state, x, x.d === 'in' ? 'out' : 'in', '');
    x.set = 1;
  }

  function applyImport(state, r) {
    r.fix.forEach(function (c) { if (c.x.d !== c.d) turn(state, c.x, c.d, c.text); c.x.f = c.f; });
    r.match.forEach(function (m) {
      var x = m.x;
      x.file = m.id;
      if (m.row.bal !== null) x.bal = m.row.bal;
      if (x.why) { x.why = ''; if (m.row.d) x.d = m.row.d; delete x.body; delete x.pair; }   // the bank itself confirms it
      if (!x.who) { var y = findParty(m.row.desc.replace(/\|/g, '\n'), x.d); if (y) { x.who = y; if (x.cat === 'other') x.cat = categorise(state, x.d, y, m.row.desc); } }
    });
    var byAmount = {};
    state.tx.forEach(function (x) { if (x.src !== 'hand') (byAmount[x.a] = byAmount[x.a] || []).push(x); });
    r.add.forEach(function (x) {
      state.tx.push(x);
      if (x.why || x.kind !== 'normal' || x.day) return;
      // The other end of a transfer between the person's own accounts.
      var o = (byAmount[x.a] || []).filter(function (o) { return !o.why && !o.day && o.kind === 'normal' && o.d !== x.d && account(state, o).k !== r.bank && Math.abs(o.t - x.t) <= 10 * MIN; })[0];
      if (o) { o.kind = x.kind = 'move'; o.mate = x.id; x.mate = o.id; }
    });
  }

  // "Do not count". If it was a second copy from an SMS number we did not know, remember whose number that is.
  function ignore(state, id) {
    var x = find(state, id);
    if (x && x.pair) state.links[x.pair.s] = x.pair.b;
    return remove(state, id);
  }

  // The answer to "is this app your bank or wallet?" Its waiting alerts are then counted or dropped.
  function answerApp(state, app, yes) {
    var wait = state.tx.filter(function (x) { return x.app === app && x.why === 'app'; });
    state.apps[app] = yes ? 1 : 0;
    state.tx = state.tx.filter(function (x) { return wait.indexOf(x) < 0; });
    if (yes) addMessages(state, wait.map(function (x) { return { s: x.src, b: x.body, t: x.t, p: app }; }));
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
    if (o.from && o.from !== 'cash') x.from = o.from;
    if (o.habit) x.habit = o.habit;
    state.tx.push(x);
    return x;
  }

  // Removes an entry (and the other half of a transfer) and returns what was removed, for undo.
  function remove(state, id) {
    var x = find(state, id), mate = x && x.mate, gone = state.tx.filter(function (y) { return y.id === id || (mate && y.id === mate); });
    state.tx = state.tx.filter(function (y) { return gone.indexOf(y) < 0; });
    return gone;
  }

  function confirm(state, id, dir) {
    var x = find(state, id);
    if (!x) return;
    if (x.d !== dir) { x.d = dir; x.kind = 'normal'; x.cat = categorise(state, dir, x.who, x.body); }
    x.why = '';
    delete x.body;
    delete x.pair;
  }

  function giving(cat) { return cat === 'zakat' || cat === 'sadaqah'; }

  // Cigarettes from a grocery or a restaurant: the shop sells other things, so only that payment changes.
  function sellsMore(state, x) { var v = Habits.shop(x.who), c = learnt(state, x.d, x.who) || (v ? v.cat : byWords(x.who)); return !!c && c !== 'other' && c !== 'smoke'; }

  // Part of a payment was for something else: takes the amount out of the first part. The entry keeps the bank's total.
  function split(state, id, a, cat) {
    var x = find(state, id);
    if (!x || x.kind !== 'normal' || x.d !== 'out') return false;
    var parts = x.parts ? x.parts.map(function (p) { return { a: p.a, cat: p.cat }; }) : [{ a: x.a, cat: x.cat }];
    if (!(a > 0) || a % 1 || a >= parts[0].a || OUT_CATS.indexOf(cat) < 0) return false;
    parts[0].a -= a;
    var same = parts.filter(function (p, i) { return i && p.cat === cat; })[0];
    if (same) same.a += a; else if (cat === parts[0].cat) return false; else parts.push({ a: a, cat: cat });
    x.parts = parts;
    return true;
  }
  function unsplit(state, id) { var x = find(state, id); if (x) delete x.parts; }
  function readParts(x) {
    var p = x.parts;
    if (!Array.isArray(p) || p.length < 2 || !p.every(function (o) { return o && typeof o.a === 'number' && o.a > 0 && o.a % 1 === 0 && OUT_CATS.indexOf(o.cat) >= 0; }) || p.reduce(function (n, o) { return n + o.a; }, 0) !== x.a) delete x.parts;
  }

  // Returns true when later payments to the same name will follow.
  function setCategory(state, id, cat) {
    var x = find(state, id);
    if (!x) return false;
    var b = x.habit && Habits.habit(x.habit);
    if (b && b.cat !== cat) delete x.habit;               // written down under a habit it no longer fits
    x.cat = cat;
    delete x.one; delete x.parts;
    if (!x.who) return false;
    if (giving(cat) || (cat === 'smoke' && sellsMore(state, x))) { x.one = 1; return false; }    // one gift to a person or trust says nothing about the next payment
    var key = learnKey(x.d, x.who), shop = brandKey(x.d, x.who);
    state.tx.forEach(function (y) {
      if (y !== x && (y.one || giving(y.cat))) return;
      if (y.kind !== 'normal' || (learnKey(y.d, y.who) !== key && !(shop && brandKey(y.d, y.who) === shop))) return;
      y.cat = cat;
      delete state.learned[learnKey(y.d, y.who)];        // an older choice for one branch
    });
    state.learned[shop || key] = cat;
    return true;
  }

  function monthStart(now, shift) { var d = new Date(now); return new Date(d.getFullYear(), d.getMonth() + (shift || 0), 1).getTime(); }
  function sum(o) { return Object.keys(o).reduce(function (n, k) { return n + o[k]; }, 0); }

  // Everything counted in the month that contains `now`.
  function month(state, now) {
    var start = monthStart(now), end = monthStart(now, 1);
    var r = { start: start, in: 0, out: 0, cats: {}, days: {}, places: {}, cashLeft: 0, count: 0, pot: 0 };
    function count(x) {
      var spent = x.f || 0;                       // fees are always a real cost
      if (x.kind === 'normal') { if (!x.part) r.count++; if (x.d === 'in') { r.in += x.a; if (x.cat === 'committee') r.pot += x.a; } else spent += x.a; }
      if (x.kind === 'cash') r.cashLeft += x.a;
      if (x.src === 'hand' && !x.from && x.d === 'out') r.cashLeft -= x.a;
      if (!spent) return;
      var buy = x.kind === 'normal' && x.d === 'out', c = buy ? x.cat : 'other', day = new Date(x.t).getDate();
      r.out += spent;
      r.cats[c] = (r.cats[c] || 0) + spent;
      r.days[day] = r.days[day] || {};
      r.days[day][c] = (r.days[day][c] || 0) + spent;
      if (buy && x.who) {
        var k = '$' + x.who.toLowerCase();
        r.places[k] = r.places[k] || { who: x.who, n: 0, a: 0 };
        if (!x.part) r.places[k].n++;
        r.places[k].a += x.a;
      }
    }
    state.tx.forEach(function (x) { if (!x.why && x.t >= start && x.t < end) Habits.pieces(x).forEach(count); });
    r.cashLeft = Math.max(0, r.cashLeft);
    return r;
  }

  // What a month's spending is made of: the same entries month() counts, and the total for each account.
  function spending(state, when) {
    var start = monthStart(when), end = monthStart(when, 1), by = {}, r = { start: start, out: 0, list: [], accounts: [] };
    state.tx.forEach(function (x) {
      if (x.why || x.t < start || x.t >= end) return;
      var a = (x.kind === 'normal' && x.d === 'out' ? x.a : 0) + (x.f || 0);
      if (!a) return;
      var acc = account(state, x), k = '$' + acc.k;
      if (!by[k]) r.accounts.push(by[k] = { k: acc.k, name: acc.name, out: 0, n: 0 });
      by[k].out += a; by[k].n++; r.out += a; r.list.push(x);
    });
    r.accounts.sort(function (a, b) { return b.out - a.out; });
    r.list.sort(function (a, b) { return b.t - a.t; });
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
  var FLEX = ['food', 'health', 'travel', 'load', 'family', 'shop', 'fun', 'other'];
  // Starting shares of the money left after fixed costs. Judgement calls, not official figures: tune them here.
  var SHARE = { travel: 0.10, load: 0.03, health: 0.05, family: 0.05, shop: 0.06, fun: 0.03, other: 0.03 };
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

  // Hisaab sets no budget for smoking: in the plan it is part of "other".
  function under(cats, c) { return (cats[c] || 0) + (c === 'other' ? cats.smoke || 0 : 0); }

  // What past months say; a person can correct all of it.
  function guess(state, now) {
    var past = fullMonths(state, now), g = { income: 0, cats: {} };
    var incomes = past.map(function (m) { return m.in - m.pot; })                 // a committee's pot is not income
     .filter(Boolean).sort(function (a, b) { return a - b; });
    if (incomes.length) g.income = incomes[Math.floor((incomes.length - 1) / 2)];   // middle month, lower if even
    FIXED.concat(FLEX).forEach(function (c) {
      var total = past.reduce(function (n, m) { return n + under(m.cats, c); }, 0);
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
    cut(['shop', 'fun', 'other'], 0.5);
    cut(['travel', 'load', 'family'], 0.25);
    if (over > 0) { var less = Math.min(save, over); save -= less; over -= less; }
    cut(['shop', 'fun', 'other'], 1);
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
    if (!state.plan || (state.plan.m === monthStart(now) && has(state.plan.t, 'fun'))) return false;      // plans from before version 12 have no 'fun'
    setPlan(state, state.plan, now);
    return true;
  }

  function planView(state, now) {
    var p = state.plan, m = month(state, now), d = new Date(now), day = d.getDate();
    var days = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(), left = days - day + 1;
    var today = m.days[day] || {}, budget = 0, before = 0, now_ = 0, extra = 0;
    var rows = FIXED.concat(FLEX).map(function (c) {
      var target = p.t[c] || 0, spent = under(m.cats, c), now1 = under(today, c), fixed = FIXED.indexOf(c) >= 0;
      if (fixed) extra += Math.max(0, spent - target);
      else { budget += target; now_ += now1; before += spent - now1; }
      var state_ = spent > target ? 'over' : !fixed && spent && spent / target > day / days + 0.15 ? 'fast' : 'ok';
      return { c: c, fixed: fixed, target: target, spent: spent, left: target - spent, state: state_,
        perDay: fixed ? 0 : Math.max(0, Math.floor((target - spent) / left / 100) * 100) };
    }).filter(function (r) { return r.target || r.spent; });
    extra += m.cats.sadaqah || 0;                    // comes out of this month's money; zakat comes out of savings
    var worst = null;
    rows.forEach(function (r) {
      if (r.state === 'ok' || r.fixed) return;       // nobody can hold back on rent
      if (r.c === 'other' && worst) return;          // a named category is more useful advice; "other" comes last
      if (!worst || r.spent - r.target * day / days > worst.spent - worst.target * day / days) worst = r;
    });
    var seen = guess(state, now).income;
    return { rows: rows, save: p.save, short: p.short, tight: p.tight, daysLeft: left, worst: worst, total: p.income - p.save, spent: m.out - (m.cats.zakat || 0),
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
    r.type = m.in && m.out <= m.in * 0.8 ? 'saver' : { food: 'foodie', travel: 'mover', family: 'heart', shop: 'style', fun: 'joy', zakat: 'heart', sadaqah: 'heart', school: 'scholar', health: 'carer' }[r.top.c] || 'keeper';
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

  // ---------- calendar ----------

  // Round figures for the colour key: Rs 1,370 becomes Rs 1,500.
  function nice(a) { var step = Math.pow(10, Math.floor(Math.log(a) / Math.LN10)) / 2; return Math.max(1, Math.round(a / step)) * step; }

  // One month, day by day. Colours compare a day with this person's own usual day, so they suit every income.
  function calendar(state, when, now) {
    var start = monthStart(when), end = monthStart(when, 1), d = new Date(start), days = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    var today = new Date(now), all = {}, cells = [], to = Math.min(end, now + 1), from = to - 90 * DAY;
    function key(t) { var x = new Date(t); return x.getFullYear() * 10000 + x.getMonth() * 100 + x.getDate(); }
    function count(x) {
      var k = key(x.t), c = all[k] = all[k] || { t: x.t, out: 0, in: 0, give: 0, n: 0 }, buy = x.kind === 'normal' && x.d === 'out';
      c.out += (x.f || 0) + (buy && !giving(x.cat) ? x.a : 0);
      if (buy && giving(x.cat)) c.give += x.a;
      if (x.kind === 'normal' && x.d === 'in') c.in += x.a;
      if (!(x.mate && x.d === 'in') && !x.part) c.n++;
    }
    state.tx.forEach(function (x) { if (!x.why && x.t >= Math.min(from, start) && x.t < end) Habits.pieces(x).forEach(count); });
    var usual = Object.keys(all).map(function (k) { return all[k]; }).filter(function (c) { return c.out && c.t >= from && c.t < to; }).map(function (c) { return c.out; }).sort(function (a, b) { return a - b; });
    var mid = usual.length ? Math.max(20000, usual[Math.floor(usual.length / 2)]) : 100000;
    var steps = [nice(mid / 2), nice(mid), nice(mid * 2)], r = { start: start, blanks: (d.getDay() + 6) % 7, cells: cells, steps: steps, out: 0, give: 0, quiet: 0, top: null, now: monthStart(now) === start };
    var first = state.tx.reduce(function (m, x) { return Math.min(m, x.t); }, Infinity);
    for (var i = 1; i <= days; i++) {
      var t = new Date(d.getFullYear(), d.getMonth(), i).getTime(), c = all[key(t)] || { out: 0, in: 0, give: 0, n: 0 };
      var cell = { d: i, t: t, out: c.out, in: c.in, give: c.give, n: c.n, future: t > now, today: key(t) === key(now), before: t + DAY <= first,
        level: !c.out ? 0 : c.out <= steps[0] ? 1 : c.out <= steps[1] ? 2 : c.out <= steps[2] ? 3 : 4 };
      cells.push(cell);
      r.out += c.out; r.give += c.give;
      if (!c.out && !cell.future && !cell.before) r.quiet++;
      if (c.out && (!r.top || c.out > r.top.out)) r.top = cell;
    }
    return r;
  }
  function dayList(state, t) {
    var d = new Date(t), end = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime(), start = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    return state.tx.filter(function (x) { return !x.why && x.t >= start && x.t < end && !(x.mate && x.d === 'in'); }).sort(function (a, b) { return b.t - a.t; });
  }

  // ---------- zakat and sadaqah ----------

  // Nisab: 52.5 tola of silver. The government's figure for bank accounts, Ramadan 1447 (notified 16 February 2026), until the person writes a newer one.
  var NISAB = 50352900, SILVER_TOLA = 52.5, GOLD_TOLA = 7.5, LUNAR = 354;
  var HAVE = ['cash', 'goods', 'owed', 'saved'];

  // Everything in paisa, weights in hundredths of a tola.
  function zakatOf(z) {
    var gold = Math.round(z.gold * z.goldRate / 100), silver = Math.round(z.silver * z.silverRate / 100);
    var have = HAVE.reduce(function (n, k) { return n + z[k]; }, gold + silver), net = Math.max(0, have - z.debt), due = net > 0 && net >= z.nisab;
    return { gold: gold, silver: silver, have: have, net: net, due: due ? Math.ceil(net / 4000) * 100 : 0,      // 2.5%, up to the next whole rupee
      onlyGold: gold > 0 && have === gold && z.gold < GOLD_TOLA * 100 };       // below 7.5 tola with nothing else: a question for a scholar
  }
  function nisabFrom(silverRate) { return Math.round(silverRate * SILVER_TOLA); }

  // What the ledger already knows, to start the form with.
  function zakatStart(state, now) {
    var z = { cash: 0, gold: 0, goldRate: 0, silver: 0, silverRate: 0, goods: 0, owed: 0, saved: 0, debt: 0, nisab: NISAB, day: new Date(new Date(now).getFullYear(), new Date(now).getMonth(), new Date(now).getDate()).getTime() }, old = state.zakat;
    if (old) Object.keys(z).forEach(function (k) { if (k !== 'day' || now < old.day + LUNAR * DAY) z[k] = old[k]; });
    var known = wallets(state, now).filter(function (w) { return w.bal !== null && w.bal > 0; });
    if (known.length) z.cash = known.reduce(function (n, w) { return n + w.bal; }, 0);
    var owed = 0, debt = 0;
    people(state).forEach(function (p) { if (p.bal > 0) owed += p.bal; else debt -= p.bal; });
    if (Dues) { var com = Dues.comZakat(state, now); owed += com.owed; debt += com.debt; }
    if (owed) z.owed = owed;
    if (debt) z.debt = debt;
    return z;
  }
  function given(state, cat, from, to) { return state.tx.reduce(function (n, x) { return n + (!x.why && x.kind === 'normal' && x.d === 'out' && x.t >= from && x.t < to ? Habits.pieces(x).reduce(function (m, p) { return m + (p.cat === cat ? p.a : 0); }, 0) : 0); }, 0); }
  function zakatView(state, now) {
    var z = state.zakat;
    if (!z) return null;
    var r = zakatOf(z), next = new Date(z.day); next.setDate(next.getDate() + LUNAR);
    r.nisab = z.nisab; r.day = z.day; r.next = next.getTime(); r.again = now >= r.next;
    r.paid = given(state, 'zakat', z.day, r.next); r.left = Math.max(0, r.due - r.paid);
    r.daysLeft = Math.max(0, Math.ceil((r.next - now) / DAY));
    return r;
  }
  function sadaqahView(state, now) {
    var d = new Date(now), start = monthStart(now);
    return { month: given(state, 'sadaqah', start, monthStart(now, 1)), year: given(state, 'sadaqah', new Date(d.getFullYear(), 0, 1).getTime(), new Date(d.getFullYear() + 1, 0, 1).getTime()), aim: state.give };
  }
  function readZakat(z) {
    if (!z || typeof z !== 'object') return null;
    var n = {}, ok = ['cash', 'gold', 'goldRate', 'silver', 'silverRate', 'goods', 'owed', 'saved', 'debt', 'nisab', 'day'].every(function (k) { n[k] = z[k]; return typeof z[k] === 'number' && isFinite(z[k]) && z[k] >= 0 && z[k] % 1 === 0; });
    return ok && n.nisab > 0 ? n : null;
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
    n.noteAsked = !!s.noteAsked;
    Object.keys(s.apps || {}).forEach(function (k) { n.apps[k] = s.apps[k] ? 1 : 0; });
    Object.keys(s.links || {}).forEach(function (k) { if (typeof s.links[k] === 'string') n.links[k] = s.links[k]; });
    n.plan = readPlan(s.plan);
    n.goals = Habits.read(s.goals);
    n.goalNo = !!s.goalNo;
    n.warn = s.warn === 1 || s.warn === 2 ? s.warn : 0;      // 0 not asked yet, 1 yes, 2 no
    Object.keys(s.bal || {}).forEach(function (k) { var b = s.bal[k]; if (b && typeof b.a === 'number' && b.a % 1 === 0 && isFinite(b.t)) n.bal[k] = { a: b.a, t: b.t }; });
    Object.keys(s.heard || {}).forEach(function (k) { var b = s.heard[k]; if (b && typeof b.s === 'string' && isFinite(b.t)) n.heard[k] = { s: b.s, t: b.t }; });
    if (Array.isArray(s.skipped)) n.skipped = s.skipped.filter(function (x) { return x && typeof x.s === 'string' && typeof x.p === 'string' && typeof x.b === 'string' && isFinite(x.t); }).slice(0, 20);
    n.zakat = readZakat(s.zakat);
    n.give = s.give > 0 && s.give % 1 === 0 ? s.give : 0;
    n.lastSms = s.lastSms > 0 ? s.lastSms : 0;
    n.learned = s.learned && typeof s.learned === 'object' ? s.learned : {};
    n.tx = s.tx;
    n.tx.forEach(function (x) { if (x.parts) readParts(x); });
    if (Savings) n.aims = Savings.read(s.aims);
    n.aimAsk = s.aimAsk > 0 ? s.aimAsk : 0;
    if (Dues) { n.bills = Dues.readBills(s.bills); n.coms = Dues.readComs(s.coms); }
    Object.keys(s.noBill || {}).forEach(function (k) { if (k.charAt(0) === '$') n.noBill[k] = 1; });
    n.remind = s.remind === 1 || s.remind === 2 ? s.remind : 0;      // 0 not asked yet, 1 yes, 2 no
    n.saved = s.saved > 0 ? s.saved : 0; n.saveAsk = s.saveAsk > 0 ? s.saveAsk : 0; n.simple = s.simple ? 1 : 0;
    n.sorted = s.sorted;
    resort(n);
    return n;
  }

  function format(paisa) {
    var neg = paisa < 0, v = Math.abs(paisa), r = Math.floor(v / 100), p = v % 100;
    return (neg ? '-' : '') + 'Rs ' + String(r).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (p ? '.' + ('0' + p).slice(-2) : '');
  }

  // dues.js builds on this file, so it hands itself over instead of being loaded here.
  var Dues = null;
  function useDues(d) { Dues = d; }
  var Savings = null;
  function useSavings(s) { Savings = s; }

  var api = { useDues: useDues, useSavings: useSavings, split: split, unsplit: unsplit, parse: parse, latin: latin, toPaisa: toPaisa, isPersonal: isPersonal, categorise: categorise, newState: newState, addMessages: addMessages,
    addByHand: addByHand, find: find, remove: remove, confirm: confirm, ignore: ignore, answerApp: answerApp, bankOf: bankOf, account: account, nameOf: nameOf, wallets: wallets, countSkipped: countSkipped, planImport: planImport, applyImport: applyImport, guessAmount: guessAmount, setCategory: setCategory, summary: summary,
    month: month, spending: spending, flip: flip, monthStart: monthStart, guess: guess, setPlan: setPlan, refreshPlan: refreshPlan, planView: planView, story: story, FIXED: FIXED, FLEX: FLEX, people: people,
    calendar: calendar, dayList: dayList, zakatOf: zakatOf, nisabFrom: nisabFrom, zakatStart: zakatStart, zakatView: zakatView, sadaqahView: sadaqahView, NISAB: NISAB,
    readBackup: readBackup, format: format, OUT_CATS: OUT_CATS, IN_CATS: IN_CATS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Engine = api;
})(this);
