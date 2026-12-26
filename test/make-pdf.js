// Writes small made-up statements in the different ways real PDF programs do. Used by pdf.test.js.
const crypto = require('node:crypto'), zlib = require('node:zlib');
const B = s => Buffer.from(s, 'latin1'), hex = b => '<' + b.toString('hex') + '>', md5 = b => crypto.createHash('md5').update(b).digest();
const PAD = Buffer.from('28BF4E5E4E758A4164004E56FFFA01082E2E00B6D0683E802F0CA9FE6453697A', 'hex');

function rc4(key, data) {
  const s = [...Array(256).keys()], out = Buffer.alloc(data.length);
  for (let i = 0, j = 0; i < 256; i++) { j = (j + s[i] + key[i % key.length]) & 255; [s[i], s[j]] = [s[j], s[i]]; }
  for (let n = 0, i = 0, j = 0; n < data.length; n++) { i = (i + 1) & 255; j = (j + s[i]) & 255; [s[i], s[j]] = [s[j], s[i]]; out[n] = data[n] ^ s[(s[i] + s[j]) & 255]; }
  return out;
}
function aes(bits, key, iv, data, pad) { const c = crypto.createCipheriv(`aes-${bits}-cbc`, key, iv); c.setAutoPadding(pad); return Buffer.concat([c.update(data), c.final()]); }
function hashR6(pw, salt, more) {
  let k = crypto.createHash('sha256').update(Buffer.concat([pw, salt, more])).digest();
  for (let i = 0; ; i++) {
    const x = aes(128, k.subarray(0, 16), k.subarray(16, 32), Buffer.concat(Array(64).fill(Buffer.concat([pw, k, more]))), false);
    k = crypto.createHash(['sha256', 'sha384', 'sha512'][x.subarray(0, 16).reduce((a, b) => a + b, 0) % 3]).update(x).digest();
    if (i >= 63 && x[x.length - 1] <= i + 1 - 32) return k.subarray(0, 32);
  }
}
function ascii85(b) {
  let s = '';
  for (let i = 0; i < b.length; i += 4) {
    const n = Math.min(4, b.length - i), q = Buffer.alloc(4); b.copy(q, 0, i, i + n);
    let v = q.readUInt32BE(), t = '';
    if (!v && n === 4) { s += 'z'; continue; }
    for (let k = 0; k < 5; k++) { t = String.fromCharCode(33 + v % 85) + t; v = Math.floor(v / 85); }
    s += t.slice(0, n + 1);
  }
  return B(s + '~>');
}
// Every code 9 bits wide with regular resets: valid LZW, if not a small one.
function lzw(b) {
  let bits = '';
  const put = v => { bits += v.toString(2).padStart(9, '0'); };
  b.forEach((x, i) => { if (i % 200 === 0) put(256); put(x); });
  put(257);
  return Buffer.from(bits.match(/.{1,8}/g).map(x => parseInt(x.padEnd(8, '0'), 2)));
}

const ROWS = [['Date', 'Description', 'Debit', 'Credit', 'Balance'], ['02/12/2026', 'SALARY (ACME)', '', '45,000.00', '46,000.00'], ['03/12/2026', 'House rent', '15,000.00', '', '31,000.00'], ['14/12/2026', 'Foodpanda', '1,450.50', '', '29,549.50']];

