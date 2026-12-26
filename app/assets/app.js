(function () {
  'use strict';
  var E = window.Engine, phone = window.Phone || demoPhone();
  var state, tab = 'home', sheet = null, shown = 30, toastTimer, broken = false, smsBlocked = false;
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
  function money(p, cls) { return h('span', 'money ' + (cls || ''), E.format(p)); }
  function input(cls, label, numeric) {
    var n = h('input', 'field ' + cls);
    n.placeholder = label; n.setAttribute('aria-label', label); n.autocomplete = 'off';
    if (numeric) { n.inputMode = 'decimal'; n.type = 'text'; n.maxLength = 13; }
    return n;
  }
  function amountOf(field) {
    // Urdu and Arabic keyboards type their own digits.
    var v = field.value.replace(/[۰-۹]/g, function (c) { return c.charCodeAt(0) - 0x6f0; }).replace(/[٠-٩]/g, function (c) { return c.charCodeAt(0) - 0x660; });
    var p = E.toPaisa(v);
    field.classList.toggle('bad', !p);
    if (!p) field.focus();
    return p;
  }

  function save() {
    if (broken) return false;
    if (phone.save(JSON.stringify(state))) return true;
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
    var a = $('app');
    a.textContent = '';
    if (broken) { a.appendChild(h('div', 'card ask', [h('p', '', STRINGS.ur.corrupt), h('p', '', STRINGS.en.corrupt), btn(T().restore, '', restore)])); return; }
    if (!state.lang) { firstRun(a); return; }
    a.appendChild(h('div', 'row top', [h('h1', '', tab === 'home' || !state.smsAsked || !state.noteAsked ? T().app : T()[tab]),
      h('div', '', [langSwitch(), state.smsAsked && state.noteAsked ? iconBtn('gear', T().settings, function () { open(settings); }) : null])]));
    if (!state.smsAsked) { smsAsk(a); return; }
    if (!state.noteAsked) { noteAsk(a); return; }
    ({ home: home, plan: plan, udhaar: udhaar })[tab](a);
    a.appendChild(dock());
  }
  function btn(text, cls, tap, icon) { return h('button', 'btn ' + (cls || ''), [icon ? svg(icon) : null, text], tap); }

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
    var actions = tab !== 'udhaar'
      ? [btn(T().out, 'stop', function () { open(add, 'out'); }, 'up'), btn(T().in, 'go', function () { open(add, 'in'); }, 'down')]
      : [btn(T().gave, 'stop', function () { open(addUdhaar, { d: 'out' }); }, 'up'), btn(T().got, 'go', function () { open(addUdhaar, { d: 'in' }); }, 'down')];
    var d = h('div', '', h('div', '', [h('div', 'row', actions), h('div', 'row', [t('home'), t('plan'), t('udhaar')])]));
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

    var tale = storyMonth();
    if (tale && tale.fresh) a.appendChild(storyCard(tale));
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

    var own = E.wallets(state, Date.now());
    if (own.length) {
      a.appendChild(h('h2', '', t.wallets));
      a.appendChild(h('div', 'card list', own.map(function (w) {
        return h('button', 'item', [walletBadge(w), h('div', 'name', [h('div', '', w.name || t.cashName), h('div', 'soft', w.in || w.out ? [w.in ? '↓ ' : null, w.in ? money(w.in, 'in') : null, w.in && w.out ? '\u00a0\u00a0\u00a0' : null, w.out ? '↑ ' : null, w.out ? money(w.out, 'out') : null] : '\u00a0')]),
          w.bal === null ? h('span', 'soft setbal', t.setBal) : money(w.bal, w.bal < 0 ? 'out' : '')], function () { open(wallet, w); });
      })));
    }

    a.appendChild(btn(t.stAdd, 'line-btn', function () { open(statementHelp); }));

    var cats = Object.keys(s.cats).sort(function (p, q) { return s.cats[q] - s.cats[p]; });
    if (cats.length) {
      a.appendChild(h('h2', '', t.where));
      a.appendChild(h('div', 'card list', cats.map(function (c) {
        var fill = h('i');
        fill.style.width = Math.max(2, Math.round(100 * s.cats[c] / s.cats[cats[0]])) + '%';
        return h('div', 'item', [badge(c), h('div', 'name', [h('div', '', t.c[c]), h('div', 'bar', fill)]), money(s.cats[c])]);
      })));
    }
    if (tale && !tale.fresh) a.appendChild(storyCard(tale));
    a.appendChild(h('h2', '', t.recent));
    var list = state.tx.filter(function (x) { return !x.why && !(x.mate && x.d === 'in'); }).sort(function (p, q) { return q.t - p.t; });
    if (!list.length) a.appendChild(empty(t.none));
    var group, last = '';
    list.slice(0, shown).forEach(function (x) {
      var d = dayName(x.t);
      if (d !== last) { a.appendChild(h('div', 'day', d)); group = h('div', 'card list'); a.appendChild(group); last = d; }
      group.appendChild(entry(x));
    });
    if (list.length > shown) a.appendChild(btn(t.more, '', function () { shown += 50; render(); }));
  }

  function empty(text) { return h('div', 'card empty', [badge('udhaar'), text]); }
  function dayName(ms) {
    var n = new Date(), y = new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1).getTime();
    return day(ms) === day(n.getTime()) ? T().today : day(ms) === day(y) ? T().yesterday : day(ms);
  }

  // ---------- banks and wallets ----------
  function walletBadge(w) {
    if (w.k === 'cash') return badge('cash');
    var n = 0, i;
    for (i = 0; i < w.k.length; i++) n = (n * 31 + w.k.charCodeAt(i)) % 7;
    var short = /^[A-Z]{2,4}\b/.exec(w.name);
    return h('span', 'icon tag k-' + ['load', 'travel', 'shop', 'school', 'family', 'food', 'home'][n], short ? short[0] : w.name.charAt(0).toUpperCase());
  }

  function wallet(box, w) {
    var t = T(), amount = input('amount', 'Rs', true);
    box.appendChild(h('h1', '', w.name || t.cashName));
    if (w.sms) {
      box.appendChild(h('p', '', t.whichBank));
      box.appendChild(h('div', 'chips wrap', Object.keys(Banks.NAMES).map(function (k) {
        return h('button', '', Banks.NAMES[k], function () { state.links[w.sms] = k; if (state.bal[w.k]) { state.bal[k] = state.bal[w.k]; delete state.bal[w.k]; } close(); commit(); toast(t.saved); });
      })));
    }
    if (w.bal !== null) { box.appendChild(h('p', 'soft', t.about)); box.appendChild(money(w.bal, 'big')); }
    [h('p', '', t.balNow), amount, h('p', 'soft', t.balTip), btn(t.save, 'go', function () {
      var zero = /^[0۰٠]+$/.test(amount.value.trim()), a = zero ? 0 : amountOf(amount);
      if (!a && !zero) return;
      state.bal[w.k] = { a: a, t: Date.now() };
      close(); commit(); toast(t.saved);
    })].forEach(function (n) { box.appendChild(n); });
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
    [h('h1', '', x.s), h('div', 'msg', x.b), h('p', '', t.howMuch), amount, h('div', 'row', [btn(t.yesOut, 'stop', put('out'), 'up'), btn(t.yesIn, 'go', put('in'), 'down')])]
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

    var good = !v.worst, tip = good ? (v.tight ? t.tipTight : t.tipOk) : t.c[v.worst.c] + ' ' + (v.worst.state === 'over' ? t.tipOver : t.tipFast);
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
    add_('c', [icon(r.top.c), line(t.s_top), hot(t.c[r.top.c]), line([money(r.top.a), ' · ' + r.top.pc + '% ' + t.s_ofAll]),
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
    var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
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
      x.why === 'fake' ? [drop, btn(t.yesIn, '', answer('in'), 'down')] : [h('div', 'row', [out, inn]), drop]));
  }

  function label(x) {
    var t = T();
    return x.kind === 'move' ? t.move : x.kind === 'cash' ? t.cash : x.kind === 'udhaar' ? t.udhaar : t.c[x.cat] || t.c.other;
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
        function () { open(addUdhaar, { d: p.bal > 0 ? 'in' : 'out', who: p.who }); });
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
  function saved(x) { close(); commit(); toast(T().saved + '  ' + E.format(x.a), function () { E.remove(state, x.id); commit(); }); }

  function add(box, d) {
    var amount = input('amount', 'Rs', true);
    amount.setAttribute('data-focus', '');
    var from = 'cash', known = E.wallets(state, Date.now()).filter(function (w) { return w.k !== 'cash'; }).slice(0, 5);
    var pick = known.length ? h('div', 'chips', [{ k: 'cash', name: T().cashName }].concat(known).map(function (w) {
      return h('button', w.k === from ? 'on' : '', d === 'in' ? T().into(w.name) : T().from(w.name), function (e) {
        from = w.k;
        [].forEach.call(pick.children, function (c) { c.className = c === e.currentTarget ? 'on' : ''; });
      });
    })) : null;
    [h('h1', d, T()[d]), h('p', '', T().howMuch), amount, pick, h('p', '', T().whatFor),
      tiles(d === 'out' ? E.OUT_CATS : E.IN_CATS, '', function (c) {
        var a = amountOf(amount);
        if (a) saved(E.addByHand(state, { a: a, d: d, cat: c, from: from }));
      })].forEach(function (n) { if (n) box.appendChild(n); });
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
    if (x.kind === 'normal') {
      box.appendChild(h('p', '', t.change));
      box.appendChild(tiles(x.d === 'out' ? E.OUT_CATS : E.IN_CATS, x.cat, function (c) { E.setCategory(state, id, c); close(); commit(); toast(t.saved); }));
    }
    if (x.kind === 'normal') box.appendChild(btn(x.d === 'out' ? t.wasIn : t.wasOut, '', function () { E.flip(state, id); close(); commit(); toast(t.saved, function () { E.flip(state, id); commit(); }); }));
    box.appendChild(btn(t.del, '', function () { close(); del(x); }));
  }
  function del(x) { undoable(E.remove(state, x.id)); }
  function undoable(gone) { commit(); toast(T().deleted, function () { state.tx = state.tx.concat(gone); commit(); }); }

  function settings(box) {
    var t = T();
    [h('h1', '', t.settings), langSwitch(function () { open(settings); }),
      btn(state.plan ? t.editPlan : t.makePlan, 'go', function () { open(planForm); }),
      phone.hasSms() ? h('p', '', '✓ ' + t.smsOn) : btn(t.smsOff, '', function () { close(); state.smsAsked = false; render(); }),
      btn(t.stAdd, '', function () { open(statementHelp); }),
      btn(t.check, '', function () { open(connection); }),
      btn(t.backup, '', function () { phone.exportFile(JSON.stringify(state)); }), btn(t.restore, '', restore),
      h('p', 'soft', t.backupNote)].forEach(function (n) { box.appendChild(n); });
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

  // Called by the Android side.
  window.App = {
    files: takeFiles,
    reading: function () { if (state && state.lang) toast(T().stReading); },
    resume: function () {
      if (state && state.lang && !state.smsAsked && phone.hasSms()) { window.App.smsAnswer(); return; }   // allowed in phone settings
      if (state && !broken && E.refreshPlan(state, Date.now())) commit(); if (state && state.lang && state.smsAsked) { readNotes(); readSms(); }
      takeFiles();
    },
    smsAnswer: function () {
      // Refused, or blocked by Android: stay here and explain. "I will write it myself" moves on.
      if (!phone.hasSms()) { smsBlocked = true; render(); return; }
      smsBlocked = false; state.smsAsked = true; commit(); readNotes(); readSms(); },
    back: function () {
      if ($('story').className) { closeStory(); return true; }
      if (sheet) { close(); return true; }
      if (tab !== 'home') { tab = 'home'; render(); return true; }
      return false;
    },
    exported: function (ok) { toast(ok ? T().backupOk : T().failed); },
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
      ['com.hbl.android.hblmobilebanking', 'HBL Mobile', 'You paid PKR 2,500.00 to Imtiaz Super Market', 2 * d - m],
      ['com.sadapay.app', 'SadaPay', 'You received 5,000 in your wallet from HBL', 3 * 60 * m],
      ['com.sadapay.app', 'SadaPay', 'Enjoy your meal! PKR 450 went to Savour Foods', 5 * 60 * m],
      ['pk.newwallet.app', 'NewWallet', 'You sent PKR 700 to Bilal Ahmed', 20 * m]
    ].map(function (x) { return { p: x[0], s: x[1], b: x[2], t: now - x[3] }; });
    return {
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
      exportFile: function () { window.App.exported(false); }, importFile: function () { window.App.imported(''); }
    };
  }

  var text = phone.load();
  state = text ? E.readBackup(text) : E.newState();
  if (!state) { broken = true; state = E.newState(); }
  else if (E.refreshPlan(state, Date.now())) save();
  render();
  window.App.resume();
})();
