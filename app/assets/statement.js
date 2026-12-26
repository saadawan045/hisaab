/* Reads a bank statement saved as CSV. No bank's layout is hard-coded: columns are found by their headings,
 * so statements from different banks work as long as they have a date and an amount (or debit and credit). */
(function (root) {
  'use strict';
  var MAX_ROWS = 20000;

  function cells(text) {
    text = String(text).replace(/^\ufeff/, '');
    var head = text.slice(0, 5000), sep = ',', best = 0;
    [',', ';', '\t', '|'].forEach(function (s) {
      // The separator that gives the most evenly filled lines, not merely the most common character.
      var n = head.split(/\r?\n/).filter(function (l) { return l.split(s).length > 2; }).length;
      if (n > best) { best = n; sep = s; }
    });
    var rows = [], row = [], cell = '', quoted = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (quoted) {
        if (c !== '"') cell += c;
        else if (text[i + 1] === '"') { cell += '"'; i++; }
        else quoted = false;
      } else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; }
      else if (c === sep) { row.push(cell.trim()); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cell.trim()); cell = '';
        if (row.join('')) rows.push(row);
        row = [];
        if (rows.length > MAX_ROWS) return rows;
      } else cell += c;
    }
    row.push(cell.trim());
    if (row.join('')) rows.push(row);
    return rows;
  }

  // First pattern that matches wins; each column is used once.
  var COLUMNS = [
    ['date', [/^time ?stamp$/i, /^(?:transaction|trans|txn|posting|booking)[ ._-]*date(?:.*time)?$/i, /^date(?:.*time)?$/i, /date/i]],
    ['time', [/^(?:transaction )?time$/i]],
    ['balance', [/balance/i]],
    ['debit', [/debit(?!.*credit)/i, /withdraw/i, /(?:paid|money) out/i, /^dr\.?$/i]],
    ['credit', [/credit(?!.*debit)/i, /deposit/i, /(?:paid|money) in/i, /^cr\.?$/i]],
    ['type', [/^(?:transaction )?type$/i, /dr.{0,3}cr|debit.*credit/i]],
    ['amount', [/^amount/i, /amount/i]],
    ['fee', [/^(?:fees?|charges)\b/i]],
    ['ref', [/^(?:transaction|trans|txn|trx)[ ._-]*(?:id|no|number|ref.*)$/i, /^ref/i, /cheque|instrument/i]],
    ['desc', [/desc|particular|narration/i, /detail|remark/i, /^transaction$/i]]
  ];

  function header(row) {
    var at = {}, used = {};
    COLUMNS.forEach(function (c) {
      for (var p = 0; p < c[1].length && !(c[0] in at); p++) {
        for (var i = 0; i < row.length; i++) if (!used[i] && row[i].length < 40 && c[1][p].test(row[i])) { at[c[0]] = i; used[i] = 1; break; }
      }
    });
    return 'date' in at && ('amount' in at || ('debit' in at && 'credit' in at)) ? at : null;
  }

  // Paisa, with a sign when the text shows one. null when there is no number.
  function money(text) {
    var s = String(text || '').replace(/\u2212|\u2013/g, '-').replace(/\u00a0/g, ' ');
    var m = /(\d[\d,]*)(?:\.(\d+))?/.exec(s);
    if (!m || m[1].replace(/,/g, '').length > 11) return null;
    var v = parseInt(m[1].replace(/,/g, ''), 10) * 100 + Math.round(parseFloat('0.' + (m[2] || '0')) * 100);
    var before = s.slice(0, m.index), after = s.slice(m.index + m[0].length);
    var minus = /-|\(/.test(before) || /^\s*-/.test(after) || /\bdr\b|debit/i.test(before + ' ' + after);
    var plus = /\+/.test(before) || /\bcr\b|credit/i.test(before + ' ' + after);
    return { v: v, sign: minus ? -1 : plus ? 1 : 0 };
  }

  var MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  function year(y) { y = parseInt(y, 10); return y < 100 ? 2000 + y : y; }

  // monthFirst only matters for dates such as 03/04/2026.
  function when(text, extra, monthFirst) {
    var s = (text + ' ' + (extra || '')).trim(), m, y, mo, d;
    if ((m = /\b(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/.exec(s))) { y = +m[1]; mo = +m[2]; d = +m[3]; }
    else if ((m = /\b(\d{1,2})[-\/. ]*([a-z]{3})[a-z]*[-\/., ]*(\d{4}|\d{2})\b/i.exec(s))) { d = +m[1]; mo = MONTHS.indexOf(m[2].toLowerCase()) + 1; y = year(m[3]); }
    else if ((m = /\b([a-z]{3})[a-z]*[-\/. ]*(\d{1,2}),?[-\/ ]+(\d{4})\b/i.exec(s))) { mo = MONTHS.indexOf(m[1].toLowerCase()) + 1; d = +m[2]; y = +m[3]; }
    else if ((m = /\b(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4}|\d{2})\b/.exec(s))) { d = +m[monthFirst ? 2 : 1]; mo = +m[monthFirst ? 1 : 2]; y = year(m[3]); }
    else return null;
    var rest = s.slice(m.index + m[0].length), t = /(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap])?/i.exec(rest), h = 12, min = 0, sec = 0;
    if (t) {
      h = +t[1]; min = +t[2]; sec = +(t[3] || 0);
      if (t[4]) h = h % 12 + (/p/i.test(t[4]) ? 12 : 0);
      if (h > 23 || min > 59) return null;
    }
    var day = new Date(y, mo - 1, d, h, min, sec);
    if (y < 2000 || day.getMonth() !== mo - 1 || day.getDate() !== d) return null;
    return { t: day.getTime(), timed: !!t };
  }

  function monthFirst(list) {
    var first = false, second = false;
    list.forEach(function (s) {
      var m = /\b(\d{1,2})[-\/.](\d{1,2})[-\/.](?:\d{4}|\d{2})\b/.exec(s);
      if (!m) return;
      if (+m[1] > 12) first = true;
      if (+m[2] > 12) second = true;
    });
    return second && !first;         // Pakistan writes the day first, so that is the default
  }

  // Returns {rows, before, bad, checked} or {error: 'pdf' | 'excel' | 'columns' | 'empty'}.
  // rows, oldest first: {t, timed, a, d: 'in' | 'out' | '', f, bal, desc, type, ref, key}
  function read(text) {
    text = String(text || '');
    if (/^\s*%PDF/.test(text)) return { error: 'pdf' };
    if (/^PK\u0003|^\u00d0\u00cf|^\ufffd\ufffd\u0011/.test(text)) return { error: 'excel' };
    var all = cells(text), at = null, h = 0;
    for (; h < all.length && h < 80; h++) if ((at = header(all[h]))) break;
    if (!at) return { error: all.length ? 'columns' : 'empty' };
    var get = function (r, name) { return name in at ? r[at[name]] || '' : ''; };
    var body = all.slice(h + 1), us = monthFirst(body.map(function (r) { return get(r, 'date'); })), bad = 0, rows = [];
    body.forEach(function (r) {
      var w = when(get(r, 'date'), get(r, 'time'), us), a, d = '';
      if (!w) return;                 // totals, page headings and footers have no date
      if ('debit' in at && 'credit' in at) {
        var dr = money(get(r, 'debit')), cr = money(get(r, 'credit'));
        if (dr && dr.v) { a = dr.v; d = 'out'; } else if (cr && cr.v) { a = cr.v; d = 'in'; }
      } else {
        var m = money(get(r, 'amount'));
        if (m) { a = m.v; d = m.sign < 0 ? 'out' : m.sign > 0 ? 'in' : ''; }
      }
      var desc = get(r, 'desc'), type = get(r, 'type'), b = money(get(r, 'balance')), f = money(get(r, 'fee'));
      if (!a) { if (!/opening|closing|brought|carried|balance/i.test(desc + type)) bad++; return; }
      rows.push({ t: w.t, timed: w.timed, a: a, d: d, f: f ? f.v : 0, bal: b ? b.v * (b.sign < 0 ? -1 : 1) : null, desc: desc, type: type, ref: get(r, 'ref'),
        key: [get(r, 'date'), get(r, 'time'), get(r, 'debit'), get(r, 'credit'), get(r, 'amount'), get(r, 'balance'), desc, type].join('|') });
    });
    if (!rows.length) return { error: 'empty' };

    // Newest first or oldest first? The running balance knows best; otherwise the dates.
    function fits(list) {
      var n = 0;
      for (var i = 1; i < list.length; i++) if (list[i].bal !== null && list[i - 1].bal !== null && Math.abs(Math.abs(list[i].bal - list[i - 1].bal) - list[i].a) <= list[i].f) n++;
      return n;
    }
    var flipped = rows.slice().reverse(), up = fits(rows), down = fits(flipped);
    if (down > up || (down === up && rows[0].t > rows[rows.length - 1].t)) rows = flipped;

    // An amount without a sign: money in or out? Many banks sign only the outgoing rows.
    var signed = rows.some(function (r) { return r.d === 'out'; });
    rows.forEach(function (r, i) {
      if (r.d) return;
      var p = rows[i - 1], change = p && p.bal !== null && r.bal !== null ? r.bal - p.bal : 0;
      if (change && Math.abs(Math.abs(change) - r.a) <= r.f) r.d = change > 0 ? 'in' : 'out';
      else if (/\b(?:out|outgoing|debit|dr|sent|paid|payment|purchase|withdrawal|top-?up)\b/i.test(r.type)) r.d = 'out';
      else if (/\b(?:in|incoming|credit|cr|received|deposit|refund|reversal)\b/i.test(r.type)) r.d = 'in';
      else if (signed) r.d = 'in';
    });
    // Do the balances agree with every row? Then nothing was misread or missing.
    var checked = rows.length > 1 && rows.every(function (r, i) {
      var p = rows[i - 1];
      return !p || (r.bal !== null && p.bal !== null && Math.abs(p.bal + (r.d === 'in' ? r.a : -r.a) - r.bal) <= r.f);
    });
    var seen = {};
    rows.forEach(function (r, i) {
      if (i && r.t <= rows[i - 1].t && rows[i - 1].t - r.t < 60000) r.t = rows[i - 1].t + 1;   // keep the statement's order within a minute
      seen['$' + r.key] = (seen['$' + r.key] || 0) + 1;
      if (seen['$' + r.key] > 1) r.key += '#' + seen['$' + r.key];
    });
    return { rows: rows, bad: bad, checked: checked, before: all.slice(0, h).map(function (r) { return r.join(' '); }).join(' '), head: all[h].join(',').toLowerCase() };
  }

  var api = { read: read, cells: cells, when: when, money: money };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Statement = api;
})(this);