// o: {lock: 'rc4-40' | 'rc4-128' | 'aes-128' | 'aes-256', password, packed, filter: 'flate' | 'lzw' | 'a85', rotate, breakIndex}
module.exports = function (o = {}) {
  const X = [40, 130, 330, 420, 510], id = md5(B('made up'));
  let text = 'BT /F1 9 Tf 40 780 Td (Test Bank statement) Tj ET\n';
  ROWS.forEach((r, i) => r.forEach((c, k) => {
    if (!c) return;
    const s = c.replace(/[()\\]/g, '\\$&'), x = X[k], y = 740 - i * 20;
    text += o.rotate ? `BT /F1 9 Tf 0 1 -1 0 ${842 - y} ${x} Tm (${s}) Tj ET\n` : `q 1 0 0 1 ${x} ${y} cm BT /F1 9 Tf [(${s.slice(0, 2)}) 20 (${s.slice(2)})] TJ ET Q\n`;
  }));
  let body = B(text), filter = '';
  if (o.filter === 'a85') { body = ascii85(zlib.deflateSync(body)); filter = '/Filter [/ASCII85Decode /FlateDecode]'; }
  else if (o.filter === 'lzw') { body = lzw(body); filter = '/Filter /LZWDecode'; }
  else { body = zlib.deflateSync(body); filter = '/Filter /FlateDecode'; }

  let key, encrypt = '', seal = b => b;
  const pw = Buffer.from(o.password || '', 'utf8');
  if (o.lock && o.lock !== 'aes-256') {
    const old = o.lock === 'rc4-40', n = old ? 5 : 16, r = old ? 2 : o.lock === 'rc4-128' ? 3 : 4, padded = Buffer.concat([pw, PAD]).subarray(0, 32);
    let k = md5(Buffer.concat([B('owner'), PAD]).subarray(0, 32));
    if (r > 2) for (let i = 0; i < 50; i++) k = md5(k);
    let O = rc4(k.subarray(0, n), padded);
    if (r > 2) for (let i = 1; i < 20; i++) O = rc4(k.subarray(0, n).map(x => x ^ i), O);
    const P = Buffer.alloc(4); P.writeInt32LE(-44);
    key = md5(Buffer.concat([padded, O, P, id]));
    if (r > 2) for (let i = 0; i < 50; i++) key = md5(key.subarray(0, n));
    key = key.subarray(0, n);
    let U = rc4(key, PAD);
    if (r > 2) { U = md5(Buffer.concat([PAD, id])); for (let i = 0; i < 20; i++) U = rc4(key.map(x => x ^ i), U); U = Buffer.concat([U, Buffer.alloc(16)]); }
    encrypt = `<< /Filter /Standard /V ${old ? 1 : r === 3 ? 2 : 4} /R ${r} /Length ${n * 8} /P -44 /O ${hex(O)} /U ${hex(U)} ${r === 4 ? '/CF << /StdCF << /CFM /AESV2 /Length 16 /AuthEvent /DocOpen >> >> /StmF /StdCF /StrF /StdCF' : ''} >>`;
    seal = (b, num) => {
      const extra = Buffer.from([num, num >> 8, num >> 16, 0, 0]), kk = md5(Buffer.concat([key, extra, r === 4 ? B('sAlT') : B('')])).subarray(0, Math.min(16, n + 5));
      return r === 4 ? Buffer.concat([id, aes(128, kk, id, b, true)]) : rc4(kk, b);
    };
  } else if (o.lock) {
    key = crypto.createHash('sha256').update('file key').digest();
    const none = B(''), zero = Buffer.alloc(16), s = x => B(x.padEnd(8, '.'));
    const U = Buffer.concat([hashR6(pw, s('uv'), none), s('uv'), s('uk')]), UE = aes(256, hashR6(pw, s('uk'), none), zero, key, false);
    const O = Buffer.concat([hashR6(B('owner'), s('ov'), U), s('ov'), s('ok')]), OE = aes(256, hashR6(B('owner'), s('ok'), U), zero, key, false);
    const plain = Buffer.alloc(16, 255); plain.writeInt32LE(-44); plain.write('Tadb', 8, 'latin1');
    const c = crypto.createCipheriv('aes-256-ecb', key, null); c.setAutoPadding(false);
    encrypt = `<< /Filter /Standard /V 5 /R 6 /Length 256 /P -44 /O ${hex(O)} /U ${hex(U)} /OE ${hex(OE)} /UE ${hex(UE)} /Perms ${hex(c.update(plain))} /CF << /StdCF << /CFM /AESV3 /Length 32 /AuthEvent /DocOpen >> >> /StmF /StdCF /StrF /StdCF >>`;
    seal = b => Buffer.concat([id, aes(256, key, id, b, true)]);
  }

  const plain = { 1: '<< /Type /Catalog /Pages 2 0 R >>', 2: '<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 595 842] >>',
    3: `<< /Type /Page /Parent 2 0 R ${o.rotate ? '/Rotate 90 /MediaBox [0 0 842 595]' : ''} /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>`, 5: '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>' };
  let out = B('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n');
  const at = {}, add = (n, b) => { at[n] = out.length; out = Buffer.concat([out, B(n + ' 0 obj\n'), b, B('\nendobj\n')]); };
  const stream = (dict, b) => Buffer.concat([B(`<< ${dict} /Length ${b.length} >>\nstream\n`), b, B('\nendstream')]);
  add(4, stream(filter, seal(body, 4)));
  if (encrypt) add(6, B(encrypt));
  const tail = `/Root 1 0 R /Size 9 /ID [${hex(id)} ${hex(id)}] ${encrypt ? '/Encrypt 6 0 R' : ''}`;
  if (o.packed) {
    let head = '', all = '';
    const nums = Object.keys(plain);
    nums.forEach(n => { head += n + ' ' + all.length + ' '; all += plain[n] + ' '; });
    add(7, stream(`/Type /ObjStm /N ${nums.length} /First ${head.length} /Filter /FlateDecode`, seal(zlib.deflateSync(B(head + all)), 7)));
    const start = out.length, rows = [];
    at[8] = start;
    for (let n = 0; n < 9; n++) { const p = nums.indexOf(String(n)), r = Buffer.alloc(5); if (p >= 0) { r[0] = 2; r.writeUInt16BE(7, 2); r[4] = p; } else if (at[n]) { r[0] = 1; r.writeUInt16BE(at[n], 2); } rows.push(r); }
    add(8, stream(`/Type /XRef /W [1 3 1] /Filter /FlateDecode ${tail}`, zlib.deflateSync(Buffer.concat(rows))));
    out = Buffer.concat([out, B(`startxref\n${start}\n%%EOF`)]);
  } else {
    Object.keys(plain).forEach(n => add(n, B(plain[n])));
    const start = o.breakIndex ? 5 : out.length;
    let table = 'xref\n0 9\n0000000000 65535 f \n';
    for (let n = 1; n < 9; n++) table += at[n] ? String(at[n]).padStart(10, '0') + ' 00000 n \n' : '0000000000 00000 f \n';
    out = Buffer.concat([out, B(`${table}trailer\n<< ${tail} >>\nstartxref\n${start}\n%%EOF`)]);
  }
  return out;
};
