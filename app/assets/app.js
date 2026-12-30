(function () {
  'use strict';
  var E = window.Engine, phone = window.Phone || demoPhone();
  var state, tab = 'home', sheet = null, shown = 30, toastTimer, broken = false, smsBlocked = false, warnBlocked = false;
  var $ = function (id) { return document.getElementById(id); };
  var T = function () { return STRINGS[state.lang || 'en']; };

  // Text always goes in as text, never HTML: SMS content is written by strangers.
  function h(tag, cls, kids, onTap) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    [].concat(kids == null ? [] : kids).forEach(function (k) { if (k != null) n.appendChild(typeof k === 'object' ? k : document.createTextNode(k)); });
    if (onTap) n.addEventListener('click', onTap);
    return n;
  }
  function svg(name) {
    var ns = 'http://www.w3.org/2000/svg', n = document.createElementNS(ns, 'svg'), d = document.createElementNS(ns, 'path');
    n.setAttribute('viewBox', '0 0 24 24'); n.setAttribute('aria-hidden', 'true');
    d.setAttribute('d', ICONS[name] || ICONS.other);
    n.appendChild(d);
    return n;
  }
  function badge(name) { return h('span', 'icon k-' + name, svg(name)); }
  function iconBtn(name, label, tap) { var n = h('button', 'round', svg(name), tap); n.setAttribute('aria-label', label); return n; }
  function langSwitch(after) {
    return h('div', 'lang', [['ur', 'اردو'], ['en', 'English']].map(function (l) {
      var n = h('button', state.lang === l[0] ? 'on' : '', l[1], function () { state.lang = l[0]; $('toast').className = ''; commit(); if (after) after(); });
      n.setAttribute('aria-pressed', String(state.lang === l[0]));
      return n;
    }));
  }
  function money(p, cls) {
    var s = E.format(p), n = h('span', 'money ' + (cls || ''), s);
    if (/huge/.test(cls)) n.style.fontSize = Math.min(state.simple ? 52 : 44, Math.floor(Math.min(500, window.innerWidth - 76) / 0.58 / s.length)) + 'px';      // a long amount must stay on its card
    return n;
  }
  function input(cls, label, numeric) {
    var n = h('input', 'field ' + cls);
    n.placeholder = label; n.setAttribute('aria-label', label); n.autocomplete = 'off';
    if (numeric) { n.inputMode = 'decimal'; n.type = 'text'; n.maxLength = 13; }
    return n;
  }
  function amountOf(field) {
    var p = E.toPaisa(E.latin(field.value));
    field.classList.toggle('bad', !p);
    if (!p) field.focus();
    return p;
  }

  function save() {
    if (broken) return false;
    phone.setWarn(state.warn === 1 && state.goals.length > 0);
    if (phone.save(JSON.stringify(state))) { phone.setDues(JSON.stringify(D.reminders(state, Date.now(), T(), phone.hasLock()))); return true; }
    toast(T().noSave);
    return false;
  }
  function commit() { E.refreshPlan(state, Date.now()); var ok = save(); render(); return ok; }

  function toast(text, undo) {
    var t = $('toast');
    t.textContent = '';
    t.appendChild(h('span', '', text));
    if (undo) t.appendChild(h('button', '', T().undo, function () { t.className = ''; undo(); }));
    else t.appendChild(h('button', '', '✕', function () { t.className = ''; }));
    t.className = 'open';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.className = ''; }, 6000);
  }

  function render() {
    document.documentElement.lang = state.lang || 'en';
    document.documentElement.dir = state.lang === 'ur' ? 'rtl' : 'ltr';
    document.documentElement.className = state.simple ? 'simple' : '';
    var a = $('app');
    a.textContent = '';
    if (broken) { a.appendChild(h('div', 'card ask', [h('p', '', STRINGS.ur.corrupt), h('p', '', STRINGS.en.corrupt), btn(T().restore, '', restore)])); return; }
    if (!state.lang) { firstRun(a); return; }
    a.appendChild(h('div', 'row top', [h('h1', '', tab === 'home' || !state.smsAsked || !state.noteAsked ? T().app : T()[tab]),
      h('div', '', [langSwitch(), state.smsAsked && state.noteAsked ? iconBtn('gear', T().settings, function () { open(settings); }) : null])]));
    if (!state.smsAsked) { smsAsk(a); return; }
    if (!state.noteAsked) { noteAsk(a); return; }
    ({ home: home, plan: function () { plan(a); aimList(a); goalList(a); dueLists(a); }, udhaar: udhaar, calendar: calendar, zakat: give })[tab](a);
    a.appendChild(dock());
  }
  function btn(text, cls, tap, icon) { return h('button', 'btn ' + (cls || ''), [icon ? svg(icon) : null, typeof text === 'string' ? text : h('span', '', text)], tap); }

  function firstRun(a) {
    var pick = function (l) { return function () { state.lang = l; commit(); }; };
    a.appendChild(h('div', 'pick', [h('div', 'hero', [h('div', 'huge', 'حساب'), h('div', 'dim', 'Hisaab')]), btn('اردو', '', pick('ur')), btn('English', '', pick('en'))]));
  }
  function smsAsk(a) {
    a.appendChild(h('div', 'card', [badge('udhaar'), h('h1', '', T().smsTitle), h('p', '', T().smsText),
      smsBlocked ? h('div', 'msg help', [h('strong', '', T().blocked), h('p', '', T().blocked1), h('p', '', T().blocked2), h('p', '', T().blocked3)]) : null,
      smsBlocked ? btn(T().openInfo, 'go', function () { phone.appInfo(); }) : null,
      btn(T().allow, smsBlocked ? '' : 'go', function () { phone.askSms(); }),
      btn(T().later, '', function () { state.smsAsked = true; commit(); })]));
  }

  function noteAsk(a) {
    var t = T(), locked = h('div', '', btn(t.noteLocked, '', function () { locked.textContent = ''; locked.appendChild(h('p', '', t.noteLockedHow)); phone.appInfo(); }));
    a.appendChild(h('div', 'card', [h('span', 'icon k-load', svg('bell')), h('h1', '', t.noteTitle), h('p', '', t.noteText), h('p', '', h('strong', '', t.noteHow)), h('p', 'soft', t.noteSafe),
      btn(t.noteGo, 'go', function () { phone.askNotes(); }), locked, btn(t.noteLater, '', function () { state.noteAsked = true; commit(); })]));
  }

  function dock() {
    var t = function (id) { return h('button', 'tab' + (tab === id ? ' on' : ''), [svg(id), T()[id]], function () { tab = id; render(); window.scrollTo(0, 0); }); };
    var actions = tab === 'zakat'
      ? [btn(T().payZakat, 'zak', function () { open(giveAdd, 'zakat'); }, 'zakat'), btn(T().c.sadaqah, 'go', function () { open(giveAdd, 'sadaqah'); }, 'sadaqah')]
      : tab !== 'udhaar'
      ? [btn(T().out, 'stop', function () { open(add, 'out'); }, 'up'), btn(T().in, 'go', function () { open(add, 'in'); }, 'down')]
      : [btn(T().gave, 'stop', function () { open(addUdhaar, { d: 'out' }); }, 'up'), btn(T().got, 'go', function () { open(addUdhaar, { d: 'in' }); }, 'down')];
    var d = h('div', '', h('div', '', [h('div', 'row', actions), h('div', 'row', (state.simple ? ['home', 'plan', 'udhaar'] : ['home', 'calendar', 'plan', 'udhaar', 'zakat']).map(t))]));
    d.id = 'dock';
    return d;
  }

  function home(a) {
    var s = E.summary(state, Date.now()), t = T(), p = state.plan && !state.plan.short ? E.planView(state, Date.now()) : null;
    var top;
    if (p) {
      var used = h('i');
      used.style.width = Math.min(100, Math.round(100 * p.spent / (p.total || 1))) + '%';
      top = [h('div', 'dim', p.safe >= 0 ? t.safe : t.over), money(Math.abs(p.safe), 'huge' + (p.safe < 0 ? ' over' : '')), h('div', 'meter', used),
        h('div', 'dim', [t.spentMonth + ': ', money(p.spent), ' / ', money(p.total)])];
    } else {
      top = [h('div', 'dim', t.spentMonth), money(s.out, 'huge')];
      if (!state.plan) top.push(h('div', 'dim', t.planPitch), h('button', 'goal', t.makePlan, function () { open(planForm); }));
    }
    var flow = function (d, icon, label, sum) { return h('div', '', [h('span', 'dot d-' + d, svg(icon)), h('div', '', [h('div', 'dim', label), money(sum)])]); };
    top.push(h('div', 'flow', [flow('in', 'down', t.monthIn, s.in), flow('out', 'up', t.monthOut, s.out)]));
    a.appendChild(h('div', 'hero', top));
    if (state.simple) a.appendChild(btn(t.listen, 'go', sayTotals, 'voice'));

    var tale = storyMonth();
    if (tale && tale.fresh && !state.simple) a.appendChild(storyCard(tale));
    comingCard(a, state.simple ? 3 : 4);
    aimCards(a);
    backupCard(a);
    if (!state.simple || state.goals.length) goalCards(a);
    if (phone.hasNotes() && !JSON.parse(phone.noteHealth()).live) a.appendChild(h('button', 'card ask note', [svg('warn'), h('div', 'name', h('div', 'wrap', t.notLive))], function () { open(connection); }));
    var asked = {};
    s.ask = s.ask.filter(function (x) {           // one question per new app, not one per alert
      if (x.why !== 'app') return true;
      var first = !asked['$' + x.app];
      asked['$' + x.app] = 1;
      return first;
    });
    s.ask.slice(0, 3).forEach(function (x) { a.appendChild(askCard(x)); });
    if (s.cashLeft) a.appendChild(h('div', 'card note', [badge('cash'), h('div', '', [money(s.cashLeft), h('div', 'soft', t.cashLeft)])]));

    var own = state.simple ? [] : E.wallets(state, Date.now());
    if (own.length) {
      a.appendChild(h('h2', '', t.wallets));
      a.appendChild(h('div', 'card list', own.map(function (w) {
        return h('button', 'item', [walletBadge(w), h('div', 'name', [h('div', '', w.name || t.cashName), h('div', 'soft', w.in || w.out ? [w.in ? '↓ ' : null, w.in ? money(w.in, 'in') : null, w.in && w.out ? '\u00a0\u00a0\u00a0' : null, w.out ? '↑ ' : null, w.out ? money(w.out, 'out') : null] : '\u00a0')]),
          w.bal === null ? h('span', 'soft setbal', t.setBal) : money(w.bal, w.bal < 0 ? 'out' : '')], function () { open(wallet, w); });
      })));
    }

    if (!state.simple) a.appendChild(btn(t.stAdd, 'line-btn', function () { open(statementHelp); }));

    var cats = Object.keys(s.cats).sort(function (p, q) { return s.cats[q] - s.cats[p]; });
    if (cats.length && !state.simple) {
      a.appendChild(h('h2', '', t.where));
      a.appendChild(h('div', 'card list', cats.map(function (c) {
        var fill = h('i');
        fill.style.width = Math.max(2, Math.round(100 * s.cats[c] / s.cats[cats[0]])) + '%';
        return h('div', 'item', [badge(c), h('div', 'name', [h('div', '', t.c[c]), h('div', 'bar', fill)]), money(s.cats[c])]);
      })));
    }
    if (tale && !tale.fresh && !state.simple) a.appendChild(storyCard(tale));
    a.appendChild(h('h2', '', t.recent));
    var list = state.tx.filter(function (x) { return !x.why && !(x.mate && x.d === 'in'); }).sort(function (p, q) { return q.t - p.t; });
    if (!list.length) a.appendChild(empty(t.none));
    var group, last = '';
    list.slice(0, state.simple && shown === 30 ? 6 : shown).forEach(function (x) {
      var d = dayName(x.t);
      if (d !== last) { a.appendChild(h('div', 'day', d)); group = h('div', 'card list'); a.appendChild(group); last = d; }
      group.appendChild(entry(x));
    });
    if (list.length > (state.simple && shown === 30 ? 6 : shown)) a.appendChild(btn(t.more, '', function () { shown += 50; render(); }));
    if (state.simple) ['calendar', 'zakat'].forEach(function (id) { a.appendChild(btn(t[id], 'line-btn', function () { tab = id; render(); window.scrollTo(0, 0); }, id)); });
  }

  function empty(text) { return h('div', 'card empty', [badge('udhaar'), text]); }
  function dayName(ms) {
    var n = new Date(), y = new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1).getTime();
    return day(ms) === day(n.getTime()) ? T().today : day(ms) === day(y) ? T().yesterday : day(ms);
  }

  // ---------- banks and wallets ----------
  function tone(k) {
    var n = 0, i;
    if (k === 'cash') return 'k-cash';
    for (i = 0; i < k.length; i++) n = (n * 31 + k.charCodeAt(i)) % 7;
    return 'k-' + ['load', 'travel', 'shop', 'school', 'family', 'food', 'home'][n];
  }
  function walletBadge(w, colour) {
    if (w.k === 'cash') return h('span', 'icon ' + (colour || 'k-cash'), svg('cash'));
    var short = /^[A-Z]{2,4}\b/.exec(w.name);
    return h('span', 'icon tag ' + (colour || tone(w.k)), short ? short[0] : w.name.charAt(0).toUpperCase());
  }

  function wallet(box, w) {
    var t = T(), amount = input('amount', 'Rs', true);
    box.appendChild(h('h1', '', w.name || t.cashName));
    if (w.sms) {
      box.appendChild(h('p', '', t.whichBank));
      box.appendChild(h('div', 'chips wrap', Object.keys(Banks.NAMES).map(function (k) {
        return h('button', '', Banks.NAMES[k], function () { state.links[w.sms] = k; if (state.bal[w.k]) { state.bal[k] = state.bal[w.k]; delete state.bal[w.k]; } G.rename(state, w.k, k); close(); commit(); toast(t.saved); });
      })));
    }
    if (w.bal !== null) { box.appendChild(h('p', 'soft', t.about)); box.appendChild(money(w.bal, 'big')); }
    [h('p', '', t.balNow), amount, h('p', 'soft', t.balTip), btn(t.save, 'go', function () {
      var zero = /^[0۰٠]+$/.test(amount.value.trim()), a = zero ? 0 : amountOf(amount);
      if (!a && !zero) return;
      state.bal[w.k] = { a: a, t: Date.now() };
      close(); commit(); toast(t.saved);
    })].forEach(function (n) { box.appendChild(n); });
    var set = G.inAccount(state, w.k, Date.now());
    if (set.goals.length) {
      box.appendChild(h('h2', '', t.a_title));
      set.goals.forEach(function (o) { box.appendChild(h('div', 'row fact', [h('bdi', '', o.g.name), money(o.a)])); });
      if (set.free !== null) box.appendChild(h('p', set.short ? 'late' : 'soft', set.short ? fill(t.a_short, { s: h('bdi', '', w.name || t.cashName), a: money(set.short) }) : fill(t.a_free, { a: money(set.free) })));
    }
    var list = state.tx.filter(function (x) { return !x.why && E.account(state, x).k === w.k; }).sort(function (p, q) { return q.t - p.t; }).slice(0, 20);
    if (list.length) { box.appendChild(h('h2', '', t.recent)); box.appendChild(h('div', '', list.map(entry))); }
  }

  // ---------- bank statements ----------
  function statementHelp(box) {
    var t = T();
    [h('h1', '', t.stTitle), h('p', '', t.stText), h('div', 'msg help', [h('p', '', t.st1), h('p', '', t.st2), h('p', '', t.st3)]), btn(t.stPick, 'go', function () { phone.pickStatements(); })]
      .forEach(function (n) { box.appendChild(n); });
  }

  // Which bank wrote this file? The file name and the lines above the table say; rows may mention other banks, so they are not used.
  function guessBank(name, st) { return bankIn(name + ' ' + st.before) || bankIn(st.after || '') || (/^timestamp,type,description,amount,balance$/.test(st.head) ? 'nayapay' : ''); }
  function bankIn(text) {
    text = text.toLowerCase();
    var keys = Object.keys(Banks.NAMES).sort(function (a, b) { return b.length - a.length; });
    for (var i = 0; i < keys.length; i++) {
      var full = Banks.NAMES[keys[i]].toLowerCase();
      if (new RegExp('(^|[^a-z])' + full.replace(/ /g, '[ _-]*') + '([^a-z]|$)').test(text)) return keys[i];
    }
    return '';
  }

  var waiting = [];                 // groups of files, one preview each
  function takeFiles() {
    if (!state || broken || !state.lang) return;      // they wait on the Android side until the first screen is done
    var list = JSON.parse(phone.takeFiles()), groups = {}, errors = [], locked = [];
    if (!list.length) return;
    if (sheet === askPassword) close();
    list.forEach(function (f) {
      if (f.locked) { locked.push(f); return; }
      var st = f.error ? f : f.pdf ? Statement.readPdf(JSON.parse(f.pdf)) : Statement.read(f.text);
      if (st.error) { errors.push(st.error); return; }
      var bank = guessBank(f.name, st), g = groups['$' + bank];
      if (!g) waiting.push(g = groups['$' + bank] = { bank: bank, rows: [], bad: 0, off: 0, checked: true });
      g.rows = g.rows.concat(st.rows); g.bad += st.bad; g.off += st.off; g.checked = g.checked && st.checked;
    });
    // Files that are ready wait until the locked ones are opened or skipped.
    if (locked.length) open(askPassword, locked); else nextStatement();
    if (errors.length) toast(T().stErr[errors[0]]); else $('toast').className = '';
  }
  function askPassword(box, list) {
    var t = T(), wrong = list.some(function (f) { return f.locked === 'wrong'; });
    var input = h('input', 'field'), go = btn(t.stOpen, 'go', function () {
      if (!input.value) { input.focus(); return; }
      go.disabled = true; go.textContent = t.stReading;
      phone.unlock(input.value);
    });
    input.type = 'password'; input.dir = 'ltr'; input.autocomplete = 'off'; input.setAttribute('aria-label', t.stPass);
    input.onkeydown = function (e) { if (e.key === 'Enter') go.click(); };
    [h('h1', '', t.stPass), h('p', '', t.stPassHow), h('p', 'soft', list.map(function (f) { return f.name; }).filter(Boolean).join(', ')),
      wrong ? h('p', 'state no', [svg('warn'), h('span', '', t.stWrong)]) : null, input, h('p', 'soft', t.stPassSafe), go,
      btn(t.stSkip, 'line-btn', function () { phone.dropLocked(); close(); nextStatement(); })]
      .forEach(function (n) { if (n) box.appendChild(n); });
  }
  function nextStatement() {
    var g = waiting.shift();
    if (!g) return;
    var note = $('toast').className;
    open(statementPreview, g);
    $('toast').className = note;
  }

  function statementPreview(box, g) {
    var t = T(), body = h('div'), others = Object.keys(Banks.NAMES).filter(function (k) { return k !== g.bank; });
    var used = E.wallets(state, Date.now()).map(function (w) { return w.k; });
    others.sort(function (a, b) { return (used.indexOf(b) >= 0) - (used.indexOf(a) >= 0); });
    var chips = h('div', 'chips wrap short', (g.bank ? [g.bank] : []).concat(others).map(function (k) {
      return h('button', k === g.bank ? 'on' : '', Banks.NAMES[k], function (e) {
        g.bank = k;
        [].forEach.call(chips.children, function (c) { c.className = c === e.currentTarget ? 'on' : ''; });
        draw();
      });
    }));
    function fact(label, value) { return h('div', 'row fact', [h('span', '', label), h('strong', '', value)]); }
    function draw() {
      body.textContent = '';
      if (!g.bank) { body.appendChild(h('p', 'soft', t.stChoose)); return; }
      var r = E.planImport(state, g.rows, g.bank);
      body.appendChild(h('p', 'soft', day(r.from) + ' – ' + day(r.to)));
      if (r.add.length) {
        body.appendChild(fact(t.stFound, String(r.add.length)));
        if (r.in) body.appendChild(fact('↓ ' + t.in, money(r.in, 'in')));
        if (r.out) body.appendChild(fact('↑ ' + t.out, money(r.out, 'out')));
      }
      if (r.already + r.match.length) body.appendChild(fact(t.stAlready, String(r.already + r.match.length)));
      if (r.fix.length) body.appendChild(fact(t.stFix, String(r.fix.length)));
      if (r.ask) body.appendChild(fact(t.stAsk, String(r.ask)));
      if (g.bad) body.appendChild(fact(t.stBad, String(g.bad)));
      if (g.checked) body.appendChild(h('p', 'state yes', [svg('good'), h('span', '', t.stOk)]));
      else if (g.off) body.appendChild(h('p', 'state no', [svg('warn'), h('span', '', t.stOff)]));
      if (!r.add.length && !r.match.length && !r.fix.length) { body.appendChild(h('p', '', t.stNone)); return; }
      body.appendChild(btn(t.stSave, 'go', function () {
        var before = JSON.stringify(state);
        E.applyImport(state, r);
        close(); commit(); window.scrollTo(0, 0);
        toast(t.stSaved + ' (' + r.add.length + ')', function () { state = E.readBackup(before); commit(); });
        if (waiting.length) nextStatement();
      }));
    }
    [h('h1', '', t.stTitle), h('p', '', t.stWhich), chips, body].forEach(function (n) { box.appendChild(n); });
    draw();
  }

  // Shows whether alerts are really arriving, and every bank alert that was not counted.
  function connection(box) {
    var t = T(), c = JSON.parse(phone.noteHealth());
    var line = function (ok, yes, no) { return h('p', 'state ' + (ok ? 'yes' : 'no'), [svg(ok ? 'good' : 'warn'), h('span', '', ok ? yes : no)]); };
    box.appendChild(h('h1', '', t.check));
    box.appendChild(line(c.on, t.checkOn, t.checkOff));
    if (!c.on) { box.appendChild(btn(t.noteOff, 'go', function () { close(); state.noteAsked = false; render(); window.scrollTo(0, 0); })); return; }
    box.appendChild(line(c.live, t.live + (c.seen ? ' · ' + clock(c.seen) : ''), t.notLive));
    if (!c.live) box.appendChild(btn(t.noteGo, 'go', function () { phone.askNotes(); }));
    box.appendChild(line(c.free, t.free, t.notFree));
    if (!c.free) { box.appendChild(btn(t.fixBattery, '', function () { phone.askBattery(); })); box.appendChild(h('p', 'soft', t.fixBatteryHow)); }
    box.appendChild(h('h2', '', t.heard));
    var apps = Object.keys(state.heard).map(function (k) { return state.heard[k]; }).sort(function (a, b) { return b.t - a.t; });
    if (!apps.length) box.appendChild(h('p', '', t.heardNone));
    apps.forEach(function (x) { box.appendChild(h('p', 'state yes', [svg('good'), h('span', '', x.s + ' · ' + t.lastAlert + ' ' + clock(x.t))])); });
    box.appendChild(h('p', 'soft', t.inAppOn));
    if (!state.skipped.length) return;
    box.appendChild(h('h2', '', t.skippedT));
    box.appendChild(h('p', 'soft', t.skippedHow));
    state.skipped.forEach(function (x, i) {
      box.appendChild(h('button', 'msg skipped', [h('strong', '', x.s + ' · ' + clock(x.t)), h('br'), x.b], function () { open(addSkipped, i); }));
    });
  }
  function clock(ms) { var d = new Date(ms); return (dayName(ms)) + ' ' + d.getHours() + ':' + ('0' + d.getMinutes()).slice(-2); }

  function addSkipped(box, i) {
    var t = T(), x = state.skipped[i], amount = input('amount', 'Rs', true), g = E.guessAmount(x.b);
    if (g) amount.value = String(g / 100);
    var put = function (d) { return function () { var a = amountOf(amount); if (a) saved(E.countSkipped(state, i, d, a)); }; };
    [h('h1', '', x.s), h('div', 'msg', x.b), h('p', '', t.howMuch), amount, h('div', 'row', [btn(t.yesOut, 'stop', put('out'), 'up'), btn(t.yesIn, 'go', put('in'), 'down')]), btn(t.f_wrong, '', function () { open(report, { src: x.s, app: x.p, body: x.b, read: 'not counted' }); })]
      .forEach(function (n) { box.appendChild(n); });
  }

  // ---------- plan ----------
  function plan(a) {
    var t = T(), now = Date.now();
    if (!state.plan) {
      a.appendChild(h('div', 'hero', [h('div', 'title', t.planTitle), h('p', 'dim', t.planPitch), h('button', 'goal', t.makePlan, function () { open(planForm); })]));
      return;
    }
    var v = E.planView(state, now), change = btn(t.editPlan, '', function () { open(planForm); });
    if (v.short) { a.appendChild(h('div', 'card ask bad', [h('div', 'head', [svg('warn'), h('span', '', t.short)]), money(v.short, 'big'), change])); return; }

    var good = !v.worst, tip = good ? (v.tight ? t.tipTight : t.tipOk) : fill(v.worst.state === 'over' ? t.tipOver : t.tipFast, { c: t.c[v.worst.c] }).join('');
    a.appendChild(h('div', 'hero', [h('div', 'dim', v.safe >= 0 ? t.safe : t.over), money(Math.abs(v.safe), 'huge' + (v.safe < 0 ? ' over' : '')),
      h('div', 'dim', v.daysLeft + ' ' + t.daysLeft), h('div', 'tip' + (good ? '' : ' warn'), [svg(good ? 'good' : 'warn'), h('span', '', tip)])]));
    if (v.newIncome) a.appendChild(h('div', 'card', [h('p', '', t.newIncome), money(v.newIncome, 'big'),
      btn(t.use, 'go', function () { state.plan.income = v.newIncome; E.setPlan(state, state.plan, now); commit(); })]));

    var row = function (r) {
      var fill = h('i'), note;
      fill.style.width = Math.min(100, r.target ? Math.round(100 * r.spent / r.target) : 100) + '%';
      if (r.left < 0) note = [t.overBy + ' ', money(-r.left)];
      else if (r.fixed) note = r.left ? [t.toPay + ' ', money(r.left)] : [t.paid];
      else note = [money(r.left), ' ' + t.left + ' · ', money(r.perDay), ' ' + t.aDay];
      return h('button', 'item', [badge(r.c), h('div', 'name', [h('div', 'row', [h('span', '', t.c[r.c]), money(r.target)]), h('div', 'bar ' + r.state, fill), h('div', 'soft', note)])],
        function () { open(ownAmount, r); });
    };
    [['daily', false], ['must', true]].forEach(function (g) {
      var rows = v.rows.filter(function (r) { return r.fixed === g[1]; });
      if (rows.length) { a.appendChild(h('h2', '', t[g[0]])); a.appendChild(h('div', 'card list', rows.map(row))); }
    });
    a.appendChild(h('div', 'card note', [h('span', 'icon k-salary', svg('save')), h('div', 'name', [h('div', 'row', [h('span', '', t.keep), money(v.save, 'in')]), h('p', 'soft wrap', t.keepTip)])]));
    a.appendChild(change);
  }

  function planForm(box) {
    var t = T(), now = Date.now(), p = state.plan, g = E.guess(state, now), used = false;
    var val = function (c) { if (p) return p.fixed[c] || 0; if (g.cats[c]) used = true; return g.cats[c] || 0; };
    var line = function (icon, label, paisa) {
      var n = input('small', label, true);
      n.placeholder = '0';
      if (paisa) n.value = String(paisa / 100);
      return { n: n, row: h('label', 'line', [badge(icon), h('span', 'name', label), n]) };
    };
    if (!p && g.income) used = true;
    var income = input('amount', 'Rs', true), people = line('family', t.people, 0);
    if (p || g.income) income.value = String((p ? p.income : g.income) / 100);
    people.n.inputMode = 'numeric'; people.n.maxLength = 2; people.n.value = String(p ? p.people : 1);
    var f = { home: line('home', t.rent, val('home')), bills: line('bills', t.billsM, val('bills')), school: line('school', t.schoolM, val('school')), committee: line('committee', t.committeeM, val('committee')) };
    var go = btn(t.makePlan, 'go', function () {
      var inc = amountOf(income), fixed = {}, ok = !!inc;
      Object.keys(f).forEach(function (c) {
        if (!f[c].n.value.trim() || /^[0۰٠]+$/.test(f[c].n.value.trim())) { fixed[c] = 0; f[c].n.classList.remove('bad'); return; }
        fixed[c] = amountOf(f[c].n);
        if (!fixed[c]) ok = false;
      });
      var heads = Math.floor(amountOf(people.n) / 100);
      if (!ok || !heads) return;
      // A must-pay amount typed here replaces any older one set by hand.
      var own = {};
      if (p) E.FLEX.forEach(function (c) { if (p.own[c]) own[c] = p.own[c]; });
      E.setPlan(state, { income: inc, people: heads, fixed: fixed, own: own }, now);
      tab = 'plan'; close(); commit(); window.scrollTo(0, 0);
    });
    [h('h1', '', t.planTitle), used ? h('p', 'soft', t.guessed) : null, h('p', '', t.income), income, h('p', 'soft', t.incomeTip), people.row, f.home.row, f.bills.row, f.school.row, f.committee.row, go]
      .forEach(function (n) { if (n) box.appendChild(n); });
  }

  function ownAmount(box, r) {
    var t = T(), amount = input('amount', 'Rs', true), p = state.plan;
    amount.value = String(r.target / 100);
    var set = function (v) {
      if (r.fixed) p.fixed[r.c] = v; else if (v) p.own[r.c] = v; else delete p.own[r.c];
      E.setPlan(state, p, Date.now()); close(); commit(); toast(t.saved);
    };
    [h('h1', '', t.c[r.c]), h('p', '', t.ownAmount + ' (' + t.perMonth + ')'), amount, btn(t.save, 'go', function () { var v = amountOf(amount); if (v) set(v); }),
      !r.fixed && p.own[r.c] ? btn(t.auto, '', function () { set(0); }) : null].forEach(function (n) { if (n) box.appendChild(n); });
  }

  // ---------- coming up: bills and committees ----------
  var D = window.Dues, VERSION = 16, wantRemind = false;
  function dueWords(days) { var t = T(); return days === 0 ? t.b_today : days === 1 ? t.b_tomorrow : days === -1 ? t.b_late1 : fill(days < 0 ? t.b_late : t.b_in, { n: Math.abs(days) }).join(''); }
  function pushAll(box, list) { list.forEach(function (n) { if (n) box.appendChild(n); }); }
  function digits(field) { return +(E.latin(field.value).replace(/\D/g, '') || 0); }
  function dateField(label, ms) {
    var n = h('input', 'field small date'), d = new Date(ms), p2 = function (x) { return ('0' + x).slice(-2); };
    n.type = 'date'; n.setAttribute('aria-label', label); n.value = d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
    n.read = function () { var m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(n.value); n.classList.toggle('bad', !m); return m ? new Date(+m[1], m[2] - 1, +m[3]) : null; };
    n.row = h('label', 'line', [h('span', 'name wrap', label), n]);
    return n;
  }
  function chips(list, on, tap) {                             // list: [[value, words]]
    var box = h('div', 'chips wrap', list.map(function (o) {
      return h('button', o[0] === on ? 'on' : '', o[1], function (e) { [].forEach.call(box.children, function (c) { c.className = c === e.currentTarget ? 'on' : ''; }); tap(o[0]); });
    }));
    return box;
  }
  function find(list, id) { return list.filter(function (x) { return x.id === id; })[0]; }
  function turnDate(ms) { var d = new Date(ms); return d.getDate() + ' ' + T().months[d.getMonth()]; }

  function comingCard(a, most) {
    var t = T(), list = D.coming(state, Date.now());
    if (list.length) {
      a.appendChild(h('h2', '', t.b_coming));
      a.appendChild(h('div', 'card list', list.slice(0, most).map(function (o) {
        var name = o.k === 'zakat' ? t.zakat : o.k === 'turn' ? fill(t.m_your, { d: turnDate(o.due) }).join('') : o.name;
        return h('button', 'item', [badge(o.icon), h('div', 'name', [h('div', '', name), h('div', o.days < 0 ? 'late' : 'soft', (o.k === 'turn' ? o.name + ' · ' : '') + (o.k === 'turn' && o.days < 0 ? turnDate(o.due) : dueWords(o.days)))]), o.a ? money(o.a, o.k === 'turn' ? 'in' : '') : null], function () {
          if (o.k === 'zakat') { tab = 'zakat'; render(); window.scrollTo(0, 0); } else if (o.k === 'bill') open(billView, find(state.bills, o.id)); else open(comSheet, find(state.coms, o.id));
        });
      })));
    }
    remindCard(a);
  }
  function remindCard(a) {
    var t = T(), on = state.remind === 1;
    if (!state.bills.length && !state.coms.length) return;
    if (on && !phone.canRemind()) a.appendChild(h('div', 'card', [h('div', 'aimhead', [h('span', 'icon', svg('warn')), h('div', 'name', h('div', 'wrap', t.w_blocked))]),
      h('div', 'row', [btn(t.noteGo, 'go', function () { phone.warnSettings(); }), btn(t.noteLater, '', function () { state.remind = 2; commit(); })])]));
    else if (!state.remind) a.appendChild(h('div', 'card', [h('div', 'aimhead', [h('span', 'icon', svg('bell')), h('div', 'name', [h('div', 'wrap', t.r_ask), h('div', 'soft wrap', t.r_askHow)])]),
      h('div', 'row', [btn(t.r_yes, 'go', askRemind), btn(t.noteLater, '', function () { state.remind = 2; commit(); })])]));
  }
  function askRemind() { wantRemind = true; phone.askWarn(); }
  function backupCard(a) {
    var t = T(), at = D.backupDue(state, Date.now());
    if (!at || at > Date.now()) return;
    a.appendChild(h('div', 'card', [h('div', 'aimhead', [h('span', 'icon', svg('save')), h('div', 'name', [h('div', 'wrap', t.k_title), h('div', 'soft wrap', t.k_how)])]),
      h('div', 'row', [btn(t.k_go, 'go', backup), btn(t.noteLater, '', function () { state.saveAsk = Date.now(); commit(); })])]));
  }
  function backup() { phone.exportFile(JSON.stringify(state)); }

  function dueLists(a) {
    var t = T(), now = Date.now(), again = D.repeats(state, now);
    a.appendChild(h('h2', '', t.b_title));
    if (state.bills.length) a.appendChild(h('div', 'card list', D.billViews(state, now).map(function (v) {
      return h('button', 'item', [badge(v.b.cat), h('div', 'name', [h('div', '', v.b.name), h('div', v.days < 0 ? 'late' : 'soft', v.due ? turnDate(v.due) + ' · ' + dueWords(v.days) : t.paid)]), v.b.a ? money(v.b.a) : null], function () { open(billView, v.b); });
    })));
    else if (!again.length) a.appendChild(h('div', 'card soft', t.b_none));
    if (again.length) a.appendChild(h('div', 'card', [h('p', '', t.b_found)].concat(again.map(function (o) {
      return h('div', 'item', [badge(o.cat), h('div', 'name', [h('div', '', o.name), o.a ? h('div', 'soft', money(o.a)) : null]), h('button', 'pill', '+', function () { open(billForm, { found: o }); }), iconBtn('close', t.b_no, function () { state.noBill['$' + o.key] = 1; commit(); })]);
    }))));
    if (state.bills.length < D.MAX_BILLS) a.appendChild(btn(t.b_add, 'line-btn', function () { open(billForm, {}); }));
    a.appendChild(h('h2', '', t.m_title));
    if (state.coms.length) a.appendChild(h('div', 'card list', D.comViews(state, now).map(function (v) {
      return h('button', 'item', [badge('committee'), h('div', 'name', [h('div', '', v.c.name), h('div', v.late ? 'late' : 'soft', v.over ? t.m_over : v.late ? fill(t.m_late, { n: v.late }) : fill(t.m_paidOf, { a: v.paid, b: v.c.n }))]), money(v.pot)], function () { open(comSheet, v.c); });
    })));
    else a.appendChild(h('div', 'card soft', t.m_none));
    if (state.coms.length < D.MAX_COMS) a.appendChild(btn(t.m_add, 'line-btn', function () { open(comForm); }));
    a.appendChild(btn(t.m_ask, 'line-btn', function () { open(comRules); }));
  }

  function billForm(box, o) {
    var t = T(), b = o.b, f = o.found, now = Date.now(), v = b && D.billViews(state, now).filter(function (x) { return x.b === b; })[0];
    var name = input('', t.b_name), amount = input('amount', 'Rs', true), cat = b ? b.cat : f ? f.cat : 'bills', every = b ? b.every : 1;
    var start = v && v.due ? v.due : D.dateIn(D.monthNo(now) + (f && f.day < new Date(now).getDate() ? 1 : 0), f ? f.day : new Date(now).getDate()), day = dateField(t.b_next, start);
    name.maxLength = 40; name.value = b ? b.name : f ? f.name : '';
    if ((b || f || {}).a) amount.value = String((b || f).a / 100);
    if (!name.value) name.setAttribute('data-focus', '');
    pushAll(box, [h('h1', '', b ? t.b_edit : t.b_add), name, h('p', '', t.b_cat),
      chips(['bills', 'home', 'school', 'load', 'health', 'fun', 'other'].map(function (c) { return [c, t.c[c]]; }), cat, function (c) { cat = c; }),
      h('p', '', t.b_amount), amount, h('p', 'soft', t.b_varies), day.row, h('p', '', t.b_every),
      chips(D.EVERY.map(function (n) { return [n, t.b_ev[n]]; }), every, function (n) { every = n; }),
      btn(t.save, 'go', function () {
        var d = day.read(), a = amount.value.trim() ? amountOf(amount) : 0;
        name.classList.toggle('bad', !name.value.trim());
        if (!name.value.trim()) { name.focus(); return; }
        if (amount.value.trim() && !a) return;
        if (!d) { toast(t.b_date); return; }
        if (b) {
          b.name = name.value.trim(); b.cat = cat; b.a = a;
          if (d.getTime() !== start) { b.day = d.getDate(); b.t = Math.min(b.t, d.getTime()); }        // left alone, a 31st shown as the 30th stays the 31st
          if (d.getTime() !== start || b.every !== every) { b.every = every; b.from = D.monthNo(d.getTime()); }
        } else {
          b = D.addBill(state, { name: name.value, cat: cat, a: a, day: d.getDate(), every: every, from: D.monthNo(d.getTime()), key: f ? f.key : Habits.vendor(name.value).toLowerCase() }, now);
          b.t = Math.min(b.t, d.getTime());
        }
        close(); commit(); toast(t.saved);
      })]);
  }

  function billView(box, b) {
    var t = T(), v = D.billViews(state, Date.now()).filter(function (x) { return x.b === b; })[0], amount = input('amount', 'Rs', true), pick = accountPick('out');
    if (b.a) amount.value = String(b.a / 100);
    var done = function (pay) { return function () {
      var a = pay ? amountOf(amount) : 0, x;
      if (pay && !a) return;
      x = D.payBill(state, b, v.m, pay ? { a: a, from: pick.k } : null);
      close(); commit(); toast(t.saved, function () { delete b.done[v.m]; if (x) E.remove(state, x.id); commit(); });
    }; };
    pushAll(box, [h('h1', '', b.name), h('div', 'source', [badge(b.cat), h('div', 'name', [h('div', '', v.due ? turnDate(v.due) : t.paid), h('div', v.days < 0 ? 'late' : 'soft', v.due ? dueWords(v.days) : '')])]),
      h('p', 'soft', t.b_ev[b.every])]);
    if (v.due) pushAll(box, [h('p', '', t.howMuch), amount, pick.n, btn(t.b_pay, 'go', done(true), 'good'), btn(t.b_ticked, '', done(false))]);
    pushAll(box, [h('p', 'soft', t.b_auto), btn(t.b_edit, '', function () { open(billForm, { b: b }); }), btn(t.b_del, '', function () {
      var at = state.bills.indexOf(b);
      state.bills.splice(at, 1); close(); commit(); toast(t.deleted, function () { state.bills.splice(at, 0, b); commit(); });
    })]);
  }

  // ---------- committees ----------
  function comRules(box) {
    var t = T();
    pushAll(box, [h('h1', '', t.m_ask), h('div', 'tip', [svg('good'), h('span', '', t.m_yes)]), h('p', 'para', t.m_why), h('h2', '', t.m_ifT)]);
    box.appendChild(h('ol', 'rules', t.m_if.map(function (s) { return h('li', '', s); })));
    pushAll(box, [h('p', 'para', t.m_zakat), h('div', 'tip warn', [svg('ask'), h('span', '', t.m_scholar)]), h('p', 'soft', t.m_src)]);
  }
  function check(label, on) {
    var n = h('button', 'item check', [h('span', 'tick' + (on ? ' on' : ''), svg('good')), h('div', 'name wrap', label)], function () { n.on = !n.on; n.firstChild.className = 'tick' + (n.on ? ' on' : ''); n.setAttribute('aria-pressed', String(n.on)); });
    n.on = !!on; n.setAttribute('aria-pressed', String(n.on));
    return n;
  }
  function comForm(box) {
    var t = T(), name = input('', t.m_name), amount = input('amount', 'Rs', true), n = input('small', t.m_n, true), mine = input('small', t.m_mine, true), day = dateField(t.m_from, Date.now()), runs = check(t.m_runs), sum = h('p', 'soft');
    name.maxLength = 40; name.setAttribute('data-focus', ''); n.maxLength = mine.maxLength = 2; n.inputMode = mine.inputMode = 'numeric';
    var draw = function () { var a = E.toPaisa(E.latin(amount.value)) || 0, k = digits(n); sum.textContent = ''; if (a && k > 1) [].concat(fill(t.m_equal, { a: money(a * k) })).forEach(function (p) { sum.appendChild(typeof p === 'string' ? document.createTextNode(p) : p.cloneNode(true)); }); };
    amount.oninput = n.oninput = draw;
    pushAll(box, [h('h1', '', t.m_add), name, h('p', '', t.m_amount), amount, h('label', 'line', [h('span', 'name wrap', t.m_n), n]), sum, day.row, h('label', 'line', [h('span', 'name wrap', t.m_mine), mine]), runs,
      btn(t.save, 'go', function () {
        var a, k = digits(n), m = digits(mine), d = day.read();
        name.classList.toggle('bad', !name.value.trim());
        if (!name.value.trim()) { name.focus(); return; }
        a = amountOf(amount);
        if (!a) return;
        n.classList.toggle('bad', k < 2 || k > 60);
        if (k < 2 || k > 60) { n.focus(); toast(t.m_min); return; }
        mine.classList.toggle('bad', m > k);
        if (m > k) { mine.focus(); return; }
        if (!d) { toast(t.b_date); return; }
        var c = D.addCom(state, { name: name.value, a: a, n: k, from: D.monthNo(d.getTime()), day: d.getDate(), mine: m, runs: runs.on }, Date.now());
        commit();
        open(c.runs ? comNames : comSheet, c); toast(t.saved);
      }), btn(t.m_ask, '', function () { open(comRules); })]);
  }
  function comNames(box, c) {
    var t = T(), list = c.names.map(function (s, i) { var n = input('', fill(t.m_place, { n: i + 1 }).join('')); n.maxLength = 40; n.value = s; return n; });
    pushAll(box, [h('h1', '', t.m_names), h('p', 'soft', t.m_namesHow)].concat(list.map(function (n, i) { return h('label', 'line', [h('b', 'num', String(i + 1)), n]); }), [btn(t.save, 'go', function () { list.forEach(function (n, i) { c.names[i] = n.value.trim(); }); commit(); open(comSheet, c); })]));
  }
  function place(c, i) { return c.names[i - 1] ? h('bdi', '', c.names[i - 1]) : fill(T().m_place, { n: i }).join(''); }
  function placeName(c, i) { return c.names[i - 1] || fill(T().m_place, { n: i }).join(''); }

  function comSheet(box, c) {
    var t = T(), now = Date.now(), v = D.comViews(state, now).filter(function (x) { return x.c === c; })[0], again = function () { commit(); open(comSheet, c); };
    pushAll(box, [h('h1', '', c.name), h('div', 'source', [badge('committee'), h('div', 'name', [h('div', '', fill(t.m_pot, { a: money(v.pot) })), h('div', 'soft', [v.turn ? fill(t.m_turnOf, { a: v.turn, b: c.n }).join('') + ' · ' : '', money(c.a), ' ' + t.perMonth])])]),
      progress(v.paid, c.n), h('p', 'soft', fill(t.m_paidOf, { a: v.paid, b: c.n })), v.late ? h('p', 'late', fill(t.m_late, { n: v.late })) : null,
      v.over ? h('div', 'tip', [svg('good'), h('span', '', t.m_over)]) : null,
      h('p', '', c.mine ? (c.given[c.mine] ? t.m_got : fill(t.m_your, { d: longDay(v.mineDate) })) : t.m_noTurn),
      v.next ? btn([fill(t.m_payFor, { d: turnDate(v.due) }).join('') + ' ', money(c.a)], 'go', function () { open(comPay, c); }, 'up') : null,
      c.mine && !c.given[c.mine] && D.daysTo(v.mineDate, now) <= 7 ? btn(t.m_receive, 'zak', function () { open(comGot, c); }, 'down') : null,
      !c.mine ? btn(t.m_setMine, '', function () { open(comMine, c); }) : null]);
    if (c.runs && !v.over) {
      var got = c.paid[v.show] || {};
      box.appendChild(h('h2', '', fill(t.m_collect, { d: turnDate(D.comDate(c, v.show)) })));
      pushAll(box, [h('p', '', fill(t.m_goes, { s: place(c, v.show) })), progress(v.collected, c.n), h('p', 'soft', fill(t.m_from2, { a: v.collected, b: c.n }))]);
      box.appendChild(h('div', '', c.names.map(function (s, i) {
        var yes = !!got[i], mark = h('button', 'item check', [h('span', 'tick' + (yes ? ' on' : ''), svg('good')), h('div', 'name', place(c, i + 1))], function () { D.tick(c, v.show, i, !yes); again(); });
        mark.setAttribute('aria-pressed', String(yes));
        return h('div', 'row', [mark, !yes && s && i + 1 !== c.mine ? iconBtn('send', t.u_remind, function () { open(message, { who: s, texts: [D.say(t.u_com, { s: s, c: c.name, a: E.format(c.a) })] }); }) : null]);
      })));
      pushAll(box, [btn(fill(t.m_give, { s: place(c, v.show) }), 'zak', function () { if (v.show === c.mine) open(comGot, c); else { c.given[v.show] = 1; again(); } }), btn(t.m_names, '', function () { open(comNames, c); }),
        btn(t.m_draw, '', function () { D.draw(c, dice); again(); toast(t.m_drawn); }), h('p', 'soft', t.m_drawHow)]);
    }
    box.appendChild(h('h2', '', t.m_turns));
    box.appendChild(h('div', '', c.names.map(function (s, i) { return h('div', 'row fact' + (i + 1 === c.mine ? ' mine' : ''), [h('span', '', [String(i + 1) + '. ', c.names[i] ? h('bdi', '', c.names[i]) : i + 1 === c.mine ? t.m_you : '']), h('span', c.given[i + 1] ? 'in' : 'soft', longDay(D.comDate(c, i + 1)))]); })));
    pushAll(box, [c.runs ? btn(t.m_share, '', function () { phone.share(c.name + '\n' + c.names.map(function (s, i) { return (i + 1) + '. ' + placeName(c, i + 1) + ': ' + longDay(D.comDate(c, i + 1)); }).join('\n')); }, 'send') : null,
      h('p', 'soft', c.runs ? t.m_others : t.m_receiveHow), btn(t.m_ask, '', function () { open(comRules); }), btn(t.m_del, '', function () {
        var at = state.coms.indexOf(c);
        state.coms.splice(at, 1); close(); commit(); toast(t.deleted, function () { state.coms.splice(at, 0, c); commit(); });
      })]);
  }
  // A fair draw: the phone's own random numbers, with no turn more likely than another.
  function dice(n) { var a = new Uint32Array(1), top = Math.floor(4294967296 / n) * n; do window.crypto.getRandomValues(a); while (a[0] >= top); return a[0] % n; }
  function comMine(box, c) {
    var t = T(), n = input('amount', '1 - ' + c.n, true);
    n.maxLength = 2; n.setAttribute('data-focus', '');
    pushAll(box, [h('h1', '', t.m_setMine), n, btn(t.save, 'go', function () { var k = digits(n); n.classList.toggle('bad', !k || k > c.n); if (k && k <= c.n) { c.mine = k; commit(); open(comSheet, c); } })]);
  }
  function comPay(box, c) {
    var t = T(), v = D.comViews(state, Date.now()).filter(function (x) { return x.c === c; })[0], pick = accountPick('out');
    var done = function (pay) { return function () {
      var x = D.payCom(state, c, v.next, pay ? { from: pick.k } : null), turn = v.next;
      commit(); open(comSheet, c); toast(t.saved, function () { delete c.me[turn]; if (c.runs && c.mine) D.tick(c, turn, c.mine - 1, false); if (x) E.remove(state, x.id); commit(); if (sheet === comSheet) open(comSheet, c); });
    }; };
    pushAll(box, [h('h1', '', fill(t.m_payFor, { d: turnDate(v.due) }).join('')), money(c.a, 'big'), pick.n, btn(t.b_pay, 'go', done(true), 'good'), btn(t.b_ticked, '', done(false))]);
  }
  function comGot(box, c) {
    var t = T(), pick = accountPick('in');
    var done = function (pay) { return function () {
      var x = D.gotCom(state, c, pay ? { from: pick.k } : null);
      commit(); open(comSheet, c); toast(t.saved, function () { delete c.given[c.mine]; if (x) E.remove(state, x.id); commit(); if (sheet === comSheet) open(comSheet, c); });
    }; };
    pushAll(box, [h('h1', '', t.m_receive), money(c.a * c.n, 'big in'), pick.n, btn(t.save, 'go', done(true), 'down'), btn(t.b_ticked, '', done(false)), h('p', 'soft', t.m_receiveHow)]);
  }

  // ---------- messages to other people ----------
  // The person picks the app and the contact; Hisaab only hands over the words.
  function message(box, o) {
    var t = T(), text = h('textarea', 'field words');
    text.rows = 6; text.maxLength = 1000; text.dir = 'auto'; text.value = o.texts[0]; text.setAttribute('aria-label', t.u_remind);
    pushAll(box, [h('h1', '', t.u_remind), h('p', 'soft', t.u_remindHow), o.texts.length > 1 ? chips(o.texts.map(function (s, i) { return [i, t.u_tone[i]]; }), 0, function (i) { text.value = o.texts[i]; }) : null, text,
      btn(t.u_send, 'go', function () { if (text.value.trim()) phone.share(text.value.trim()); }, 'send')]);
  }
  function person(box, who) {
    var t = T(), p = E.people(state).filter(function (x) { return x.who.toLowerCase() === who.toLowerCase(); })[0];
    var list = state.tx.filter(function (x) { return x.kind === 'udhaar' && x.who.toLowerCase() === who.toLowerCase(); }).sort(function (a, b) { return b.t - a.t; });
    pushAll(box, [h('h1', '', p.who), money(Math.abs(p.bal), 'big ' + (p.bal > 0 ? 'in' : p.bal < 0 ? 'out' : '')), h('p', 'soft', (p.bal > 0 ? t.owesMe : p.bal < 0 ? t.iOwe : t.clear) + ' · ' + fill(t.u_since, { d: dayName(p.t) }).join('')),
      p.bal > 0 ? btn(t.u_remind, 'go', function () { open(message, { texts: t.u_msg.map(function (m) { return D.say(m, { s: p.who, a: E.format(p.bal) }); }) }); }, 'send') : null,
      h('div', 'row', [btn(t.gave, 'stop', function () { open(addUdhaar, { d: 'out', who: p.who }); }, 'up'), btn(t.got, p.bal > 0 ? '' : 'go', function () { open(addUdhaar, { d: 'in', who: p.who }); }, 'down')]),
      h('h2', '', t.recent), h('div', '', list.slice(0, 40).map(function (x) { var n = entry(x); n.querySelector('.name').appendChild(h('div', 'soft', dayName(x.t))); return n; }))]);
  }

  // ---------- splitting one payment ----------
  function partNames(x) { return x.parts.map(function (p) { return T().c[p.cat]; }).join(' + '); }
  function splitForm(box, id) {
    var t = T(), x = E.find(state, id), first = x.parts ? x.parts[0] : { a: x.a, cat: x.cat }, amount = input('amount', 'Rs', true);
    amount.setAttribute('data-focus', '');
    pushAll(box, [h('h1', '', t.p_split), h('p', 'soft', t.p_splitHow), h('div', 'row fact', [h('span', '', t.c[first.cat]), money(first.a)]), amount,
      tiles(E.OUT_CATS.filter(function (c) { return c !== first.cat; }), '', function (c) {
        var a = amountOf(amount);
        if (!a) return;
        if (a >= first.a) { amount.classList.add('bad'); toast(fill(t.p_most, { a: '\u2068' + E.format(first.a) + '\u2069' }).join('')); return; }
        if (E.split(state, id, a, c)) { commit(); open(edit, id); toast(t.saved); }
      })]);
  }

  // ---------- a message that was read wrong ----------
  function original(x) {
    if (x.body) return x.body;
    if (x.app || x.src === 'hand' || x.src === 'file' || !phone.hasSms()) return '';
    var got = JSON.parse(phone.readSms(String(x.t - 1))).filter(function (m) { return m.t === x.t && m.s === x.src; })[0];
    return got ? got.b : '';
  }
  // o: {src, app, body, read: what Hisaab made of it}
  function report(box, o) {
    var t = T(), kind = 0, text = h('textarea', 'field words');
    text.rows = 6; text.dir = 'auto'; text.value = D.redact(o.body); text.setAttribute('aria-label', t.f_msg);
    // Hidden as it is typed or pasted, and once more when it is sent.
    text.oninput = function () { var v = D.redact(text.value); if (v !== text.value) text.value = v; };
    pushAll(box, [h('h1', '', t.f_title), chips(t.f_kinds.map(function (s, i) { return [i, s]; }), 0, function (i) { kind = i; }), h('p', '', t.f_msg), o.body ? null : h('p', 'soft', t.f_paste), text, h('p', 'soft', t.f_how),
      btn(t.f_send, 'go', function () {
        phone.share(['Hisaab ' + VERSION + ': read wrong', 'Wrong: ' + STRINGS.en.f_kinds[kind], 'From: ' + (o.app ? 'app ' + o.app : E.isPersonal(o.src) ? 'a personal number' : 'SMS ' + o.src), 'Hisaab read: ' + o.read, 'Message: ' + D.redact(text.value)].join('\n'));
      }, 'send')]);
  }
  function reportEntry(x) { return { src: x.src, app: x.app, body: original(x), read: (x.d === 'in' ? 'incoming ' : 'outgoing ') + D.redact(E.format(x.a)) + ', ' + x.kind + ', ' + (x.who ? 'a name' : 'no name') + ', ' + x.cat }; }

  // ---------- reading aloud ----------
  function rupees(p) { return String(Math.round(Math.abs(p) / 100)); }
  function sayTotals() {
    var t = T(), now = Date.now(), p = state.plan && !state.plan.short ? E.planView(state, now) : null, s = [D.say(t.v_spent, { a: rupees(E.month(state, now).out) })];
    if (p) s.push(D.say(p.safe >= 0 ? t.v_safe : t.v_over, { a: rupees(p.safe) }));
    D.coming(state, now, 3).slice(0, 2).forEach(function (o) { if (o.k !== 'turn') s.push(D.say(t.v_due, { s: o.k === 'zakat' ? t.zakat : o.name, d: dueWords(o.days) })); });
    phone.speak(s.join(' '), state.lang);
  }

  // ---------- app lock ----------
  // keys: a number pad on the page, so no keyboard app sees the PIN. done(pin) returns words to show, or nothing.
  function pinPad(done) {
    var typed = '', dots = h('div', 'dots'), say = h('p', 'pinsay'), box = h('div', 'pin');
    say.setAttribute('role', 'alert');
    function draw() { dots.textContent = ''; for (var i = 0; i < 4; i++) dots.appendChild(h('i', i < typed.length ? 'on' : '')); }
    function press(k) { return function () {
      if (k === '<') typed = typed.slice(0, -1); else if (typed.length < 4) typed += k;
      say.textContent = ''; draw();
      if (typed.length === 4) { var pin = typed; typed = ''; setTimeout(function () { var words = done(pin); draw(); say.textContent = words || ''; }, 60); }
    }; }
    draw();
    box.appendChild(dots); box.appendChild(say);
    var keys = h('div', 'keys', ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '<'].map(function (k) { var n = k ? h('button', '', k === '<' ? '⌫' : k, press(k)) : h('span'); if (k === '<') n.setAttribute('aria-label', STRINGS.en.l_erase); return n; }));
    box.appendChild(keys);
    return box;
  }
  // tryPin gives 0 when right, -1 when wrong, or the seconds to wait.
  function pinWords(r, t) { return r > 0 ? D.say(t.l_wait, { n: r }) : r < 0 ? t.l_wrong : ''; }
  var lockShown = false;
  function lockScreen() {
    var a = $('lock');
    closeStory(); close(); $('toast').className = ''; $('app').textContent = '';
    if (lockShown) return;
    lockShown = true;
    // The language is inside the locked record, so this screen shows both.
    var u = STRINGS.ur, e = STRINGS.en;
    a.textContent = '';
    a.appendChild(h('div', 'lockbox', [h('div', 'icon', svg('lock')), h('div', 'huge', 'حساب'), h('div', 'soft', 'Hisaab · PIN'), pinPad(function (pin) {
      var r = phone.tryPin(pin);
      if (!r) { opened(); return ''; }
      return pinWords(r, e) + ' · ' + pinWords(r, u);
    }), phone.fingerOn() ? btn('Fingerprint · انگلی کا نشان', 'go', function () { phone.askFinger(); }, 'finger') : null, btn('Forgot PIN? · پن بھول گئے؟', '', function () { phone.resetPin(); })]));
    a.className = 'open';
    if (phone.fingerOn()) phone.askFinger();
  }
  function opened() {
    lockShown = false; $('lock').className = ''; $('lock').textContent = '';
    if (!state) boot(); else render();
    window.App.resume();
  }
  function lockForm(box) {
    var t = T(), on = phone.hasLock();
    pushAll(box, [h('h1', '', t.l_title), h('p', '', t.l_how)]);
    if (on) pushAll(box, [h('p', 'state yes', [svg('good'), h('span', '', t.l_on)]),
      phone.canFinger() ? check(t.l_finger, phone.fingerOn()) : null, phone.canFinger() ? h('p', 'soft', t.l_fingerHow) : null,
      btn(t.l_change, '', function () { open(pinAsk, function () { open(pinSet); }); }), btn(t.l_offT, '', function () { open(pinAsk, function () { phone.clearPin(); save(); open(lockForm); toast(T().l_off); }); })]);
    else box.appendChild(btn(t.l_set, 'go', function () { open(pinSet); }, 'lock'));
    var f = box.querySelector('.check');
    if (f) f.addEventListener('click', function () { phone.setFinger(f.on); });
    pushAll(box, [h('p', 'soft', t.l_forgotHow), h('p', 'soft', t.l_note)]);
  }
  function pinSet(box) {
    var t = T(), first = '', head = h('h1', '', t.l_set);
    pushAll(box, [head, pinPad(function (pin) {
      if (!first) { first = pin; head.textContent = t.l_again; return ''; }
      if (first !== pin) { first = ''; head.textContent = t.l_set; return t.l_diff; }
      phone.setPin(pin); save(); open(lockForm); toast(t.l_ready); return '';
    }), h('p', 'soft', t.l_forgotHow)]);
  }
  function pinAsk(box, next) {
    var t = T();
    pushAll(box, [h('h1', '', t.l_now), pinPad(function (pin) { var r = phone.tryPin(pin); if (r) return pinWords(r, t); next(); return ''; })]);
  }

  // ---------- savings goals ----------
  var G = window.Savings, AIM_ICON = { trip: 'travel', study: 'school', hajj: 'star', wedding: 'family', house: 'home', ride: 'travel', safety: 'save', other: 'save' };
  var AIM_TONE = { trip: 'travel', study: 'school', hajj: 'zakat', wedding: 'shop', house: 'home', ride: 'load', safety: 'cash', other: 'cash' };
  function aimBadge(g) { return h('span', 'icon k-' + AIM_TONE[g.kind], svg(AIM_ICON[g.kind])); }
  function acc(k) { return { k: k, name: k === 'cash' ? '' : E.nameOf(state, k) }; }
  function accLabel(k) { return k === 'cash' ? T().cashName : E.nameOf(state, k); }
  // One bar for the goal, with a different colour for each account. The list below the bar uses the same colours.
  var SHARES = ['travel', 'shop', 'bills', 'cash', 'load', 'food', 'school'];
  function shareTone(i) { return 'k-' + SHARES[i % SHARES.length]; }
  function shareBar(v) {
    return h('div', 'share', v.list.filter(function (x) { return x.a > 0; }).map(function (x, at) {
      var i = h('i', shareTone(at)); i.style.width = 100 * x.a / Math.max(v.g.target, v.saved) + '%'; return i;
    }));
  }
  function aimLine(v) {
    var t = T();
    return v.full ? t.a_full : v.late ? t.a_late : v.more ? fill(t.a_more, { a: money(v.more) }) : v.need ? t.a_done : v.ready ? fill(t.a_ready, { d: monthYear(v.ready) }) : fill(t.a_left, { a: money(v.left) });
  }
  function monthYear(ms) { var d = new Date(ms); return T().months[d.getMonth()] + ' ' + d.getFullYear(); }
  function aimRow(v) {
    return h('button', 'item sv', [aimBadge(v.g), h('div', 'name', [h('div', 'row', [h('span', 'cut', v.g.name), h('span', 'pc', v.pc + '%')]), shareBar(v), h('div', 'soft wrap', fill(T().a_of, { a: money(v.saved), b: money(v.g.target) })), h('div', (v.late || v.short.length ? 'late' : 'soft') + ' wrap', v.short.length ? T().a_low : aimLine(v))])], function () { open(aimView, v.g); });
  }
  function aimList(a) {
    var t = T(), list = G.views(state, Date.now()), m = G.month(state, Date.now()), done = state.aims.filter(function (g) { return g.done; });
    a.appendChild(h('h2', '', t.a_title));
    if (list.length) a.appendChild(h('div', 'card list', list.map(aimRow)));
    else a.appendChild(h('div', 'card soft', t.a_none));
    if (m.need && state.plan && !state.plan.short) a.appendChild(h('p', state.plan.save >= m.need ? 'soft' : 'late', fill(state.plan.save >= m.need ? t.a_fits : t.a_tight, { a: money(m.need), b: money(state.plan.save) })));
    if (list.length < G.MAX) a.appendChild(btn(t.a_add, 'line-btn', function () { open(aimForm); }));
    if (done.length) a.appendChild(h('div', 'card list gap', done.map(function (g) { return h('button', 'item', [aimBadge(g), h('div', 'name', [h('div', '', g.name), h('div', 'soft', fill(t.a_reached, { d: longDay(g.done) }))]), money(g.target)], function () { open(aimOld, g); }); })));
  }
  function aimCards(a) {
    var t = T(), list = G.views(state, Date.now()), n = G.nudge(state, Date.now());
    if (n) a.appendChild(h('div', 'card', [h('div', 'aimhead', [aimBadge(n.v.g), h('div', 'name', [h('div', 'wrap', t.a_pay), h('div', 'soft wrap', fill(t.a_payHow, { a: money(n.v.more), s: h('bdi', '', n.v.g.name) }))])]),
      h('div', 'row', [btn(t.a_put, 'go', function () { open(aimPut, { g: n.v.g, a: n.v.more, k: n.k }); }), btn(t.noteLater, '', function () { state.aimAsk = Date.now(); commit(); })])]));
    if (!list.length) return;
    a.appendChild(h('h2', '', t.a_title));
    a.appendChild(h('div', 'card list', list.slice(0, 3).map(aimRow)));
  }

  function aimForm(box, g) {
    var t = T(), kind = g ? g.kind : '', name = input('', t.a_name), amount = input('amount', 'Rs', true), day = dateField(t.a_by, g && g.by ? g.by : Date.now());
    if (!g || !g.by) day.value = '';
    name.maxLength = 40; if (g) { name.value = g.name; amount.value = String(g.target / 100); }
    var kinds = chips(G.KINDS.map(function (k) { return [k, t.a_kinds[k]]; }), kind, function (k) {
      if (k !== 'other' && (!name.value.trim() || name.value === t.a_kinds[kind])) name.value = t.a_kinds[k];
      kind = k;
      if (k === 'other') name.focus();
    });
    kinds.className += ' tall';
    pushAll(box, [h('h1', '', g ? t.a_edit : t.a_add), h('p', '', t.a_what), kinds, name, h('p', '', t.a_target), amount, day.row, h('p', 'soft', t.a_byHow), btn(g ? t.save : t.next, 'go', function () {
      var d = day.value ? day.read() : null, a, made = !g;
      name.classList.toggle('bad', !name.value.trim());
      if (!name.value.trim()) { name.focus(); return; }
      a = amountOf(amount);
      if (!a) return;
      if (d && D.daysTo(d.getTime(), Date.now()) < 1 && !(g && g.by === d.getTime())) { day.classList.add('bad'); toast(t.a_future); return; }
      if (made) g = G.add(state, { kind: kind || 'other', name: name.value, target: a, by: d ? d.getTime() : 0 }, Date.now());
      else { g.name = name.value.trim(); g.kind = kind; g.target = a; g.by = d ? d.getTime() : 0; }
      commit(); if (made) open(aimWhere, { g: g, first: true }); else open(aimView, g);
    })]);
  }

  // Every account in one place: how much of each is for this goal.
  function aimWhere(box, o) {
    var t = T(), g = o.g, now = Date.now(), rows = [], list = h('div'), sum = h('div', 'row fact'), more = h('div');
    var known = E.wallets(state, now).map(function (w) { return w.k; });
    if (known.indexOf('cash') < 0) known.push('cash');
    G.held(state, g, now).forEach(function (x) { if (known.indexOf(x.k) < 0) known.push(x.k); });
    function total() {
      var n = rows.reduce(function (s, r) { return s + (r.read() || 0); }, 0);
      sum.textContent = ''; sum.appendChild(h('strong', '', t.a_total)); sum.appendChild(h('span', '', fill(t.a_of, { a: money(n), b: money(g.target) })));
    }
    function row(k) {
      var a = G.inAccount(state, k, now), mine = G.held(state, g, now).filter(function (x) { return x.k === k; })[0], other = a.owner && a.owner !== g ? a.owner : null;
      var n = input('small', accLabel(k), true), r = { k: k, was: mine ? mine.a : 0, all: !!(mine && mine.all), wasAll: !!(mine && mine.all) }, rest = a.free === null ? null : a.free + r.was;
      n.placeholder = '0'; if (r.was) n.value = String(r.was / 100);
      r.field = n;
      r.read = function () { var v = E.latin(n.value).trim(); return !v || /^[0.,]+$/.test(v) ? 0 : E.toPaisa(v) || null; };
      var note = h('div', 'soft wrap'), all = h('button', 'allof', t.a_all, function () {
        if (!r.all) {
          var taken = a.goals.filter(function (x) { return x.g !== g; })[0];
          if (taken) { toast(D.say(t.a_taken, { s: '\u2068' + taken.g.name + '\u2069' })); return; }
          if (a.bal === null && !r.read()) { n.focus(); toast(t.a_needBal); return; }
          if (a.bal !== null) n.value = String(Math.max(0, a.bal) / 100);
        }
        r.all = !r.all; draw();
      });
      function draw() {
        all.className = 'allof' + (r.all ? ' on' : ''); all.setAttribute('aria-pressed', String(r.all)); n.disabled = r.all || !!other;
        note.textContent = '';
        [].concat(other ? fill(t.a_other, { s: h('bdi', '', other.name) }) : r.all ? t.a_allHow : rest === null ? t.a_noBal : fill((r.read() || 0) > rest ? t.a_over : t.a_free, { a: money(rest) })).forEach(function (c) { if (c) note.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
        note.className = (rest !== null && !r.all && (r.read() || 0) > rest ? 'late' : 'soft') + ' wrap';
        total();
      }
      n.oninput = draw;
      if (other) all.disabled = true;
      rows.push(r);
      list.appendChild(h('div', 'where', [h('div', 'line', [walletBadge(acc(k)), h('div', 'name', h('div', '', accLabel(k))), n]), h('div', 'row', [note, all])]));
      draw();
    }
    known.forEach(row);
    more.appendChild(btn(t.a_bank, 'line-btn', function () {
      more.textContent = '';
      more.appendChild(h('div', 'chips wrap', Object.keys(Banks.NAMES).filter(function (k) { return !rows.some(function (r) { return r.k === k; }); }).map(function (k) { return h('button', '', Banks.NAMES[k], function (e) { row(k); e.currentTarget.parentNode.removeChild(e.currentTarget); rows[rows.length - 1].field.focus(); }); })));
    }));
    pushAll(box, [h('h1', '', o.first ? t.a_have : t.a_where), h('p', 'soft', t.a_whereHow), list, more, sum, btn(t.save, 'go', function () {
      var bad = rows.filter(function (r) { var wrong = r.read() === null; r.field.classList.toggle('bad', wrong); return wrong; })[0];
      if (bad) { bad.field.focus(); return; }
      var time = Date.now();
      rows.forEach(function (r) {
        var v = r.read();
        if (r.all) {
          if (r.wasAll) return;
          if (G.inAccount(state, r.k, time).bal === null) state.bal[r.k] = { a: v, t: time };       // the amount typed is the balance
          G.takeAll(state, g, r.k, time);
        } else {
          if (r.wasAll) G.letGo(state, g, r.k, time);
          G.put(g, r.k, v - G.logged(g, r.k), time, o.first);
        }
      });
      commit(); open(aimView, g); toast(t.saved);
    })]);
    total();
  }

  // Which account? Only those that are not already given whole to a goal.
  function aimAccounts(list, on, tap) { return chips(list.map(function (k) { return [k, accLabel(k)]; }), on, tap); }
  function aimPut(box, o) {
    var t = T(), g = o.g, now = Date.now(), amount = input('amount', 'Rs', true), note = h('p', 'soft');
    var list = E.wallets(state, now).map(function (w) { return w.k; });
    if (list.indexOf('cash') < 0) list.push('cash');
    G.held(state, g, now).forEach(function (x) { if (list.indexOf(x.k) < 0) list.push(x.k); });
    list = list.filter(function (k) { return !G.inAccount(state, k, now).owner; });
    var used = G.held(state, g, now).filter(function (x) { return !x.all; })[0], k = list.indexOf(o.k) >= 0 ? o.k : used ? used.k : list[0];
    if (o.a) amount.value = String(o.a / 100);
    amount.setAttribute('data-focus', '');
    function draw() { var a = G.inAccount(state, k, now), v = E.toPaisa(E.latin(amount.value)) || 0; note.textContent = ''; note.className = a.free !== null && v > a.free ? 'late' : 'soft'; pushAll(note, a.free === null ? [document.createTextNode(t.a_noBal)] : fill(v > a.free ? t.a_over : t.a_free, { a: money(a.free) }).filter(Boolean).map(function (c) { return typeof c === 'string' ? document.createTextNode(c) : c; })); }
    amount.oninput = draw;
    if (!list.length) { pushAll(box, [h('h1', '', t.a_put), h('p', '', t.a_auto), btn(t.a_where, '', function () { open(aimWhere, { g: g }); })]); return; }
    pushAll(box, [h('h1', '', t.a_put), h('p', 'soft', h('bdi', '', g.name)), amount, h('p', '', t.a_inWhich), aimAccounts(list, k, function (v) { k = v; draw(); }), note, btn(t.save, 'go', function () {
      var a = amountOf(amount), was = G.view(state, g, Date.now()).full;
      if (!a) return;
      G.put(g, k, a, Date.now());
      var x = g.log[g.log.length - 1];
      commit(); open(aimView, g); toast(!was && G.view(state, g, Date.now()).full ? t.a_yes : t.saved, function () { g.log.splice(g.log.indexOf(x), 1); commit(); if (sheet === aimView) open(aimView, g); });
    }), h('p', 'soft', t.a_noMove)]);
    draw();
  }
  function aimTake(box, g) {
    var t = T(), amount = input('amount', 'Rs', true), list = G.held(state, g, Date.now()).filter(function (x) { return !x.all; }), at = list[0], note = h('p', 'soft');
    var draw = function () { note.textContent = ''; note.appendChild(document.createTextNode(accLabel(at.k) + ': ')); note.appendChild(money(at.a)); };
    amount.setAttribute('data-focus', '');
    pushAll(box, [h('h1', '', t.a_take), amount, aimAccounts(list.map(function (x) { return x.k; }), at.k, function (k) { at = list.filter(function (x) { return x.k === k; })[0]; draw(); }), note, btn(t.save, 'go', function () {
      var a = amountOf(amount);
      if (!a) return;
      if (a > at.a) { amount.classList.add('bad'); return; }
      G.put(g, at.k, -a, Date.now());
      var x = g.log[g.log.length - 1];
      commit(); open(aimView, g); toast(t.saved, function () { g.log.splice(g.log.indexOf(x), 1); commit(); if (sheet === aimView) open(aimView, g); });
    }), h('p', 'soft', t.a_takeHow)]);
    draw();
  }

  function aimView(box, g) {
    var t = T(), now = Date.now(), v = G.view(state, g, now), loose = v.list.some(function (x) { return !x.all && x.a > 0; });
    pushAll(box, [h('h1', '', g.name), h('div', 'svtop', [money(v.saved, 'big in'), h('span', 'pc', v.pc + '%')]), shareBar(v), h('p', 'soft', fill(t.a_of, { a: money(v.saved), b: money(g.target) }).concat(g.by ? [' · ' + longDay(g.by)] : [])),
      h('div', 'tip' + (v.late || v.more ? ' warn' : ''), [svg(v.full ? 'star' : v.late || v.more ? 'ask' : 'good'), h('span', '', aimLine(v))])]);
    v.short.forEach(function (s) { box.appendChild(h('div', 'tip warn', [svg('warn'), h('span', '', fill(t.a_short, { s: h('bdi', '', accLabel(s.k)), a: money(s.a) }))])); });
    if (v.list.length) {
      box.appendChild(h('h2', '', t.a_where));
      box.appendChild(h('div', '', v.list.map(function (x, i) { return h('div', 'item', [walletBadge(acc(x.k), shareTone(i)), h('div', 'name', [h('div', '', accLabel(x.k)), x.all ? h('div', 'soft wrap', t.a_allHow) : null]), money(x.a)]); })));
    }
    pushAll(box, [v.full ? null : btn(t.a_put, 'go', function () { open(aimPut, { g: g, a: v.more }); }, 'save'), v.full ? btn(t.a_finish, 'go', function () { g.done = Date.now(); close(); commit(); toast(t.saved, function () { g.done = 0; commit(); }); }, 'good') : null,
      btn(t.a_change, '', function () { open(aimWhere, { g: g }); }), loose ? btn(t.a_take, '', function () { open(aimTake, g); }) : null, btn(t.a_edit, '', function () { open(aimForm, g); }), aimDrop(g), h('p', 'soft', t.a_noMove)]);
    var log = g.log.slice().sort(function (p, q) { return q.t - p.t; }).slice(0, 20);
    if (log.length) { box.appendChild(h('h2', '', t.a_log)); box.appendChild(h('div', '', log.map(function (x) { return h('div', 'row fact', [h('span', '', [h('bdi', '', accLabel(x.k)), ' · ' + dayName(x.t)]), h('span', x.a > 0 ? 'in' : 'out', h('span', 'money', (x.a > 0 ? '+ ' : '− ') + E.format(Math.abs(x.a))))]); }))); }
  }
  function aimDrop(g) {
    var t = T();
    return btn(t.a_del, '', function () { var at = state.aims.indexOf(g); state.aims.splice(at, 1); close(); commit(); toast(t.deleted, function () { state.aims.splice(at, 0, g); commit(); }); });
  }
  function aimOld(box, g) {
    var t = T();
    pushAll(box, [h('h1', '', g.name), money(g.target, 'big in'), h('p', '', fill(t.a_reached, { d: longDay(g.done) })), btn(t.a_again, '', function () { g.done = 0; commit(); open(aimView, g); }), aimDrop(g)]);
  }

  // ---------- spend less ----------
  var hold = true;                  // while new alerts are being read, so new spending is animated once, afterwards
  var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Puts amounts and names into a sentence: "{a} left".
  function fill(text, parts) { return text.split(/\{(\w)\}/).map(function (s, i) { return i % 2 ? (typeof parts[s] === 'number' ? String(parts[s]) : parts[s]) : s; }); }
  // Saves without moving the ring on the home screen, so the movement is seen on the goal screen instead.
  function quiet() { var was = hold; hold = true; commit(); hold = was; }
  function times(n) { return n + ' ' + (n === 1 ? T().g_time : T().s_times); }
  function goalName(g) { return g.name || T().hb[g.k]; }
  function goalIcon(k) { return { junk: 'food', shop: 'shop', ride: 'travel', smoke: 'smoke', fun: 'fun', subs: 'play', load: 'load' }[k] || (k.indexOf('v:') === 0 ? 'sales' : 'other'); }
  function shopName(v) { var n = h('bdi', '', v || T().g_noShop); return n; }
  function monthDay(d) { return d + ' ' + T().months[new Date().getMonth()]; }

  // A clay money box inside a ring. The ring fills with spending while the box empties; past the limit it breaks and turns red.
  var potN = 0, NS = 'http://www.w3.org/2000/svg', SEAM = '100,54 93,74 106,88 94,106 105,122 99,152', LOOP = 2 * Math.PI * 88;
  function pot(small) {
    var id = 'pot' + (++potN), box = h('div', 'pot' + (small ? ' small' : ''));
    function el(tag, a, into) { var n = document.createElementNS(NS, tag); Object.keys(a).forEach(function (k) { n.setAttribute(k, a[k]); }); into.appendChild(n); return n; }
    var s = el('svg', { viewBox: '0 0 200 200', 'aria-hidden': 'true' }, box), BODY = 'M100 54C70 54 54 78 54 108c0 28 18 44 46 44s46-16 46-44c0-30-16-54-46-54z';
    var defs = el('defs', {}, s);
    el('path', { d: BODY }, el('clipPath', { id: id + 'b' }, defs));
    el('polygon', { points: '0,0 100,0 ' + SEAM + ' 99,200 0,200' }, el('clipPath', { id: id + 'l' }, defs));
    el('polygon', { points: '200,0 100,0 ' + SEAM + ' 99,200 200,200' }, el('clipPath', { id: id + 'r' }, defs));
    el('circle', { 'class': 'track', cx: 100, cy: 100, r: 88 }, s);
    var ring = el('circle', { 'class': 'ring', cx: 100, cy: 100, r: 88, transform: 'rotate(-90 100 100)', 'stroke-dasharray': LOOP }, s), gold = [];
    var halves = ['l', 'r'].map(function (side) {
      var move = el('g', {}, s), g = el('g', { 'clip-path': 'url(#' + id + side + ')' }, move);
      el('path', { 'class': 'clay', d: BODY }, g);
      gold.push(el('rect', { 'class': 'gold', x: 50, width: 100, height: 100 }, el('g', { 'clip-path': 'url(#' + id + 'b)' }, g)));
      el('path', { 'class': 'edge', d: BODY }, g);
      el('path', { 'class': 'slot', d: 'M86 68h28' }, g);
      return move;
    });
    var crack = el('polyline', { 'class': 'crack', points: SEAM, 'stroke-dasharray': 112 }, s);
    box.set = function (r) {
      var used = Math.min(1, r), open = r > 1 ? 4 + 7 * Math.min(1, (r - 1) * 2) : 0;
      ring.setAttribute('stroke-dashoffset', LOOP * (1 - used));
      ring.setAttribute('visibility', r > 0 ? 'visible' : 'hidden');
      gold.forEach(function (g) { g.setAttribute('y', 152 - 78 * (1 - used)); });
      crack.setAttribute('stroke-dashoffset', 112 * (1 - Math.max(0, Math.min(1, (r - 0.5) * 2))));
      crack.setAttribute('visibility', r > 0.5 && r <= 1 ? 'visible' : 'hidden');
      halves[0].setAttribute('transform', 'translate(' + -open + ' ' + open / 3 + ') rotate(' + -open + ' 78 150)');
      halves[1].setAttribute('transform', 'translate(' + open + ' ' + open / 3 + ') rotate(' + open + ' 122 150)');
      box.className = 'pot' + (small ? ' small' : '') + (r > 1 ? ' over' : r >= 0.7 ? ' near' : '');
    };
    // Coins fall out when money was spent, and drop in when a purchase was skipped.
    box.coins = function (n, back) {
      if (calm) return;
      var c = h('div', 'coins' + (back ? ' back' : ''));
      for (var i = 0; i < n; i++) c.appendChild(h('i'));
      box.appendChild(c);
      setTimeout(function () { if (c.parentNode) box.removeChild(c); }, 2600);
    };
    box.run = function (from, to) {
      if (calm || from === to) { box.set(to); return; }
      box.set(from);
      var begun = null;
      window.requestAnimationFrame(function tick(ms) {
        if (begun === null) begun = ms;
        var k = Math.min(1, (ms - begun) / 1500), e = k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) * (1 - k);
        box.set(from + (to - from) * e);
        if (k < 1) { if (document.documentElement.contains(box)) window.requestAnimationFrame(tick); }
        else if (to > 1 && from <= to) box.className += ' shake';
      });
      if (to > from) box.coins(Math.min(8, 2 + Math.ceil((to - from) * 12)));
    };
    return box;
  }
  // Shows spending that was not shown before as movement, then remembers it.
  function showSpent(p, g, v) {
    var from = spentSeen(g);
    p.setAttribute('role', 'img');
    p.setAttribute('aria-label', Math.round(v.ratio * 100) + '%');
    if (hold) { p.set(from / g.limit); return; }
    p.run(from / g.limit, v.ratio);
    if (Habits.see(g, v.spent, Date.now())) save();
  }
  function spentSeen(g) { return Habits.seen(g, Date.now()); }
  function leftLine(v) { return v.left >= 0 ? fill(T().g_left, { a: money(v.left) }) : fill(T().g_over, { a: money(-v.left) }); }

  function goalCards(a) {
    var t = T();
    if (!state.goals.length) {
      if (!state.goalNo) a.appendChild(h('div', 'card', [h('div', 'aimhead', [pot(true), h('div', 'name', [h('div', 'wrap', t.g_ask), h('div', 'soft wrap', t.g_askHow)])]),
        h('div', 'row', [btn(t.g_pick, 'go', function () { open(goalPick); }), btn(t.noteLater, '', function () { state.goalNo = true; commit(); })])]));
      [].forEach.call(a.querySelectorAll('.pot'), function (p) { p.set(0.35); });
      return;
    }
    state.goals.forEach(function (g) {
      var v = Habits.view(state, g, Date.now()), p = pot(true), top = v.shops.filter(function (s) { return s.name; })[0];
      a.appendChild(h('button', 'card aim ' + v.level, [p, h('div', 'name', [h('div', '', goalName(g)), h('div', 'aimleft', leftLine(v)),
        h('div', 'soft wrap', top ? fill(t.g_most, { s: shopName(top.name), a: money(top.a) }) : fill(t.g_of, { a: money(v.spent), b: money(v.limit) }))])], function () { open(goalView, g); }));
      showSpent(p, g, v);
    });
    warnCard(a);
  }

  // Warnings while Hisaab is closed: asked once a goal exists, and shown again only if something stops them.
  function warnCard(a) {
    var t = T(), on = state.warn === 1, stuck = warnBlocked || (on && !phone.canWarn());
    if (stuck) a.appendChild(h('div', 'card', [h('div', 'aimhead', [h('span', 'icon', svg('warn')), h('div', 'name', h('div', 'wrap', t.w_blocked))]),
      h('div', 'row', [btn(t.noteGo, 'go', function () { warnBlocked = true; phone.warnSettings(); }), btn(t.noteLater, '', function () { setWarn(2); })])]));
    else if (!state.warn) a.appendChild(h('div', 'card', [h('div', 'aimhead', [h('span', 'icon', svg('bell')), h('div', 'name', [h('div', 'wrap', t.w_ask), h('div', 'soft wrap', t.w_askHow)])]),
      h('div', 'row', [btn(t.w_yes, 'go', function () { phone.askWarn(); }), btn(t.noteLater, '', function () { setWarn(2); })])]));
    else if (on && !phone.hasNotes()) a.appendChild(h('button', 'card ask note', [svg('warn'), h('div', 'name', h('div', 'wrap', t.w_notes))], function () { state.noteAsked = false; render(); window.scrollTo(0, 0); }));
  }
  function setWarn(v) { warnBlocked = false; state.warn = v; commit(); }
  function goalList(a) {
    var t = T();
    a.appendChild(h('h2', '', t.g_title));
    if (state.goals.length) goalCards(a);
    if (state.goals.length < Habits.MAX) a.appendChild(btn(t.g_pick, 'line-btn', function () { open(goalPick); }));
  }

  // Step 1: which habit?
  function goalPick(box) {
    var t = T(), own = input('', t.g_ownName);
    own.maxLength = 30;
    [h('h1', '', t.g_ask), h('p', 'soft', t.g_pickHow)].forEach(function (n) { box.appendChild(n); });
    box.appendChild(h('div', '', Habits.suggest(state, Date.now()).map(function (o) {
      return h('button', 'item', [h('span', 'icon k-' + goalIcon(o.k), svg(goalIcon(o.k))), h('div', 'name', [h('div', '', o.name || t.hb[o.k]), o.a ? h('div', 'soft', fill(t.g_usual, { a: money(o.a) })) : null])],
        function () { open(goalLimit, { k: o.k, name: o.name, usual: o.a }); });
    })));
    [h('h2', '', t.g_own), own, btn(t.next, '', function () {
      var name = own.value.trim(), k = 'own:' + name.toLowerCase();
      own.classList.toggle('bad', !name);
      if (!name) { own.focus(); return; }
      var old = state.goals.filter(function (g) { return g.k === k; })[0];
      if (old) open(goalView, old); else open(goalLimit, { k: k, name: name, usual: 0 });
    })].forEach(function (n) { box.appendChild(n); });
  }

  // Step 2: how much is enough? o.g is set when changing an old goal.
  function goalLimit(box, o) {
    var t = T(), now = Date.now(), g = o.g || Habits.make(o.k, o.name, 1, now), amount = input('amount', 'Rs', true), v = Habits.view(state, g, now), easy = Habits.limits(o.usual || 0);
    var pick = easy.length ? h('div', 'chips wrap', easy.map(function (e) {
      return h('button', '', [money(e.a), ' (−' + e.p + '%)'], function (ev) { amount.value = String(e.a / 100); mark(ev.currentTarget); });
    })) : null;
    function mark(n) { if (pick) [].forEach.call(pick.children, function (c) { c.className = c === n ? 'on' : ''; }); }
    if (o.g) amount.value = String(g.limit / 100);
    else if (easy.length) { var mid = easy[Math.min(1, easy.length - 1)]; amount.value = String(mid.a / 100); mark(pick.children[easy.indexOf(mid)]); }
    amount.oninput = function () { mark(null); };
    [h('h1', '', goalName(g)), h('p', '', t.g_howMuch), o.usual ? h('p', 'soft', fill(t.g_usual, { a: money(o.usual) })) : null, amount, pick,
      v.spent ? h('p', 'soft', fill(t.g_already, { a: money(v.spent) })) : null,
      btn(o.g ? t.save : t.g_start, 'go', function () {
        var a = amountOf(amount);
        if (!a) return;
        g.limit = a;
        if (!o.g) { state.goals.push(g); state.goalNo = false; }
        quiet(); open(goalView, g);
      })].forEach(function (n) { if (n) box.appendChild(n); });
  }

  // The one thing most worth hearing right now.
  function nudge(g, v) {
    var t = T(), now = Date.now();
    if (v.level === 'over') return fill(t.g_broke, {});
    var typical = v.n ? Math.round(v.spent / v.n / 100) * 100 : 0;
    if (typical && v.left < typical) return fill(t.g_lastOne, { a: money(typical) });
    if (v.ends) return fill(t.g_ends, { d: monthDay(v.ends) });
    if (v.last && now - v.last.t < 3 * 86400000 && Habits.daysOf(g, v.last.a, now) > 1) return fill(t.g_took, { s: shopName(Habits.vendor(v.last.who)), a: money(v.last.a), n: Habits.daysOf(g, v.last.a, now) });
    if (!v.n) return fill(t.g_clean, {});
    return fill(t.g_fine, { a: money(v.perDay) });
  }

  function goalView(box, g) {
    var t = T(), now = Date.now(), v = Habits.view(state, g, now), p = pot(false);
    [h('h1', '', goalName(g)), h('div', 'scene ' + v.level, [p, h('div', 'big aimleft', leftLine(v)), h('div', 'soft', fill(t.g_of, { a: money(v.spent), b: money(v.limit) }).concat(v.n ? [' · ' + times(v.n)] : []))]),
      h('div', 'tip' + (v.level === 'ok' && !v.ends ? '' : ' warn'), [svg(v.level === 'ok' && !v.ends ? 'good' : 'warn'), h('span', '', nudge(g, v))]),
      v.skipped ? h('div', 'tip', [svg('save'), h('span', '', fill(t.g_kept, { n: v.skips, a: money(v.skipped) }))]) : null,
      btn(t.g_think, 'go', function () { open(goalPause, g); }),
      btn(t.g_cash, '', function () { open(goalCash, g); }),
      g.k === 'smoke' ? h('p', 'soft', t.g_smokeHow) : null].forEach(function (n) { if (n) box.appendChild(n); });
    if (v.shops.length) {
      box.appendChild(h('h2', '', t.g_where));
      box.appendChild(h('div', '', v.shops.slice(0, 8).map(function (s) {
        var bar = h('i');
        bar.style.width = Math.max(3, Math.round(100 * s.a / v.spent)) + '%';
        return h('div', 'item', [h('span', 'icon', (s.name || '?').charAt(0).toUpperCase()), h('div', 'name', [h('div', '', shopName(s.name)), h('div', 'bar ' + v.level, bar), h('div', 'soft', times(s.n))]), money(s.a)]);
      })));
      var top = v.shops[0];
      if (top.name) box.appendChild(h('p', 'soft', fill(t.g_year, { s: shopName(top.name), a: money(top.a), b: money(top.a * 12) })));
    }
    [btn(t.g_shops, '', function () { open(goalShops, g); }), btn(t.g_change, '', function () { open(goalLimit, { g: g, k: g.k, usual: v.usual }); }),
      btn(t.g_stop, '', function () {
        var at = state.goals.indexOf(g);
        state.goals.splice(at, 1); close(); commit();
        toast(t.deleted, function () { state.goals.splice(at, 0, g); commit(); });
      })].forEach(function (n) { box.appendChild(n); });
    showSpent(p, g, v);
  }

  // Before buying: see what it would do, and wait ten seconds. A short wait is often enough for the wish to pass.
  function goalPause(box, g) {
    var t = T(), v = Habits.view(state, g, Date.now()), p = pot(false), amount = input('amount', 'Rs', true), say = h('div', 'big aimleft'), days = h('div', 'soft'), scene = h('div', 'scene', [p, say, days]);
    function draw() {
      var a = E.toPaisa(amount.value.replace(/[۰-۹]/g, function (c) { return c.charCodeAt(0) - 0x6f0; })), after = { left: v.left - a }, r = (v.spent + a) / g.limit, n = Habits.daysOf(g, a, Date.now());
      p.set(r);
      scene.className = 'scene ' + (r > 1 ? 'over' : r >= 0.7 ? 'near' : 'ok');
      say.textContent = ''; leftLine(after).forEach(function (k) { say.appendChild(typeof k === 'object' ? k : document.createTextNode(k)); });
      days.textContent = a && n > 1 ? fill(t.g_days, { n: n }).join('') : a ? '' : t.g_type;
    }
    amount.oninput = draw;
    var wait = 10, buy = btn('', '', function () { close(); toast(t.g_bought); });
    function count() {
      if (!wait) { buy.disabled = false; buy.textContent = t.g_buy; return; }
      buy.disabled = true; buy.textContent = t.g_buy + ' (' + wait-- + ')';
      setTimeout(function () { if (document.documentElement.contains(buy)) count(); }, 1000);
    }
    [h('h1', '', t.g_wait), h('p', 'soft', t.g_waitHow), scene, amount,
      btn(t.g_skip, 'go', function () {
        var a = amountOf(amount), s = { t: Date.now(), a: a };
        if (!a) return;
        g.skips.push(s); if (g.skips.length > 200) g.skips.shift();
        commit(); open(goalView, g);
        var shown_ = $('sheet').querySelector('.pot'); if (shown_) shown_.coins(6, true);
        toast(fill(t.g_well, { a: E.format(a) }).join(''), function () { g.skips = g.skips.filter(function (o) { return o !== s; }); commit(); if (sheet === goalView) open(goalView, g); });
      }, 'save'), buy].forEach(function (n) { box.appendChild(n); });
    draw(); count();
  }

  function goalCash(box, g) {
    var t = T(), amount = input('amount', 'Rs', true), who = input('', t.g_place), b = Habits.habit(g.k);
    who.maxLength = 40; amount.setAttribute('data-focus', '');
    if (g.k.indexOf('v:') === 0) who.value = g.name;
    var names = Habits.view(state, g, Date.now()).shops.filter(function (s) { return s.name; }).slice(0, 6);
    [h('h1', '', t.g_cash), h('p', '', t.howMuch), amount, who, names.length ? h('div', 'tiles names', names.map(function (s) { return h('button', 'tile', s.name, function () { who.value = s.name; }); })) : null,
      btn(t.save, 'go', function () {
        var a = amountOf(amount);
        if (!a) return;
        var x = E.addByHand(state, { a: a, d: 'out', cat: b ? b.cat : 'other', who: who.value, habit: g.k });
        quiet();
        open(goalView, g);
        toast(t.saved + '  ' + E.format(a), function () { E.remove(state, x.id); commit(); if (sheet === goalView) open(goalView, g); });
      })].forEach(function (n) { if (n) box.appendChild(n); });
  }

  function goalShops(box, g) {
    var t = T(), list = Habits.choices(state, g, Date.now());
    [h('h1', '', t.g_shops), h('p', 'soft', list.length ? t.g_shopsHow : t.g_noShops)].forEach(function (n) { box.appendChild(n); });
    box.appendChild(h('div', '', list.map(function (v) {
      var mark = h('span', 'tick' + (v.on ? ' on' : ''), svg('good')), n = h('button', 'item', [mark, h('div', 'name', [h('div', '', shopName(v.name)), h('div', 'soft', times(v.n))]), money(v.a)], function () {
        v.on = !v.on; Habits.choose(g, v.name, v.on);
        mark.className = 'tick' + (v.on ? ' on' : ''); n.setAttribute('aria-pressed', String(v.on));
      });
      n.setAttribute('aria-pressed', String(v.on));
      return n;
    })));
    box.appendChild(btn(t.done, 'go', function () { commit(); open(goalView, g); }));
  }

  // New spending on a goal opens it once, so the person sees the coins leave.
  function moment() {
    if (!state.goals.length) return false;
    var want = phone.takeGoal(), told = want && state.goals.filter(function (g) { return g.k === want; })[0];
    if (told && state.smsAsked && state.noteAsked) { closeStory(); open(goalView, told); return true; }     // came from a warning
    if (sheet || $('story').className || tab !== 'home' || !state.smsAsked || !state.noteAsked) return false;
    var hit = state.goals.map(function (g) { return { g: g, v: Habits.view(state, g, Date.now()) }; }).filter(function (o) { return o.v.spent > spentSeen(o.g); }).sort(function (a, b) { return b.v.ratio - a.v.ratio; })[0];
    if (hit) open(goalView, hit.g);
    return !!hit;
  }

  // ---------- calendar ----------
  var calMonth = 0, calDay = 0;
  function short(p) {                                 // fits a small square: 850, 1.2k, 45k, 1.5L (lakh)
    var r = Math.round(p / 100), one = function (v) { return String(Math.round(v * 10) / 10); };
    return r < 1000 ? String(r) : r < 9950 ? one(r / 1000) + 'k' : r < 99500 ? Math.round(r / 1000) + 'k' : r < 9950000 ? one(r / 100000) + 'L' : one(r / 10000000) + 'Cr';
  }
  function calendar(a) {
    var t = T(), now = Date.now(), c = E.calendar(state, calMonth || now, now), d = new Date(c.start), title = t.months[d.getMonth()] + ' ' + d.getFullYear();
    var first = state.tx.reduce(function (m, x) { return Math.min(m, x.t); }, now);
    var go = function (n) { return function () { calMonth = E.monthStart(c.start, n); calDay = 0; render(); }; };
    var prev = iconBtn('prev', t.prevMonth, go(-1)), next = iconBtn('next', t.nextMonth, go(1));
    prev.disabled = c.start <= E.monthStart(first); next.disabled = c.now;
    if (!calDay && c.now) calDay = new Date(now).getDate();
    var grid = h('div', 'cal', t.week.map(function (w) { return h('div', 'wk', w); }));
    for (var i = 0; i < c.blanks; i++) grid.appendChild(h('div', 'gap'));
    c.cells.forEach(function (x) {
      var n = h('button', 'day-cell lv' + x.level + (x.today ? ' today' : '') + (x.d === calDay ? ' on' : ''), [h('b', '', String(x.d)), h('span', '', x.out ? short(x.out) : x.future || x.before ? '' : '·'), x.give ? h('i', 'gave') : null], function () { calDay = x.d; render(); });
      n.disabled = x.future;
      n.setAttribute('aria-label', x.d + ' ' + t.months[d.getMonth()] + ', ' + (x.out ? E.format(x.out) : t.nothingSpent));
      if (x.d === calDay) n.setAttribute('aria-pressed', 'true');
      grid.appendChild(n);
    });
    var key = [t.nothing, ['≤ ', short(c.steps[0])], ['≤ ', short(c.steps[1])], ['≤ ', short(c.steps[2])], ['> ', short(c.steps[2])]];
    a.appendChild(h('div', 'card calcard', [h('div', 'row', [prev, h('h2', '', title), next]), grid,
      h('div', 'calkey', key.map(function (k, i) { return h('span', '', [h('i', 'lv' + i), h('bdi', '', k)]); }).concat(c.give ? [h('span', '', [h('i', 'gave'), h('bdi', '', t.gaveMark)])] : [])),
      h('p', 'soft', t.calHow)]));
    a.appendChild(h('div', 'card calsum', [[t.spent, money(c.out)], [t.quietDays, h('strong', '', String(c.quiet))], [t.topDay, c.top ? h('strong', '', c.top.d + ' ' + (state.lang === 'ur' ? t.months[d.getMonth()] : t.months[d.getMonth()].slice(0, 3))) : h('strong', '', '–')]]
      .map(function (x) { return h('div', '', [h('div', 'soft', x[0]), x[1]]); })));
    var cell = c.cells[calDay - 1];
    if (!cell) { a.appendChild(h('p', 'soft center', t.tapDay)); return; }
    a.appendChild(h('h2', '', dayWord(cell)));
    var list = E.dayList(state, cell.t);
    if (cell.out) a.appendChild(h('p', 'soft daysum', [t.spent + ' ', money(cell.out)]));
    a.appendChild(list.length ? h('div', 'card list', list.map(entry)) : empty(t.nothingDay));
    a.appendChild(btn(t.addToDay, 'line-btn', function () { open(add, { d: 'out', t: cell.today ? 0 : cell.t + 12 * 3600000 }); }));
  }
  function dayWord(x) { return x.today ? T().today : x.d + ' ' + T().months[new Date(x.t).getMonth()]; }

  // ---------- zakat and sadaqah ----------
  function longDay(ms) { var d = new Date(ms); return d.getDate() + ' ' + T().months[d.getMonth()] + ' ' + d.getFullYear(); }
  function progress(part, all) { var i = h('i'); i.style.width = Math.min(100, Math.round(100 * part / (all || 1))) + '%'; return h('div', 'meter', i); }
  function give(a) {
    var t = T(), now = Date.now(), z = E.zakatView(state, now), s = E.sadaqahView(state, now), work = function () { open(zakatForm); };
    if (!z || z.again) {
      a.appendChild(h('div', 'hero', [h('div', 'title', z ? t.zAgain : t.zTitle), h('p', 'dim', z ? t.zAgainHow : t.zPitch), h('button', 'goal', t.zWork, work)]));
    } else if (!z.due) {
      a.appendChild(h('div', 'hero', [h('div', 'title', z.onlyGold ? t.zAsk : t.zNone), h('p', 'dim', z.onlyGold ? t.zAskHow : fill(t.zNoneHow, { a: money(z.net), b: money(z.nisab) })), h('p', 'dim', fill(t.zNext, { d: longDay(z.next) })), h('button', 'goal', t.zChange, work)]));
    } else {
      a.appendChild(h('div', 'hero', [h('div', 'dim', z.left ? t.zLeft : t.zDone), money(z.left || z.due, 'huge'), progress(z.paid, z.due),
        h('div', 'dim', fill(t.zPaidOf, { a: money(z.paid), b: money(z.due) })), h('p', 'dim', fill(t.zNext, { d: longDay(z.next) })), h('button', 'goal', t.zChange, work)]));
    }
    a.appendChild(h('h2', '', t.c.sadaqah));
    a.appendChild(h('div', 'card', [h('div', 'row', [h('div', '', [h('div', 'soft', t.sMonth), money(s.month, 'big in')]), h('div', 'end', [h('div', 'soft', t.sYear), money(s.year)])]),
      s.aim ? progress(s.month, s.aim) : null, s.aim ? h('p', 'soft', s.month >= s.aim ? t.sMet : fill(t.sAim, { a: money(s.aim) })) : null,
      h('p', '', t.sQuick), h('div', 'chips wrap', [50, 100, 500, 1000].map(function (r) { return h('button', '', money(r * 100), function () { saved(E.addByHand(state, { a: r * 100, d: 'out', cat: 'sadaqah' })); }); })),
      btn(s.aim ? t.sAimChange : t.sAimSet, '', function () { open(sadaqahAim); })]));
    a.appendChild(h('div', 'saying', [h('div', '', t.hadith), h('div', 'soft', t.hadithFrom)]));
    var list = state.tx.filter(function (x) { return !x.why && x.kind === 'normal' && x.d === 'out' && (x.cat === 'zakat' || x.cat === 'sadaqah'); }).sort(function (p, q) { return q.t - p.t; }).slice(0, 30);
    if (list.length) { a.appendChild(h('h2', '', t.gHistory)); a.appendChild(h('div', 'card list', list.map(function (x) { var n = entry(x); n.querySelector('.name').appendChild(h('div', 'soft', dayName(x.t))); return n; }))); }
    a.appendChild(h('p', 'soft foot', t.gBank));
  }
  function giveAdd(box, cat) {
    var t = T(), amount = input('amount', 'Rs', true), who = input('', t.gWho), pick = accountPick('out'), z = E.zakatView(state, Date.now());
    who.maxLength = 40; amount.setAttribute('data-focus', '');
    if (cat === 'zakat' && z && !z.again && z.left) amount.value = String(z.left / 100);
    [h('h1', '', cat === 'zakat' ? t.payZakat : t.giveSadaqah), h('p', '', t.howMuch), amount, who, pick.n, btn(t.save, 'go', function () {
      var a = amountOf(amount);
      if (a) saved(E.addByHand(state, { a: a, d: 'out', cat: cat, who: who.value, from: pick.k }));
    }), h('p', 'soft', t.gBank)].forEach(function (n) { if (n) box.appendChild(n); });
  }
  function sadaqahAim(box) {
    var t = T(), amount = input('amount', 'Rs', true);
    amount.setAttribute('data-focus', '');
    if (state.give) amount.value = String(state.give / 100);
    [h('h1', '', t.sAimSet), h('p', '', t.sAimHow), amount, btn(t.save, 'go', function () { var a = amountOf(amount); if (a) { state.give = a; close(); commit(); toast(t.saved); } }),
      state.give ? btn(t.sAimStop, '', function () { state.give = 0; close(); commit(); }) : null].forEach(function (n) { if (n) box.appendChild(n); });
  }
  function zakatForm(box) {
    var t = T(), z = E.zakatStart(state, Date.now()), f = {}, result = h('div', 'zres'), typed = z.nisab !== E.NISAB && z.nisab !== E.nisabFrom(z.silverRate);
    var line = function (k, icon, label) {
      var n = f[k] = input('small', label, true);
      n.placeholder = '0'; n.oninput = function () { if (k === 'nisab') typed = true; draw(k); };
      if (z[k]) n.value = String(z[k] / 100);
      return h('label', 'line', [icon ? badge(icon) : null, h('span', 'name wrap', label), n]);
    };
    var day = h('input', 'field small date'), p2 = function (n) { return ('0' + n).slice(-2); }, d = new Date(z.day);
    day.type = 'date'; day.setAttribute('aria-label', t.zDay); day.value = d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
    function read() {
      var r = { day: z.day }, ok = true;
      Object.keys(f).forEach(function (k) {
        var v = f[k].value.replace(/[۰-۹]/g, function (c) { return c.charCodeAt(0) - 0x6f0; }).trim(), a = /^[0.,]*$/.test(v) ? 0 : E.toPaisa(v);
        f[k].classList.toggle('bad', !!v && !a && !/^[0.,]*$/.test(v));
        if (v && !a && !/^[0.,]*$/.test(v)) ok = false;
        r[k] = a || 0;
      });
      [['gold', 'goldRate'], ['silver', 'silverRate']].forEach(function (g) { if (r[g[0]] && !r[g[1]]) { ok = false; r.miss = g[1]; } });
      if (!r.nisab) { ok = false; r.miss = 'nisab'; }
      var m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(day.value);
      if (m) r.day = new Date(+m[1], m[2] - 1, +m[3]).getTime();
      r.ok = ok;
      return r;
    }
    function draw(k) {
      if (k === 'silverRate' && !typed) { var s = read().silverRate; f.nisab.value = String((s ? E.nisabFrom(s) : E.NISAB) / 100); }
      var r = read(), v = E.zakatOf(r);
      result.textContent = '';
      if (r.miss) { result.appendChild(h('p', 'soft', r.miss === 'nisab' ? t.zNeedNisab : t.zNeedRate)); return; }
      [h('div', 'row fact', [h('span', '', t.zNet), money(v.net)]), h('div', 'row fact', [h('strong', '', t.zDue), money(v.due, 'big in')]),
        v.onlyGold ? h('p', 'soft', t.zAskHow) : !v.due && v.net ? h('p', 'soft', t.zNone) : null].forEach(function (n) { if (n) result.appendChild(n); });
    }
    [h('h1', '', t.zWork), h('p', 'soft', t.zFormHow),
      h('h2', '', t.zHave), line('cash', 'cash', t.zCash), line('gold', 'zakat', t.zGold), line('goldRate', '', t.zGoldRate), line('silver', 'zakat', t.zSilver), line('silverRate', '', t.zSilverRate),
      line('goods', 'sales', t.zGoods), line('owed', 'udhaar', t.zOwed), line('saved', 'save', t.zSaved),
      h('h2', '', t.zOwe), line('debt', 'committee', t.zDebt),
      h('h2', '', t.zNisab), line('nisab', '', t.zNisabLine), h('p', 'soft', t.zNisabHow),
      h('label', 'line', [h('span', 'name wrap', t.zDay), day]), h('p', 'soft', t.zDayHow), result,
      btn(t.save, 'go', function () {
        var r = read();
        if (!r.ok) { draw(); (f[r.miss] || box.querySelector('.bad') || f.cash).focus(); return; }
        delete r.ok; delete r.miss;
        state.zakat = r; tab = 'zakat'; close(); commit(); window.scrollTo(0, 0);
      }), h('p', 'soft', t.zScholar)].forEach(function (n) { if (n) box.appendChild(n); });
    draw();
  }

  // ---------- month story ----------
  // On the last day of a month, that month. Otherwise the month before; shown at the top for its first ten days.
  function storyMonth() {
    var now = Date.now(), d = new Date(now), last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate() === d.getDate();
    var s = last ? E.story(state, now, now) : null;
    if (s) return { s: s, fresh: true };
    s = E.story(state, E.monthStart(now, -1), now);
    return s ? { s: s, fresh: d.getDate() <= 10 } : null;
  }
  function storyCard(x) {
    var t = T();
    return h('button', 'card poster', [h('span', 'spin', svg('star')), h('div', 'name', [h('div', '', t.months[new Date(x.s.start).getMonth()]), h('div', 'soft', t.storyOf)]), h('span', 'play', [svg('play')])],
      function () { playStory(x.s); });
  }

  function slides(r) {
    var t = T(), mon = t.months[new Date(r.start).getMonth()], list = [];
    var add_ = function (look, kids) { list.push({ look: look, kids: kids }); };
    var hot = function (text) { return h('div', 'shout', text); }, line = function (text) { return h('div', 'say', text); }, cash = function (p) { var n = money(p, 'shout'); n.setAttribute('data-count', p); return n; };
    var icon = function (n) { return h('div', 'disc', svg(n)); };
    add_('a', [line(mon + ' ' + new Date(r.start).getFullYear()), hot(t.s_hi), line(t.s_hi2)]);
    var gap = r.before - r.out;
    add_('b', [line(t.s_out), cash(r.out)].concat(r.before && gap ? [line([money(Math.abs(gap)), ' ' + (gap > 0 ? t.s_less : t.s_more)])] : [],
      h('button', 'counted', t.counted, function () { closeStory(); open(counted, r.start); })));
    add_('c', [icon(r.top.c), line(t.s_top), hot(t.c[r.top.c]), line([money(r.top.a), ' · '].concat(fill(t.s_ofAll, { p: r.top.pc }))),
      h('div', 'columns', r.cats.slice(0, 5).map(function (c) { var bar = h('i'); bar.style.height = Math.max(6, Math.round(110 * c.a / r.top.a)) + 'px'; return h('div', '', [bar, svg(c.c), h('span', '', t.c[c.c])]); }))]);
    if (r.big && r.big.a) add_('d', [line(t.s_big), hot(r.big.day + ' ' + mon), line(money(r.big.a))]);
    if (r.place) add_('e', [icon('shop'), line(t.s_place), hot(r.place.who), line([r.place.n + ' ' + t.s_times + ' · ', money(r.place.a)])]);
    if (r.quiet) add_('b', [line(t.s_quiet), hot(String(r.quiet)), line(t.s_quiet2)]);
    if (r.in) add_(r.saved >= 0 ? 'c' : 'd', r.saved >= 0 ? [icon('save'), line(t.s_saved), cash(r.saved), line(t.s_saved2)] : [line(t.s_gap), cash(-r.saved), line(t.s_gap2)]);
    add_('a', [icon('star'), line(t.s_you), hot(t.types[r.type]),
      h('div', 'recap', [[t.in, r.in], [t.out, r.out]].map(function (x) { return h('div', 'row', [h('span', '', x[0]), money(x[1])]); })), h('div', 'tiny', t.s_note)]);
    return list;
  }

  function playStory(r) {
    var list = slides(r), at = 0, box = $('story');
    function show() {
      box.textContent = '';
      box.className = 'open look-' + list[at].look;
      $('toast').className = '';
      var page = h('div', 'page', list[at].kids);
      var end = at === list.length - 1;
      [h('div', 'ticks', list.map(function (_, i) { return h('i', i <= at ? 'on' : ''); })), h('div', 'row', [h('span', 'brand', T().app), iconBtn('close', T().close, closeStory)]),
        h('div', 'tile-art', [svg('star'), svg('star'), svg('star')]), page, h('button', 'goal', end ? T().done : T().next, function (e) { e.stopPropagation(); step(1); })].forEach(function (n) { box.appendChild(n); });
      if (!calm) [].forEach.call(page.querySelectorAll('[data-count]'), countUp);
    }
    function step(n) { at += n; if (at >= list.length) closeStory(); else { at = Math.max(0, at); show(); } }
    box.onclick = function (e) {
      if (e.target.closest('button')) return;
      var left = e.clientX < window.innerWidth / 3, back = document.documentElement.dir === 'rtl' ? e.clientX > window.innerWidth * 2 / 3 : left;
      if (back) step(-1); else if (at < list.length - 1) step(1);
    };
    document.body.style.overflow = 'hidden';
    show();
  }
  // Every payment behind a month's total, so it can be compared with the bank's own figure.
  function counted(box, when) {
    var t = T(), s = E.spending(state, when), group, last = '';
    [h('h1', '', t.months[new Date(s.start).getMonth()] + ' ' + new Date(s.start).getFullYear()), h('p', 'soft', t.countedHow),
      h('div', 'row fact', [h('span', '', t.out), money(s.out, 'out')])].forEach(function (n) { box.appendChild(n); });
    s.accounts.forEach(function (a) { box.appendChild(h('div', 'row fact', [h('span', '', (a.name || t.cashName) + ' (' + a.n + ')'), money(a.out)])); });
    s.list.forEach(function (x) {
      var d = dayName(x.t);
      if (d !== last) { box.appendChild(h('div', 'day', d)); box.appendChild(group = h('div')); last = d; }
      group.appendChild(entry(x));
    });
  }

  function closeStory() { $('story').className = ''; $('story').textContent = ''; document.body.style.overflow = ''; }
  function countUp(n) {
    var goal = +n.getAttribute('data-count'), start = null;
    window.requestAnimationFrame(function tick(ms) {
      if (start === null) start = ms;
      var k = Math.min(1, (ms - start) / 900), v = goal * (1 - Math.pow(1 - k, 3));
      n.textContent = E.format(k < 1 ? Math.floor(v / 100) * 100 : goal);
      if (k < 1 && n.parentNode) window.requestAnimationFrame(tick);
    });
  }

  function askCard(x) {
    if (x.why === 'app') {
      var reply = function (yes) { return function () { E.answerApp(state, x.app, yes); commit(); toast(T().saved); }; };
      return h('div', 'card ask', [h('div', 'head', [svg('ask'), h('span', '', T().isBank)]), h('p', 'big', x.src), h('div', 'msg', x.body || ''),
        btn(T().appYes, 'go', reply(true)), btn(T().appNo, '', reply(false))]);
    }
    var t = T(), answer = function (d) { return function () { E.confirm(state, x.id, d); commit(); toast(t.saved); }; };
    var out = btn(t.yesOut, x.d === 'out' && x.why !== 'twice' ? 'stop' : '', answer('out'), 'up'), inn = btn(t.yesIn, x.d === 'in' && x.why !== 'twice' ? 'go' : '', answer('in'), 'down');
    var drop = btn(t.ignore, x.why === 'unsure' ? '' : 'dark', function () { undoable(E.ignore(state, x.id)); });
    return h('div', 'card ask' + (x.why === 'fake' ? ' bad' : ''), [h('div', 'head', [svg(x.why === 'fake' ? 'warn' : 'ask'), h('span', '', t[x.why])]), h('p', '', money(x.a, 'big')),
      h('div', 'msg', [h('strong', '', accName(x) + ': '), x.body || ''])].concat(
      x.why === 'fake' ? [drop, btn(t.yesIn, '', answer('in'), 'down')] : [h('div', 'row', [out, inn]), drop]).concat(h('button', 'small-link', t.f_wrong, function () { open(report, reportEntry(x)); })));
  }

  function label(x) {
    var t = T();
    return x.kind === 'move' ? t.move : x.kind === 'cash' ? t.cash : x.kind === 'udhaar' ? t.udhaar : x.parts ? partNames(x) : t.c[x.cat] || t.c.other;
  }
  function day(ms) { var d = new Date(ms); return d.getDate() + '/' + (d.getMonth() + 1) + '/' + String(d.getFullYear()).slice(-2); }

  function accName(x) { return E.account(state, x).name || T().cashName; }
  function via(x) { return x.d === 'in' ? T().into(accName(x)) : T().from(accName(x)); }
  function route(x) {
    var o = E.find(state, x.mate), out = x.d === 'out' ? x : o, inn = x.d === 'out' ? o : x;
    if (!out || !inn) return label(x);
    var n = h('bdi', '', accName(out) + ' → ' + accName(inn));
    n.dir = 'ltr';                                // bank names are in English letters, so the arrow must run left to right in Urdu too
    return n;
  }

  function entry(x) {
    var small = (x.who || x.mate ? [label(x)] : []).concat(x.mate ? [] : [via(x)], x.f ? [T().fee + ' ' + E.format(x.f)] : []).join(' · ');
    return h('button', 'item', [badge(x.kind === 'normal' ? x.cat : x.kind), h('div', 'name', [h('div', '', x.mate ? route(x) : x.who || label(x)), small ? h('div', 'soft', small) : null]),
      h('span', x.kind === 'normal' ? x.d : 'soft', h('span', 'money', (x.kind === 'move' ? '' : x.d === 'in' ? '+ ' : '− ') + E.format(x.a)))], function () { open(edit, x.id); });
  }

  function udhaar(a) {
    var t = T(), list = E.people(state);
    if (!list.length) { a.appendChild(empty(t.noUdhaar)); return; }
    a.appendChild(h('div', 'card list', list.map(function (p) {
      var side = p.bal > 0 ? t.owesMe : p.bal < 0 ? t.iOwe : t.clear;
      return h('button', 'item', [h('span', 'icon k-udhaar', p.who.charAt(0).toUpperCase()), h('div', 'name', [h('div', '', p.who), h('div', 'soft', side)]), money(Math.abs(p.bal), p.bal > 0 ? 'in' : p.bal < 0 ? 'out' : 'soft')],
        function () { open(person, p.who); });
    })));
  }

  // ---------- sheets ----------
  function open(fn, arg) {
    sheet = fn;
    $('toast').className = '';
    var s = $('sheet'), box = h('div'), head = h('div', 'row');
    s.textContent = '';
    fn(box, arg);
    head.appendChild(box.firstChild);          // every sheet starts with its title
    head.appendChild(iconBtn('close', T().close, close));
    box.insertBefore(head, box.firstChild);
    s.onclick = function (e) { if (e.target === s) close(); };
    s.appendChild(box);
    s.className = 'open';
    s.scrollTop = 0;
    document.body.style.overflow = 'hidden';
    var f = box.querySelector('[data-focus]');
    if (f) f.focus();
  }
  function close() { sheet = null; $('sheet').className = ''; $('sheet').textContent = ''; document.body.style.overflow = ''; }

  function tiles(cats, on, tap) {
    return h('div', 'tiles', cats.map(function (c) { return h('button', 'tile' + (c === on ? ' on' : ''), [badge(c), T().c[c]], function () { tap(c); }); }));
  }
  function saved(x) { close(); commit(); if (state.simple) phone.speak(D.say(T().v_saved, { a: rupees(x.a) }), state.lang); toast(T().saved + '  ' + E.format(x.a), function () { E.remove(state, x.id); commit(); }); }

  // d: 'in' or 'out'; from the calendar also the day it belongs to.
  function add(box, d) {
    var when = 0;
    if (d.d) { when = d.t; d = d.d; }
    var amount = input('amount', 'Rs', true);
    amount.setAttribute('data-focus', '');
    var pick = accountPick(d);
    [h('h1', d, T()[d]), when ? h('p', 'soft', dayName(when)) : null, h('p', '', T().howMuch), amount, h('div', 'chips quick', [50, 100, 200, 500, 1000, 5000].map(function (r) { return h('button', '', String(r), function () { amount.value = String(r); amount.classList.remove('bad'); }); })), pick.n, h('p', '', T().whatFor),
      tiles(d === 'out' ? E.OUT_CATS : E.IN_CATS, '', function (c) {
        var a = amountOf(amount);
        if (a) saved(E.addByHand(state, { a: a, d: d, cat: c, from: pick.k, t: when }));
      })].forEach(function (n) { if (n) box.appendChild(n); });
  }

  // Which wallet or bank it was. n is missing while there is only cash.
  function accountPick(d) {
    var r = { k: 'cash', n: null }, known = E.wallets(state, Date.now()).filter(function (w) { return w.k !== 'cash'; }).slice(0, 5);
    if (known.length) r.n = h('div', 'chips', [{ k: 'cash', name: T().cashName }].concat(known).map(function (w) {
      return h('button', w.k === r.k ? 'on' : '', d === 'in' ? T().into(w.name) : T().from(w.name), function (e) {
        r.k = w.k;
        [].forEach.call(r.n.children, function (c) { c.className = c === e.currentTarget ? 'on' : ''; });
      });
    }));
    return r;
  }

  function addUdhaar(box, o) {
    var t = T(), who = input('', t.person), amount = input('amount', 'Rs', true);
    who.maxLength = 40; who.value = o.who || '';
    (o.who ? amount : who).setAttribute('data-focus', '');
    var put = function (d) {
      return function () {
        who.classList.toggle('bad', !who.value.trim());
        if (!who.value.trim()) { who.focus(); return; }
        var a = amountOf(amount);
        if (a) saved(E.addByHand(state, { a: a, d: d, kind: 'udhaar', who: who.value }));
      };
    };
    var names = o.who ? null : h('div', 'tiles names', E.people(state).slice(0, 6).map(function (p) { return h('button', 'tile', p.who, function () { who.value = p.who; amount.focus(); }); }));
    [h('h1', '', t.addUdhaar), who, names, amount, h('div', 'row', [btn(t.gave, o.d === 'out' ? 'stop' : '', put('out'), 'up'), btn(t.got, o.d === 'in' ? 'go' : '', put('in'), 'down')])]
      .forEach(function (n) { if (n) box.appendChild(n); });
  }

  function edit(box, id) {
    var x = E.find(state, id), t = T();
    box.appendChild(h('h1', '', x.mate ? route(x) : x.who || label(x)));
    box.appendChild(h('p', '', money(x.a, 'big ' + (x.kind === 'normal' ? x.d : ''))));
    box.appendChild(h('p', 'soft', label(x) + ' · ' + day(x.t)));
    if (!x.mate) box.appendChild(h('div', 'source', [walletBadge(E.account(state, x)), h('div', 'name', [h('div', 'soft', x.d === 'in' ? t.cameInto : t.paidFrom), h('div', '', accName(x))])]));
    if (x.parts) {
      box.appendChild(h('p', '', t.p_parts));
      x.parts.forEach(function (p) { box.appendChild(h('div', 'row fact', [h('span', '', t.c[p.cat]), money(p.a)])); });
      box.appendChild(btn(t.p_undo, '', function () { E.unsplit(state, id); commit(); open(edit, id); }));
    }
    if (x.kind === 'normal' && x.d === 'out' && x.a >= 200) box.appendChild(btn(t.p_split, '', function () { open(splitForm, id); }, 'split'));
    if (x.kind === 'normal' && !x.parts) {
      box.appendChild(h('p', '', t.change));
      box.appendChild(tiles(x.d === 'out' ? E.OUT_CATS : E.IN_CATS, x.cat, function (c) {
        var later = E.setCategory(state, id, c);
        close(); commit();
        toast(c === 'smoke' && x.who ? fill(later ? t.g_later : t.g_once, { s: '\u2068' + Habits.vendor(x.who) + '\u2069' }).join('') : t.saved);
      }));
    }
    if (x.kind === 'normal') box.appendChild(btn(x.d === 'out' ? t.wasIn : t.wasOut, '', function () { E.flip(state, id); close(); commit(); toast(t.saved, function () { E.flip(state, id); commit(); }); }));
    if (x.src !== 'hand' && x.src !== 'file') box.appendChild(btn(t.f_wrong, '', function () { open(report, reportEntry(x)); }));
    box.appendChild(btn(t.del, '', function () { close(); del(x); }));
  }
  function del(x) { undoable(E.remove(state, x.id)); }
  function undoable(gone) { commit(); toast(T().deleted, function () { state.tx = state.tx.concat(gone); commit(); }); }

  function settings(box) {
    var t = T();
    [h('h1', '', t.settings), langSwitch(function () { open(settings); }),
      btn(state.simple ? t.s_simple : t.s_simpleOff, state.simple ? 'go' : '', function () { state.simple = state.simple ? 0 : 1; if (['home', 'plan', 'udhaar'].indexOf(tab) < 0) tab = 'home'; commit(); open(settings); }), h('p', 'soft', t.s_simpleHow),
      phone.canPin() ? btn(t.w_add, '', function () { phone.pinWidget(); }) : h('p', 'soft', t.w_add + '. ' + t.w_addHow),
      btn(state.plan ? t.editPlan : t.makePlan, '', function () { open(planForm); }), h('h2', '', t.set_auto),
      phone.hasSms() ? h('p', '', '✓ ' + t.smsOn) : btn(t.smsOff, '', function () { close(); state.smsAsked = false; render(); }),
      btn(t.stAdd, '', function () { open(statementHelp); }),
      btn(t.check, '', function () { open(connection); }),
      state.goals.length ? btn(state.warn === 1 && phone.canWarn() ? t.w_on : t.w_off, '', function () {
        if (state.warn === 1 && phone.canWarn()) { setWarn(2); open(settings); toast(t.w_stopped); } else { close(); phone.askWarn(); }
      }) : null,
      state.bills.length || state.coms.length ? btn(state.remind === 1 && phone.canRemind() ? t.r_on : t.r_off, '', function () {
        if (state.remind === 1 && phone.canRemind()) { state.remind = 2; commit(); open(settings); } else { close(); askRemind(); }
      }) : null,
      h('h2', '', t.set_help), btn(t.l_title, '', function () { open(lockForm); }, 'lock'), btn(t.backup, '', backup), btn(t.restore, '', restore),
      h('p', 'soft', state.saved ? fill(t.k_last, { d: dayName(state.saved) }).join('') : t.k_never), h('p', 'soft', t.backupNote), h('p', 'soft', fill(t.ver, { n: VERSION }).join('')), h('p', 'soft', t.mapNote)].forEach(function (n) { if (n) box.appendChild(n); });
  }
  function restore() { phone.importFile(); }

  // ---------- bank app alerts and SMS ----------
  function tellBanks() {
    var on = Object.keys(Banks.APPS).filter(function (a) { return state.apps[a] !== 0; });
    Object.keys(state.apps).forEach(function (a) { if (state.apps[a] && on.indexOf(a) < 0) on.push(a); });
    phone.setBanks(on.join(' '));
  }
  function readNotes() {
    if (broken || !phone.hasNotes()) return;
    tellBanks();
    var changed = !state.noteAsked, got = JSON.parse(phone.readNotes());
    state.noteAsked = true;
    if (got.n) E.addMessages(state, got.list);
    // Forget the waiting alerts only once they are safely in the saved ledger.
    if ((got.n || changed) && commit() && got.n) phone.forgetNotes(got.n);
  }
  function readSms() {
    if (!phone.hasSms() || broken) return;
    var from = state.lastSms || Date.now() - 60 * 86400000, changed = false;
    for (var i = 0; i < 50; i++) {
      var list = JSON.parse(phone.readSms(String(from)));
      if (!list.length) break;
      E.addMessages(state, list);
      changed = true;
      from = list[list.length - 1].t;
      if (state.lastSms < from) state.lastSms = from;
    }
    if (changed) commit();
  }

  // Opened from a home screen button or a reminder.
  function started() {
    var want = phone.takeStart();
    if (want === 'out' || want === 'in') { closeStory(); open(add, want); return true; }
    if (want === 'due') { closeStory(); close(); tab = 'home'; render(); window.scrollTo(0, 0); return true; }
    return false;
  }

  // Called by the Android side.
  window.App = {
    files: takeFiles,
    reading: function () { if (state && state.lang) toast(T().stReading); },
    resume: function () {
      if (phone.locked()) { lockScreen(); return; }
      if (lockShown) { opened(); return; }
      if (!state) return;
      if (warnBlocked && state && phone.canWarn()) window.App.warnAnswer();     // allowed in phone settings
      hold = true;
      if (state && state.lang && !state.smsAsked && phone.hasSms()) { window.App.smsAnswer(); hold = false; return; }   // allowed in phone settings
      if (state && !broken && E.refreshPlan(state, Date.now())) commit(); if (state && state.lang && state.smsAsked) { readNotes(); readSms(); }
      takeFiles();
      hold = false;
      if (!state.lang || broken) return;
      if (state.smsAsked && state.noteAsked && started()) return;
      if (!moment() && !sheet && !$('story').className && tab === 'home') render();       // what is due changes with the day
    },
    smsAnswer: function () {
      // Refused, or blocked by Android: stay here and explain. "I will write it myself" moves on.
      if (!phone.hasSms()) { smsBlocked = true; render(); return; }
      smsBlocked = false; state.smsAsked = true; commit(); readNotes(); readSms(); },
    unlocked: function () { if (lockShown) opened(); },
    pinReset: function () { opened(); toast(T().l_off); },
    noReset: function () { var n = document.querySelector('#lock .pinsay'); if (n) n.textContent = STRINGS.en.l_noReset + ' · ' + STRINGS.ur.l_noReset; },
    noVoice: function () { toast(T().noVoice); },
    warnAnswer: function () {
      if (wantRemind) {
        wantRemind = false;
        state.remind = phone.canRemind() ? 1 : 2; commit(); toast(state.remind === 1 ? T().r_ready : T().w_blocked);
        return;
      }
      if (!phone.canWarn()) { warnBlocked = true; render(); return; }
      setWarn(1); if (phone.hasNotes()) toast(T().w_ready); },
    back: function () {
      if (lockShown || !state) return false;
      if ($('story').className) { closeStory(); return true; }
      if (sheet) { close(); return true; }
      if (tab !== 'home') { tab = 'home'; render(); return true; }
      return false;
    },
    exported: function (ok) { if (ok) { state.saved = Date.now(); commit(); if (sheet === settings) open(settings); } toast(ok ? T().backupOk : T().failed); },
    imported: function (text) {
      var s = E.readBackup(text);
      if (!s) { toast(T().bad); return; }
      close();
      var old = state, wasBroken = broken;
      state = s; broken = false; commit();
      toast(T().restoreOk, wasBroken ? null : function () { state = old; commit(); });
    }
  };

  // Lets the same screens run in a computer browser with made-up messages.
  function demoPhone() {
    var files = [], picks = 0;
    // The same statement as a locked PDF, already turned into words and places. The password is 1234.
    function demoPdf() {
      var X = [20, 130, 230, 480, 560];
      return JSON.stringify([Statement.cells(demoStatement()).map(function (r, i) {
        return { y: 20 + i * 24, s: 10, w: r.map(function (c, k) { return [X[k], X[k] + c.length * 5, c]; }) };
      })]);
    }
    // Two made-up months in the layout NayaPay is believed to use.
    function demoStatement() {
      var bal = 12000, out = ['TIMESTAMP,TYPE,DESCRIPTION,AMOUNT,BALANCE'], names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      [[-3, 2, 'Raast In', 'Incoming fund transfer from ACME Textiles', 45000], [-3, 3, 'Raast Out', 'Outgoing fund transfer to House Rent', -15000], [-3, 9, 'Online Transaction', 'Paid to Foodpanda', -1450], [-3, 17, 'Online Transaction', 'Paid to Daraz', -2300],
        [-2, 2, 'Raast In', 'Incoming fund transfer from ACME Textiles', 45000], [-2, 3, 'Raast Out', 'Outgoing fund transfer to House Rent', -15000], [-2, 12, 'Online Transaction', 'Paid to Careem', -620], [-2, 20, 'Mobile Top-up', 'Mobile top-up purchased|Zong', -500], [-2, 24, 'Online Transaction', 'Paid to Imtiaz Super Market', -6800]
      ].forEach(function (x) {
        var d = new Date(E.monthStart(Date.now(), x[0]));
        bal += x[4];
        out.push(('0' + x[1]).slice(-2) + ' ' + names[d.getMonth()] + ' ' + d.getFullYear() + ' 03:15 PM,' + x[2] + ',"' + x[3] + '","' + x[4] + '","' + bal + '"');
      });
      return out.join('\n');
    }
    var on = false, notes = false, now = Date.now(), m = 60000, d = 86400000;
    var fake = [
      ['Meezan', 'PKR 45,000.00 credited to your account 0123 from ACME TEXTILES as salary. Balance PKR 47,310.00', 9 * d],
      ['UBL', 'Cash withdrawal of Rs.10,000 from ATM LIBERTY MARKET. Charges Rs.23.44. Available balance Rs.37,000', 8 * d],
      ['8558', 'You have sent Rs 3000.00 to SANA BIBI. Fee: Rs 15.50. Balance: Rs 200.00. Trx ID 55667788990', 5 * d],
      ['3737', 'Trx ID 22334455667. Rs. 4,500.00 paid to K-Electric. Fee: Rs. 0.00.', 3 * d],
      ['HBL', 'PKR 2,500.00 has been debited from your A/C at IMTIAZ SUPER MARKET. Avl Bal: PKR 14,200.50', 2 * d],
      ['KE', 'Your payment of Rs. 4,500 has been received. Thank you.', 3 * d - 60 * m],
      ['+923451234567', 'You have received Rs. 25,000 from JazzCash by mistake please return. TID 99887766554', 30 * m]
      , ['HBL', 'PKR 1,500.00 has been debited from your A/C. Avl Bal: PKR 12,700.50', 41 * m]
    ].map(function (x) { return { s: x[0], b: x[1], t: now - x[2] }; }).concat([
      [1, 'Meezan', 'PKR 45,000.00 credited to your account 0123 from ACME TEXTILES as salary.'], [2, 'HBL', 'PKR 15,000.00 has been debited from your A/C for HOUSE RENT.'],
      [4, 'HBL', 'PKR 3,200.00 has been debited from your A/C at IMTIAZ SUPER MARKET.'], [6, '3737', 'Rs. 3,900.00 paid to K-Electric.'], [9, 'HBL', 'PKR 640.00 has been debited from your A/C at QUETTA CAFE.'],
      [12, 'HBL', 'PKR 2,850.00 has been debited from your A/C at IMTIAZ SUPER MARKET.'], [15, 'Alfalah', 'Your card was charged PKR 2,499 at DARAZ.'], [15, '8558', 'You have sent Rs 2,000.00 to SANA BIBI.'],
      [18, 'HBL', 'PKR 780.00 has been debited from your A/C at QUETTA CAFE.'], [21, 'HBL', 'PKR 1,500.00 has been debited from your A/C at PSO PETROL PUMP.'], [25, 'HBL', 'PKR 3,400.00 has been debited from your A/C at IMTIAZ SUPER MARKET.'], [27, 'HBL', 'PKR 560.00 has been debited from your A/C at QUETTA CAFE.']
    ].map(function (x) { return { s: x[1], b: x[2], t: E.monthStart(now, -1) + (x[0] - 1) * d + 13 * 60 * m }; })).sort(function (a, b) { return a.t - b.t; });
    var alerts = [
      ['com.nayapay.app', 'NayaPay', 'Money received. You\u2019ve received PKR 1,500 from Ali Raza', 40 * m],
      ['com.base.bankalfalah', 'Alfa', 'Transaction alert. PKR 899 spent at FOODPANDA with your card', 90 * m],
      ['com.hbl.android.hblmobilebanking', 'HBL Mobile', 'You paid PKR 1,150.00 to KFC GULBERG', 26 * 60 * m],
      ['com.hbl.android.hblmobilebanking', 'HBL Mobile', 'You paid PKR 2,500.00 to Imtiaz Super Market', 2 * d - m],
      ['com.sadapay.app', 'SadaPay', 'You received 5,000 in your wallet from HBL', 3 * 60 * m],
      ['com.sadapay.app', 'SadaPay', 'Enjoy your meal! PKR 450 went to Savour Foods', 5 * 60 * m],
      ['pk.newwallet.app', 'NewWallet', 'You sent PKR 700 to Bilal Ahmed', 20 * m]
    ].map(function (x) { return { p: x[0], s: x[1], b: x[2], t: now - x[3] }; });
    var warn = false, open_ = false, tries = 0, pin = function () { return localStorage.getItem('hisaab-pin') || ''; };
    return {
      hasLock: function () { return !!pin(); }, locked: function () { return !!pin() && !open_; }, setPin: function (p) { localStorage.setItem('hisaab-pin', p); open_ = true; }, clearPin: function () { localStorage.removeItem('hisaab-pin'); },
      tryPin: function (p) { if (p === pin()) { open_ = true; tries = 0; return 0; } return ++tries >= 5 ? 30 : -1; }, canFinger: function () { return true; }, fingerOn: function () { return localStorage.getItem('hisaab-finger') === '1'; }, setFinger: function (v) { localStorage.setItem('hisaab-finger', v ? '1' : ''); },
      askFinger: function () {}, resetPin: function () { window.App.noReset(); }, share: function (s) { window.shared = s; }, speak: function (s) { window.spoken = s; }, setDues: function (s) { window.dues = JSON.parse(s); }, canRemind: function () { return warn; },
      takeStart: function () { var w = window.start || ''; window.start = ''; return w; }, canPin: function () { return true; }, pinWidget: function () {},
      canWarn: function () { return warn; }, askWarn: function () { warn = true; window.App.warnAnswer(); }, warnSettings: function () { warn = true; window.App.resume(); }, setWarn: function () {}, takeGoal: function () { return ''; },
      load: function () { return localStorage.getItem('hisaab') || ''; },
      save: function (s) { localStorage.setItem('hisaab', s); return true; },
      hasSms: function () { return on; },
      askSms: function () { on = true; window.App.smsAnswer(); },
      readSms: function (t) { return JSON.stringify(fake.filter(function (x) { return x.t > +t; })); },
      hasNotes: function () { return notes; }, askNotes: function () { notes = true; window.App.resume(); }, appInfo: function () {}, setBanks: function () {}, takeFiles: function () { var f = files; files = []; return JSON.stringify(f); },
      pickStatements: function () { files = [picks++ ? { name: 'statement.pdf', locked: 'new' } : { name: 'statement.csv', text: demoStatement() }]; window.App.files(); },
      unlock: function (p) { files = [p === '1234' ? { name: 'statement.pdf', pdf: demoPdf() } : { name: 'statement.pdf', locked: 'wrong' }]; setTimeout(window.App.files, 300); }, dropLocked: function () {}, askBattery: function () {},
      noteHealth: function () { return JSON.stringify({ on: notes, live: true, seen: now, free: false }); }, forgetNotes: function () { alerts = []; },
      readNotes: function () { return JSON.stringify({ n: alerts.length, list: alerts }); },
      exportFile: function () { window.App.exported(true); }, importFile: function () { window.App.imported(''); }
    };
  }

  function boot() {
    var text = phone.load();
    state = text ? E.readBackup(text) : E.newState();
    if (!state) { broken = true; state = E.newState(); }
    else if (E.refreshPlan(state, Date.now())) save();
    render();
  }
  if (!phone.locked()) boot();
  window.App.resume();
})();
