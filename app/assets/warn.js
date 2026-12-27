/* After a payment alert, while Hisaab is closed: works out which goals just lost money and what to say about it.
 * It only reads the ledger. The alerts stay waiting until Hisaab is opened, which then writes them down as usual. */
(function (root) {
  'use strict';
  var node = typeof module !== 'undefined' && module.exports;
  var E = node ? require('./engine.js') : root.Engine, H = node ? require('./habits.js') : root.Habits;
  var RECENT = 12 * 3600000;                                  // an alert that arrives days late is no longer a warning

  // Keeps "Rs 650" and shop names in order inside an Urdu sentence.
  function iso(s) { return '\u2068' + s + '\u2069'; }
  function say(text, parts) { return text.replace(/\{(\w)\}/g, function (_, k) { return parts[k]; }); }
  function money(p) { return iso(E.format(p)); }

  function message(t, g, v, fresh) {
    var name = g.name ? iso(g.name) : t.hb[g.k], shop = v.last.a === fresh ? H.vendor(v.last.who) : '';
    var title = v.level === 'over' ? t.w_over : !v.left ? t.w_none : v.level === 'near' ? t.w_near : t.w_left;
    var next = v.level === 'over' ? t.w_broke : v.left < v.last.a ? t.w_again : v.perDay ? t.g_fineDay : t.w_part;
    return { k: g.k, level: v.level, pc: Math.min(100, Math.round(100 * v.ratio)), title: say(title, { g: name, a: money(Math.abs(v.left)) }),
      text: say(shop ? t.w_took : t.w_spent, { s: iso(shop), a: money(fresh) }) + ' ' + say(next, { a: money(v.perDay), p: Math.floor(100 * v.ratio) }) };
  }

  /* warned: what was already said since the ledger was last saved, {goal: {m: month, a: spent}}.
   * Android forgets it on every save, because by then the ledger itself holds those payments. */
  function check(strings, ledger, list, warned, now) {
    var state = ledger ? E.readBackup(ledger) : null, show = [], said = {};
    if (!state || state.warn !== 1 || !state.goals.length) return { show: show, warned: warned };
    var month = E.monthStart(now), t = strings[state.lang || 'en'];
    var before = state.goals.map(function (g) { return H.view(state, g, now).spent; });
    E.addMessages(state, list);
    state.goals.forEach(function (g, i) {
      var v = H.view(state, g, now), old = warned['$' + g.k], base = old && old.m === month ? Math.max(old.a, before[i]) : before[i];
      if (v.spent > base && v.last.t >= now - RECENT) { show.push(message(t, g, v, v.spent - base)); base = v.spent; }
      if (base > before[i]) said['$' + g.k] = { m: month, a: base };
    });
    return { show: show, warned: said };
  }

  function run(phone, strings, now) {
    var r = null;
    try {
      var text = phone.load(), state = text ? E.readBackup(text) : null, list = JSON.parse(phone.readNotes()).list;
      if (state) list = list.concat(JSON.parse(phone.readSms(String(state.lastSms || now - RECENT))));
      r = check(strings, text, list, JSON.parse(phone.warned() || '{}'), now);
    } catch (e) { /* no warning is better than a wrong one */ }
    phone.tell(JSON.stringify(r ? r.show : []), JSON.stringify(r ? r.warned : {}));
  }

  var api = { check: check, run: run };
  if (node) module.exports = api;
  else { root.Warn = api; if (root.Phone) run(root.Phone, root.STRINGS, Date.now()); }
})(this);
