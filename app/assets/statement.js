/* Reads a bank statement: a CSV file, or the words PdfText.java found in a PDF. No bank's layout is hard-coded: columns are found by their headings,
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
    ['desc', [/desc|particular|narrat/i, /detail|remark/i, /^transaction$/i]]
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

  // Returns {rows, before, bad, checked, off} or {error: 'pdf' | 'excel' | 'columns' | 'empty'}.
  // rows, oldest first: {t, timed, a, d: 'in' | 'out' | '', f, bal, desc, type, ref, key}
  function read(text) {
    text = String(text || '');
    if (/^\s*%PDF/.test(text)) return { error: 'pdf' };
    if (/^PK\u0003|^\u00d0\u00cf|^\ufffd\ufffd\u0011/.test(text)) return { error: 'excel' };
    var all = cells(text), at = null, h = 0;
    for (; h < all.length && h < 80; h++) if ((at = header(all[h]))) break;
    if (!at) return { error: all.length ? 'columns' : 'empty' };
    return build(all.slice(h + 1), at, all.slice(0, h).map(function (r) { return r.join(' '); }).join(' '), all[h].join(',').toLowerCase(), false);
  }

  function build(body, at, before, head, pdf) {
    var get = function (r, name) { return name in at ? r[at[name]] || '' : ''; };
    var us = monthFirst(body.map(function (r) { return get(r, 'date'); })), bad = 0, rows = [], opening = null;
    var o = /(?:opening|previous) balance[^\d\n]{0,20}(\d[\d,]*(?:\.\d+)?)/i.exec(before);
    if (o) opening = money(o[1]).v;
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
      if (!a && b && /opening|brought/i.test(desc + type)) opening = b.v * (b.sign < 0 ? -1 : 1);
      if (!a) { if (!/opening|closing|brought|carried|balance/i.test(desc + type)) bad++; return; }
      // The same payment can be laid out differently in two PDFs, so its key uses only what cannot change.
      var key = pdf ? [w.t, a, b ? b.v : desc.replace(/\s/g, '')].join('|')
        : [get(r, 'date'), get(r, 'time'), get(r, 'debit'), get(r, 'credit'), get(r, 'amount'), get(r, 'balance'), desc, type].join('|');
      rows.push({ t: w.t, timed: w.timed, a: a, d: d, f: f ? f.v : 0, bal: b ? b.v * (b.sign < 0 ? -1 : 1) : null, desc: desc, type: type, ref: get(r, 'ref'), pdf: pdf, key: key });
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
      var last = i ? rows[i - 1].bal : opening, change = last !== null && r.bal !== null ? r.bal - last : 0;
      if (r.f && Math.abs(change) === r.a) r.f = 0;       // the amount already includes the fee, or the fee has its own row
      if (r.d) return;
      if (change && Math.abs(Math.abs(change) - r.a) <= r.f) r.d = change > 0 ? 'in' : 'out';
      else if (signed) r.d = 'in';                        // the bank marks what goes out, and this is not marked
      // Before the "out" words: "Payment received" is money in.
      else if (/\b(?:incoming|received|deposit|refund(?:ed)?|revers(?:al|ed))\b/i.test(r.type)) r.d = 'in';
      else if (/\b(?:out|outgoing|debit|dr|sent|paid|payment|purchase|withdrawal|top-?up)\b/i.test(r.type)) r.d = 'out';
      else if (/\b(?:in|credit|cr)\b/i.test(r.type)) r.d = 'in';
      else if (/^(?:outgoing|paid|sent|purchase|withdraw)/i.test(r.desc)) r.d = 'out';
      else if (/^(?:incoming|received|refund|salary)/i.test(r.desc)) r.d = 'in';
    });
    // Do the balances agree with every row? Then nothing was misread or missing.
    var agree = 0, off = 0;
    rows.forEach(function (r, i) {
      var p = rows[i - 1];
      if (!p || r.bal === null || p.bal === null) return;
      if (Math.abs(p.bal + (r.d === 'in' ? r.a : -r.a) - r.bal) <= r.f) agree++; else off++;
    });
    var checked = rows.length > 1 && agree === rows.length - 1;
    var seen = {};
    rows.forEach(function (r, i) {
      if (i && r.t <= rows[i - 1].t && rows[i - 1].t - r.t < 60000) r.t = rows[i - 1].t + 1;   // keep the statement's order within a minute
      seen['$' + r.key] = (seen['$' + r.key] || 0) + 1;
      if (seen['$' + r.key] > 1) r.key += '#' + seen['$' + r.key];
    });
    return { rows: rows, bad: bad, checked: checked, off: off, before: before, head: head };
  }

  // ---------- PDF ----------
  // A PDF has no table, only words at positions. Find the headings, find the empty strips between the columns,
  // then collect the lines that belong to each date.
  var NOTROW = /^(?:page\b|total\b|(?:opening|closing) balance|(?:balance )?(?:brought|carried) f|generated|printed|this is a|\*|end of)/i;
  var NOYEAR = /^(?:\d{1,2}[-\/ ]?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[-\/ ]?\d{1,2})\b/i;
  function textOf(words) { return words.map(function (w) { return w[2]; }).join(' '); }
  function dateIn(text) { return when(text) || when(text, '', true); }

  // Words closer than `gap` text heights belong together.
  function chunks(line, gap) {
    var out = [];
    line.w.forEach(function (w) {
      var last = out[out.length - 1];
      if (last && w[0] - last.x1 < gap * line.s) { last.text += ' ' + w[2]; last.x1 = Math.max(last.x1, w[1]); }
      else out.push({ x0: w[0], x1: w[1], text: w[2] });
    });
    return out;
  }

  // Headings may be stacked over up to three lines.
  function headingAt(lines, i) {
    var best = null;
    [0.6, 0.35].forEach(function (gap) {
      var cols = chunks(lines[i], gap);
      for (var n = 1; n <= 3; n++) {
        if (n > 1) {
          var up = lines[i + n - 2], line = lines[i + n - 1];
          if (!line || line.p !== up.p || line.y - up.y > 2.2 * line.s) break;
          chunks(line, gap).forEach(function (c) {
            var over = cols.filter(function (o) { return c.x0 < o.x1 && c.x1 > o.x0; })[0];
            if (!over) { cols.push(c); return; }
            over.text += ' ' + c.text; over.x0 = Math.min(over.x0, c.x0); over.x1 = Math.max(over.x1, c.x1);
          });
          cols.sort(function (a, b) { return a.x0 - b.x0; });
        }
        if (cols.some(function (c) { return /\d/.test(c.text); })) break;
        var at = header(cols.map(function (c) { return c.text; })), score = at ? Object.keys(at).length : 0;
        if (score >= 3 && (!best || score > best.score)) best = { score: score, n: n, at: at, cols: cols.map(function (c) { return { x0: c.x0, x1: c.x1, text: c.text }; }) };
      }
    });
    return best;
  }

  // Between two headings, the upright line that cuts through the fewest words; if several, the one nearest the middle.
  function cutsFor(cols, lines) {
    var parts = [];
    lines.forEach(function (l) { parts = parts.concat(chunks(l, 0.45)); });
    return cols.slice(1).map(function (d, i) {
      var c = cols[i], mid = (c.x1 + d.x0) / 2, best = mid, least = Infinity;
      for (var x = (c.x0 + c.x1) / 2; x <= (d.x0 + d.x1) / 2; x++) {   // never past the middle of a heading
        var n = 0;
        for (var k = 0; k < parts.length; k++) if (parts[k].x0 < x && parts[k].x1 > x) n++;
        if (n < least || (n === least && Math.abs(x - mid) < Math.abs(best - mid))) { least = n; best = x; }
      }
      return best;
    });
  }

  function readTable(table, year, rest) {
    var cols = table.cols, at = table.at, pages = {}, order = [], used = [];
    table.lines.forEach(function (l) { if (!pages[l.p]) { pages[l.p] = []; order.push(l.p); } pages[l.p].push(l); });
    order.forEach(function (p) {
      var list = pages[p], last = list.length - 1;
      while (last >= 0 && !dateIn(textOf(list[last].w)) && !NOYEAR.test(textOf(list[last].w))) last--;
      used = used.concat(list.slice(0, last + 1));
    });
    var cuts = cutsFor(cols, used), rows = [], right = 0;
    table.lines.forEach(function (l) {
      l.cells = cols.map(function () { return []; });
      l.w.forEach(function (w) {
        var x = (w[0] + w[1]) / 2, c = 0;
        while (c < cuts.length && x > cuts[c]) c++;
        l.cells[c].push(w);
      });
      l.stop = NOTROW.test(textOf(l.w));
      var d = textOf(l.cells[at.date]);
      l.dated = !!dateIn(d) || NOYEAR.test(d);
    });
    var numbers = ['amount', 'debit', 'credit', 'balance', 'fee'].filter(function (n) { return n in at; });
    function hasAmount(ls) {
      return ls.some(function (l) { return ['amount', 'debit', 'credit'].some(function (n) { return n in at && money(textOf(l.cells[at[n]])); }); });
    }
    var centred = false;
    order.forEach(function (p) {
      var ls = pages[p], anchors = [], groups = [];
      ls.forEach(function (l, i) { if (l.dated && !l.stop) anchors.push(i); });
      if (!anchors.length) { ls.forEach(function (l) { rest.push(l); }); return; }
      // Lines just above the first date belong to it when the bank centres its rows.
      var from = anchors[0];
      while (from > 0 && !ls[from - 1].stop && ls[from].y - ls[from - 1].y <= 1.9 * ls[from].s) from--;
      if (from < anchors[0]) centred = true;
      ls.slice(0, from).forEach(function (l) { rest.push(l); });
      groups.push({ anchor: ls[anchors[0]], lines: ls.slice(from, anchors[0] + 1) });
      anchors.forEach(function (a, k) {
        var g = groups[k], next = anchors[k + 1], i, split;
        if (next === undefined) {
          for (i = a + 1; i < ls.length && !ls[i].stop && ls[i].y - ls[i - 1].y <= 1.9 * ls[i].s; i++) g.lines.push(ls[i]);
          ls.slice(i).forEach(function (l) { rest.push(l); });
          return;
        }
        // Rows are normally further apart than the lines inside a row.
        var wide = 0, second = 0;
        for (i = a + 1; i <= next; i++) {
          var gap = ls[i].y - ls[i - 1].y;
          if (gap > wide) { second = wide; wide = gap; split = i; } else if (gap > second) second = gap;
        }
        if (next - a > 1 && wide <= 1.2 * second) {
          split = next;
          if (centred) for (split = a + 1; split < next && ls[split].y - ls[a].y <= ls[next].y - ls[split].y; split++);
        }
        g.lines = g.lines.concat(ls.slice(a + 1, split));
        groups.push({ anchor: ls[next], lines: ls.slice(split, next + 1) });
      });
      // A second date under the first (booked / valid from) is not another payment.
      groups = groups.filter(function (g, k) {
        var up = groups[k - 1];
        if (!up || hasAmount(g.lines) || !hasAmount(up.lines) || g.anchor.y - up.anchor.y > 1.9 * g.anchor.s) return true;
        g.lines.forEach(function (l) { up.lines.push(l); });
        return false;
      });
      groups.forEach(function (g) { g.lines = g.lines.filter(function (l) { return !l.stop; }); rows.push(g); });
    });
    if ('desc' in at) rows.forEach(function (g) { g.lines.forEach(function (l) { l.cells[at.desc].forEach(function (w) { right = Math.max(right, w[1]); }); }); });
    return rows.map(function (g) {
      var out = {};
      Object.keys(at).forEach(function (name) {
        var c = at[name];
        if (numbers.indexOf(name) >= 0) {
          var own = [g.anchor].concat(g.lines).filter(function (l) { return money(textOf(l.cells[c])); })[0];
          out[name] = own ? textOf(own.cells[c]) : '';
          return;
        }
        var s = '', end = 0;
        g.lines.forEach(function (l) {
          var ws = l.cells[c];
          if (!ws.length) return;
          // Did the last line stop because it was full, or because the bank started a new one?
          var wrapped = name !== 'desc' || end + (ws[0][1] - ws[0][0]) + 0.3 * l.s > right;
          s += (s ? (wrapped ? ' ' : '\n') : '') + textOf(ws);
          end = ws[ws.length - 1][1];
        });
        out[name] = s;
      });
      if (!dateIn(out.date)) out.date = year(out.date);
      return out;
    });
  }

  // pages: what PdfText.java returns. Same result as read(); also {error: 'scan'} when the PDF holds no text.
  function readPdf(pages) {
    var lines = [], tables = [], before = [], rest = [], found = {}, names = [], head = '';
    pages.forEach(function (p, i) { p.forEach(function (l) { lines.push({ p: i, y: l.y, s: l.s, w: l.w }); }); });
    if (!lines.length) return { error: 'scan' };
    for (var i = 0; i < lines.length; i++) {
      var h = headingAt(lines, i), later = h && lines[i + 1] ? headingAt(lines, i + 1) : null;
      if (h && later && h.n > 1 && later.score >= h.score) h = null;       // the title above the headings is not one of them
      if (h) {
        if (!head) head = h.cols.map(function (c) { return c.text; }).join(',').toLowerCase();
        tables.push({ cols: h.cols, at: h.at, lines: [] });
        i += h.n - 1;
      } else (tables.length ? tables[tables.length - 1].lines : before).push(lines[i]);
      if (lines.length > MAX_ROWS * 5) return { error: 'columns' };
    }
    if (!tables.length) return { error: 'columns' };
    // Some statements leave the year out of each row; the period at the top has it.
    var latest = 0;
    lines.forEach(function (l) {
      chunks(l, 0.6).forEach(function (c) {
        (c.text.match(/\d{1,2}[-\/. ]*(?:[a-z]{3,9}|\d{1,2})[-\/., ]*\d{4}|[a-z]{3,9}[ .-]*\d{1,2},? *\d{4}|\d{4}-\d{1,2}-\d{1,2}/gi) || []).forEach(function (d) {
          var w = dateIn(d);
          if (w) latest = Math.max(latest, w.t);
        });
      });
    });
    function year(text) {
      var m = NOYEAR.exec(text), y = new Date(latest).getFullYear();
      if (!m || !latest) return text;
      var a = dateIn(m[0].replace(/(\d)([a-z])/i, '$1 $2') + ' ' + y);
      if (a && a.t > latest + 86400000) y--;
      return m[0].replace(/(\d)([a-z])/i, '$1 $2') + ' ' + y + text.slice(m[0].length);
    }
    var rows = [];
    tables.forEach(function (t) { rows = rows.concat(readTable(t, year, rest)); Object.keys(t.at).forEach(function (n) { found[n] = 1; }); });
    names = Object.keys(found);
    var at = {};
    names.forEach(function (n, k) { at[n] = k; });
    var r = build(rows.map(function (o) { return names.map(function (n) { return o[n] || ''; }); }), at, before.map(function (l) { return textOf(l.w); }).join(' '), head, true);
    r.after = rest.map(function (l) { return textOf(l.w); }).join(' ');
    return r;
  }

  var api = { read: read, readPdf: readPdf, cells: cells, when: when, money: money };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Statement = api;
})(this);
