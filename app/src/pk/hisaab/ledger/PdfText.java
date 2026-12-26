package pk.hisaab.ledger;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.zip.DataFormatException;
import java.util.zip.Inflater;

import javax.crypto.Cipher;
import javax.crypto.spec.IvParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * Finds the words in a PDF and where they stand on each page. It draws nothing, and uses no Android classes, so it
 * can be tested on a computer. statement.js turns the words into payments.
 */
final class PdfText {
    /** The file needs a password, or the one given is wrong. */
    static final class Locked extends IOException {
        Locked() { super("password"); }
    }

    private static final int MAX_PAGES = 400, MAX_GLYPHS = 1500000, MAX_DEPTH = 60, MAX_FORMS = 20000;
    private static final long MAX_INFLATED = 192L * 1024 * 1024;

    // ---------- the pieces a PDF is made of ----------
    private static final class Name {
        final String s;
        Name(String s) { this.s = s; }
    }
    /** A word that is not a value: "obj", "Tj", "]"... */
    private static final class Op {
        final String s;
        Op(String s) { this.s = s; }
    }
    private static final class Ref {
        final int n;
        Ref(int n) { this.n = n; }
    }
    private static final class Stream {
        Map<String, Object> dict;
        int start, end, num, gen;
    }
    private static final Op END = new Op("");

    private static final class Lexer {
        final byte[] b;
        int p;
        final boolean refs; // "12 0 R" only means something outside page contents

        Lexer(byte[] b, int p, boolean refs) { this.b = b; this.p = p; this.refs = refs; }

        static boolean space(int c) { return c == 32 || c == 10 || c == 13 || c == 9 || c == 12 || c == 0; }
        static boolean mark(int c) { return c == '(' || c == ')' || c == '<' || c == '>' || c == '[' || c == ']' || c == '{' || c == '}' || c == '/' || c == '%'; }

        void skip() {
            while (p < b.length) {
                if (space(b[p])) p++;
                else if (b[p] == '%') while (p < b.length && b[p] != 10 && b[p] != 13) p++;
                else return;
            }
        }

        Object next(int depth) throws IOException {
            if (depth > MAX_DEPTH) throw new IOException("too deep");
            skip();
            if (p >= b.length) return END;
            int c = b[p];
            if (c == '/') { p++; return new Name(name()); }
            if (c == '(') { p++; return text(); }
            if (c == '<') {
                if (p + 1 < b.length && b[p + 1] == '<') { p += 2; return dict(depth); }
                p++;
                return hex();
            }
            if (c == '[') {
                p++;
                List<Object> list = new ArrayList<>();
                for (Object o; (o = next(depth + 1)) != END; ) {
                    if (o instanceof Op) { if (((Op) o).s.equals("]")) break; continue; }
                    list.add(o);
                }
                return list;
            }
            if (c == '>' && p + 1 < b.length && b[p + 1] == '>') { p += 2; return new Op(">>"); }
            if (mark(c)) { p++; return new Op(String.valueOf((char) c)); }
            if (c >= '0' && c <= '9' || c == '-' || c == '+' || c == '.') return number();
            int from = p;
            while (p < b.length && !space(b[p]) && !mark(b[p])) p++;
            String w = new String(b, from, p - from, StandardCharsets.ISO_8859_1);
            return w.equals("true") ? Boolean.TRUE : w.equals("false") ? Boolean.FALSE : w.equals("null") ? null : new Op(w);
        }

        private Object number() {
            int from = p;
            double v = 0, part = 0;
            boolean minus = false;
            for (; p < b.length; p++) {
                int c = b[p];
                if (c >= '0' && c <= '9') {
                    if (part > 0) { v += (c - '0') * part; part /= 10; } else v = v * 10 + c - '0';
                } else if (c == '.' && part == 0) part = 0.1;
                else if (c == '-') minus = true;
                else if (c != '+') break;
            }
            if (p == from) p++;
            if (refs && part == 0 && !minus) {
                int back = p, q = p;
                while (q < b.length && space(b[q])) q++;
                int digits = q;
                while (q < b.length && b[q] >= '0' && b[q] <= '9') q++;
                if (q > digits) {
                    int gap = q;
                    while (q < b.length && space(b[q])) q++;
                    if (q > gap && q < b.length && b[q] == 'R' && (q + 1 == b.length || space(b[q + 1]) || mark(b[q + 1]))) { p = q + 1; return new Ref((int) v); }
                }
                p = back;
            }
            return minus ? -v : v;
        }

        private String name() {
            StringBuilder s = new StringBuilder();
            while (p < b.length && !space(b[p]) && !mark(b[p])) {
                if (b[p] == '#' && p + 2 < b.length && digit(b[p + 1]) >= 0 && digit(b[p + 2]) >= 0) {
                    s.append((char) (digit(b[p + 1]) * 16 + digit(b[p + 2])));
                    p += 3;
                } else s.append((char) (b[p++] & 255));
            }
            return s.toString();
        }

        private static int digit(int c) { return Character.digit(c, 16); }

        private byte[] hex() {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            int hi = -1;
            while (p < b.length && b[p] != '>') {
                int d = digit(b[p++]);
                if (d < 0) continue;
                if (hi < 0) hi = d; else { out.write(hi * 16 + d); hi = -1; }
            }
            p++;
            if (hi >= 0) out.write(hi * 16);
            return out.toByteArray();
        }

        private byte[] text() {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            int open = 1;
            while (p < b.length) {
                int c = b[p++];
                if (c == '(') open++;
                else if (c == ')') { if (--open == 0) break; }
                else if (c == '\\' && p < b.length) {
                    c = b[p++];
                    if (c >= '0' && c <= '7') {
                        int v = c - '0';
                        for (int i = 0; i < 2 && p < b.length && b[p] >= '0' && b[p] <= '7'; i++) v = v * 8 + b[p++] - '0';
                        c = v;
                    } else if (c == 'n') c = 10; else if (c == 'r') c = 13; else if (c == 't') c = 9; else if (c == 'b') c = 8; else if (c == 'f') c = 12;
                    else if (c == 13) { if (p < b.length && b[p] == 10) p++; continue; }
                    else if (c == 10) continue;
                }
                out.write(c);
            }
            return out.toByteArray();
        }

        private Map<String, Object> dict(int depth) throws IOException {
            Map<String, Object> d = new HashMap<>();
            while (true) {
                Object k = next(depth + 1);
                if (k == END || k instanceof Op && ((Op) k).s.equals(">>")) return d;
                if (!(k instanceof Name)) continue;
                Object v = next(depth + 1);
                if (v == END || v instanceof Op && ((Op) v).s.equals(">>")) return d;
                if (!(v instanceof Op)) d.put(((Name) k).s, v);
            }
        }
    }

    // ---------- reading the file ----------
    private final byte[] file;
    private final Map<Integer, Object> objects = new HashMap<>();
    private final Map<Integer, Integer> places = new HashMap<>();
    private Map<String, Object> trailer = new HashMap<>();
    private byte[] key;          // null: not encrypted
    private String method = "";  // V2 (RC4), AESV2 or AESV3
    private long inflated;
    private int glyphCount, forms;

    private PdfText(byte[] file) { this.file = file; }

    static boolean isPdf(byte[] b) { return find(b, "%PDF-", 0, Math.min(b.length, 1024)) >= 0; }

    /** JSON: a list of pages; a page is a list of lines {y, s: text height, w: [[left, right, word], ...]}, top to bottom. */
    static String read(byte[] file, String password) throws IOException {
        try {
            PdfText pdf = new PdfText(file);
            pdf.scan();
            pdf.unlock(password);
            pdf.unpack();
            return pdf.pages();
        } catch (GeneralSecurityException | RuntimeException | StackOverflowError | OutOfMemoryError e) {
            throw new IOException("unreadable", e);
        }
    }

    private static int find(byte[] b, String what, int from, int to) {
        outer:
        for (int i = Math.max(0, from), n = what.length(); i + n <= to; i++) {
            for (int j = 0; j < n; j++) if (b[i + j] != what.charAt(j)) continue outer;
            return i;
        }
        return -1;
    }

    /** Looks for every "12 0 obj" itself instead of trusting the file's index, which is wrong in many real files. */
    private void scan() throws IOException {
        for (int i = 0; i < file.length; i++) {
            int c = file[i];
            if (c == 't' && find(file, "trailer", i, Math.min(file.length, i + 7)) == i) {
                Lexer x = new Lexer(file, i + 7, true);
                Object d = x.next(0);
                if (d instanceof Map) trailer(map(d));
                i += 6;
            }
            if (c != 'o' || i < 4 || i + 3 > file.length || file[i + 1] != 'b' || file[i + 2] != 'j') continue;
            int q = i - 1;
            while (q > 0 && Lexer.space(file[q])) q--;
            int genEnd = q + 1;
            while (q > 0 && file[q] >= '0' && file[q] <= '9') q--;
            int genStart = q + 1;
            if (genStart == genEnd || !Lexer.space(file[q])) continue;
            while (q > 0 && Lexer.space(file[q])) q--;
            int numEnd = q + 1;
            while (q >= 0 && file[q] >= '0' && file[q] <= '9') q--;
            if (q + 1 == numEnd || numEnd - q > 10 || genEnd - genStart > 5) continue;
            int num = Integer.parseInt(new String(file, q + 1, numEnd - q - 1, StandardCharsets.ISO_8859_1));
            int gen = Integer.parseInt(new String(file, genStart, genEnd - genStart, StandardCharsets.ISO_8859_1));
            Lexer x = new Lexer(file, i + 3, true);
            Object o = x.next(0);
            if (o instanceof Op) continue;
            int after = x.p;
            if (o instanceof Map) {
                x.skip();
                if (find(file, "stream", x.p, Math.min(file.length, x.p + 6)) == x.p) {
                    Stream s = new Stream();
                    s.dict = map(o);
                    s.num = num;
                    s.gen = gen;
                    s.start = x.p + 6;
                    if (s.start < file.length && file[s.start] == 13) s.start++;
                    if (s.start < file.length && file[s.start] == 10) s.start++;
                    Object len = s.dict.get("Length");
                    int end = -1;
                    if (len instanceof Double) {
                        long e = s.start + ((Double) len).longValue();
                        if (e >= s.start && e < file.length) {
                            int seek = find(file, "endstream", (int) e, (int) Math.min(file.length, e + 14));
                            if (seek >= 0) end = (int) e;
                        }
                    }
                    if (end < 0) end = find(file, "endstream", s.start, file.length);
                    if (end < 0) end = file.length;
                    s.end = end;
                    after = end;
                    o = s;
                    if (is(s.dict.get("Type"), "XRef")) trailer(s.dict);
                }
            }
            objects.put(num, o);
            places.put(num, i);
            i = Math.max(i + 2, after - 1);
        }
    }

    private void trailer(Map<String, Object> d) {
        for (String k : new String[]{"Root", "Encrypt", "ID"}) if (d.get(k) != null) trailer.put(k, d.get(k));
    }

    /** Newer files keep most objects packed inside compressed streams. */
    private void unpack() throws IOException {
        for (Object o : new ArrayList<>(objects.values())) {
            if (!(o instanceof Stream) || !is(((Stream) o).dict.get("Type"), "ObjStm")) continue;
            Stream s = (Stream) o;
            byte[] b = data(s);
            int n = (int) num(s.dict.get("N"), 0), first = (int) num(s.dict.get("First"), 0);
            Lexer head = new Lexer(b, 0, false);
            for (int i = 0; i < n; i++) {
                Object id = head.next(0), at = head.next(0);
                if (!(id instanceof Double) || !(at instanceof Double)) break;
                int k = ((Double) id).intValue(), p = first + ((Double) at).intValue();
                if (p < 0 || p >= b.length) continue;
                Integer have = places.get(k);
                if (have != null && have > s.start) continue; // a later version of the object wins
                Object v = new Lexer(b, p, true).next(0);
                if (v instanceof Op) continue;
                objects.put(k, v);
                places.put(k, s.start);
            }
        }
    }

    // ---------- values ----------
    private Object get(Object o) {
        for (int i = 0; i < 20 && o instanceof Ref; i++) o = objects.get(((Ref) o).n);
        return o;
    }
    private double num(Object o, double other) {
        o = get(o);
        return o instanceof Double ? (Double) o : other;
    }
    private boolean is(Object o, String name) {
        o = get(o);
        return o instanceof Name && ((Name) o).s.equals(name);
    }
    @SuppressWarnings("unchecked")
    private Map<String, Object> map(Object o) {
        o = get(o);
        return o instanceof Map ? (Map<String, Object>) o : o instanceof Stream ? ((Stream) o).dict : Collections.<String, Object>emptyMap();
    }
    @SuppressWarnings("unchecked")
    private List<Object> list(Object o) {
        o = get(o);
        return o instanceof List ? (List<Object>) o : Collections.emptyList();
    }
    private byte[] bytes(Object o) {
        o = get(o);
        return o instanceof byte[] ? (byte[]) o : new byte[0];
    }

    // ---------- stream contents ----------
    private byte[] data(Object o) throws IOException {
        o = get(o);
        if (!(o instanceof Stream)) return new byte[0];
        Stream s = (Stream) o;
        int end = s.end;
        double len = num(s.dict.get("Length"), -1);
        if (len >= 0 && s.start + len <= end) end = s.start + (int) len;
        byte[] b = Arrays.copyOfRange(file, s.start, end);
        if (key != null && !is(s.dict.get("Type"), "XRef")) b = decrypt(b, s.num, s.gen);
        Object f = get(s.dict.containsKey("Filter") ? s.dict.get("Filter") : s.dict.get("F"));
        Object parms = get(s.dict.containsKey("DecodeParms") ? s.dict.get("DecodeParms") : s.dict.get("DP"));
        List<Object> filters = f instanceof List ? list(f) : f == null ? Collections.emptyList() : Collections.singletonList(f);
        for (int i = 0; i < filters.size(); i++) {
            Object one = get(filters.get(i));
            String name = one instanceof Name ? ((Name) one).s : "";
            Map<String, Object> p = parms instanceof List ? (i < list(parms).size() ? map(list(parms).get(i)) : map(null)) : map(parms);
            switch (name) {
                case "FlateDecode": case "Fl": b = predict(inflate(b), p); break;
                case "LZWDecode": case "LZW": b = predict(lzw(b, num(p.get("EarlyChange"), 1) != 0), p); break;
                case "ASCII85Decode": case "A85": b = ascii85(b); break;
                case "ASCIIHexDecode": case "AHx": b = new Lexer(b, 0, false).hex(); break;
                case "Crypt": break;
                default: return new byte[0]; // a picture
            }
        }
        return b;
    }

    private void count(int n) throws IOException {
        inflated += n;
        if (inflated > MAX_INFLATED) throw new IOException("too large");
    }

    private byte[] inflate(byte[] in) throws IOException {
        byte[] out = inflate(in, 0, false);
        return out.length == 0 && in.length > 2 ? inflate(in, 2, true) : out; // damaged first bytes
    }

    private byte[] inflate(byte[] in, int from, boolean raw) throws IOException {
        Inflater z = new Inflater(raw);
        ByteArrayOutputStream out = new ByteArrayOutputStream(in.length * 4 + 64);
        try {
            z.setInput(in, from, in.length - from);
            byte[] part = new byte[16384];
            while (!z.finished()) {
                int n = z.inflate(part);
                if (n == 0 && (z.needsInput() || z.needsDictionary())) break;
                out.write(part, 0, n);
                count(n);
            }
        } catch (DataFormatException e) { /* keep what was readable */
        } finally {
            z.end();
        }
        return out.toByteArray();
    }

    private byte[] lzw(byte[] in, boolean early) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[][] table = new byte[4097][];
        for (int i = 0; i < 256; i++) table[i] = new byte[]{(byte) i};
        int size = 258, width = 9, held = 0, bits = 0;
        byte[] last = null;
        for (byte x : in) {
            held = held << 8 | x & 255;
            bits += 8;
            if (bits < width) continue;
            bits -= width;
            int code = held >>> bits & (1 << width) - 1;
            held &= (1 << bits) - 1;
            if (code == 257) break;
            if (code == 256) { size = 258; width = 9; last = null; continue; }
            byte[] now;
            if (code < size && table[code] != null && code != 256) now = table[code];
            else if (last != null) { now = Arrays.copyOf(last, last.length + 1); now[last.length] = last[0]; }
            else break;
            out.write(now, 0, now.length);
            count(now.length);
            if (last != null && size < 4096) {
                byte[] add = Arrays.copyOf(last, last.length + 1);
                add[last.length] = now[0];
                table[size++] = add;
            }
            last = now;
            int full = size + (early ? 1 : 0);
            width = full >= 2048 ? 12 : full >= 1024 ? 11 : full >= 512 ? 10 : 9;
        }
        return out.toByteArray();
    }

    private static byte[] ascii85(byte[] in) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        long v = 0;
        int n = 0;
        for (byte c : in) {
            if (c == '~') break;
            if (c == 'z' && n == 0) { out.write(0); out.write(0); out.write(0); out.write(0); continue; }
            if (c < '!' || c > 'u') continue;
            v = v * 85 + c - '!';
            if (++n == 5) {
                for (int i = 24; i >= 0; i -= 8) out.write((int) (v >> i));
                v = 0;
                n = 0;
            }
        }
        if (n > 1) {
            for (int i = n; i < 5; i++) v = v * 85 + 84;
            for (int i = 0; i < n - 1; i++) out.write((int) (v >> 24 - 8 * i));
        }
        return out.toByteArray();
    }

    private byte[] predict(byte[] b, Map<String, Object> p) {
        int kind = (int) num(p.get("Predictor"), 1);
        if (kind < 2) return b;
        int colors = (int) num(p.get("Colors"), 1), depth = (int) num(p.get("BitsPerComponent"), 8);
        int bpp = Math.max(1, colors * depth / 8), row = Math.max(1, (int) ((num(p.get("Columns"), 1) * colors * depth + 7) / 8));
        if (kind == 2) {
            for (int i = 0; i < b.length; i++) if (i % row >= bpp) b[i] += b[i - bpp];
            return b;
        }
        int rows = b.length / (row + 1);
        byte[] out = new byte[rows * row];
        for (int r = 0; r < rows; r++) {
            int type = b[r * (row + 1)], to = r * row;
            for (int i = 0; i < row; i++) {
                int left = i >= bpp ? out[to + i - bpp] & 255 : 0, up = r > 0 ? out[to + i - row] & 255 : 0, corner = r > 0 && i >= bpp ? out[to + i - row - bpp] & 255 : 0, add = 0;
                if (type == 1) add = left;
                else if (type == 2) add = up;
                else if (type == 3) add = (left + up) / 2;
                else if (type == 4) {
                    int e = left + up - corner, a = Math.abs(e - left), d = Math.abs(e - up), c = Math.abs(e - corner);
                    add = a <= d && a <= c ? left : d <= c ? up : corner;
                }
                out[to + i] = (byte) (b[r * (row + 1) + 1 + i] + add);
            }
        }
        return out;
    }

    // ---------- password-protected files ----------
    private static final byte[] PAD = {0x28, (byte) 0xBF, 0x4E, 0x5E, 0x4E, 0x75, (byte) 0x8A, 0x41, 0x64, 0x00, 0x4E, 0x56, (byte) 0xFF, (byte) 0xFA, 0x01, 0x08,
            0x2E, 0x2E, 0x00, (byte) 0xB6, (byte) 0xD0, 0x68, 0x3E, (byte) 0x80, 0x2F, 0x0C, (byte) 0xA9, (byte) 0xFE, 0x64, 0x53, 0x69, 0x7A};

    private void unlock(String password) throws IOException, GeneralSecurityException {
        if (trailer.get("Encrypt") == null) return;
        Map<String, Object> e = map(trailer.get("Encrypt"));
        int v = (int) num(e.get("V"), 0), r = (int) num(e.get("R"), 0);
        if (!is(e.get("Filter"), "Standard") || v < 1 || v > 5 || v == 3) throw new IOException("unknown protection");
        method = "V2";
        if (v >= 4) {
            Object name = get(e.get("StmF"));
            Object how = get(map(map(e.get("CF")).get(name instanceof Name ? ((Name) name).s : "")).get("CFM"));
            method = how instanceof Name ? ((Name) how).s : "None";
            if (method.equals("None")) return;
        }
        byte[] found = null;
        // Many files are only protected against editing; those open with an empty password.
        for (String p : password.isEmpty() ? new String[]{""} : new String[]{password, ""}) {
            found = r >= 5 ? newKey(e, r, p) : oldKey(e, v, r, p);
            if (found != null) break;
        }
        if (found == null) throw new Locked();
        key = found;
    }

    private byte[] oldKey(Map<String, Object> e, int v, int r, String password) throws GeneralSecurityException {
        int n = v == 1 ? 5 : v == 4 ? 16 : Math.max(5, Math.min(16, (int) num(e.get("Length"), 40) / 8));
        byte[] pw = password.getBytes(Charset.forName("windows-1252")), o = bytes(e.get("O")), u = bytes(e.get("U"));
        List<Object> ids = list(trailer.get("ID"));
        byte[] id = ids.isEmpty() ? new byte[0] : bytes(ids.get(0));
        byte[] padded = Arrays.copyOf(pw, 32);
        for (int i = Math.min(32, pw.length); i < 32; i++) padded[i] = PAD[i - Math.min(32, pw.length)];
        int perms = (int) (long) num(e.get("P"), 0);
        MessageDigest md = MessageDigest.getInstance("MD5");
        md.update(padded);
        md.update(Arrays.copyOf(o, 32));
        md.update(new byte[]{(byte) perms, (byte) (perms >> 8), (byte) (perms >> 16), (byte) (perms >> 24)});
        md.update(id);
        if (r >= 4 && Boolean.FALSE.equals(get(e.get("EncryptMetadata")))) md.update(new byte[]{-1, -1, -1, -1});
        byte[] k = md.digest();
        if (r >= 3) for (int i = 0; i < 50; i++) k = md.digest(Arrays.copyOf(k, n));
        k = Arrays.copyOf(k, n);
        byte[] check;
        int same = 32;
        if (r == 2) check = rc4(k, PAD);
        else {
            md.update(PAD);
            check = md.digest(id);
            for (int i = 0; i < 20; i++) {
                byte[] turn = k.clone();
                for (int j = 0; j < n; j++) turn[j] ^= (byte) i;
                check = rc4(turn, check);
            }
            same = 16;
        }
        return u.length >= same && Arrays.equals(Arrays.copyOf(check, same), Arrays.copyOf(u, same)) ? k : null;
    }

    private byte[] newKey(Map<String, Object> e, int r, String password) throws GeneralSecurityException {
        byte[] pw = password.getBytes(StandardCharsets.UTF_8), u = bytes(e.get("U")), o = bytes(e.get("O"));
        if (pw.length > 127) pw = Arrays.copyOf(pw, 127);
        for (int i = 0; i < 2; i++) { // the reader's password, then the owner's
            byte[] h = i == 0 ? u : o, more = i == 0 ? new byte[0] : Arrays.copyOf(u, 48), wrapped = bytes(e.get(i == 0 ? "UE" : "OE"));
            if (h.length < 48 || wrapped.length < 32) continue;
            if (!Arrays.equals(newHash(pw, Arrays.copyOfRange(h, 32, 40), more, r), Arrays.copyOf(h, 32))) continue;
            Cipher c = Cipher.getInstance("AES/CBC/NoPadding");
            c.init(Cipher.DECRYPT_MODE, new SecretKeySpec(newHash(pw, Arrays.copyOfRange(h, 40, 48), more, r), "AES"), new IvParameterSpec(new byte[16]));
            return c.doFinal(wrapped, 0, 32);
        }
        return null;
    }

    private static byte[] join(byte[]... parts) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        for (byte[] p : parts) out.write(p, 0, p.length);
        return out.toByteArray();
    }

    private static byte[] newHash(byte[] pw, byte[] salt, byte[] more, int r) throws GeneralSecurityException {
        byte[] k = MessageDigest.getInstance("SHA-256").digest(join(pw, salt, more));
        if (r < 6) return k;
        for (int i = 0; ; i++) {
            byte[] one = join(pw, k, more), all = new byte[one.length * 64];
            for (int j = 0; j < 64; j++) System.arraycopy(one, 0, all, j * one.length, one.length);
            Cipher c = Cipher.getInstance("AES/CBC/NoPadding");
            c.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(k, 0, 16, "AES"), new IvParameterSpec(k, 16, 16));
            byte[] x = c.doFinal(all);
            int sum = 0;
            for (int j = 0; j < 16; j++) sum += x[j] & 255;
            k = MessageDigest.getInstance(sum % 3 == 0 ? "SHA-256" : sum % 3 == 1 ? "SHA-384" : "SHA-512").digest(x);
            if (i >= 63 && (x[x.length - 1] & 255) <= i + 1 - 32) return Arrays.copyOf(k, 32);
        }
    }

    private byte[] decrypt(byte[] b, int num, int gen) throws IOException {
        try {
            byte[] k = key;
            if (!method.equals("AESV3")) {
                MessageDigest md = MessageDigest.getInstance("MD5");
                md.update(key);
                md.update(new byte[]{(byte) num, (byte) (num >> 8), (byte) (num >> 16), (byte) gen, (byte) (gen >> 8)});
                if (method.equals("AESV2")) md.update(new byte[]{0x73, 0x41, 0x6C, 0x54});
                k = Arrays.copyOf(md.digest(), Math.min(16, key.length + 5));
            }
            if (method.equals("V2")) return rc4(k, b);
            int n = (b.length - 16) / 16 * 16;
            if (n <= 0) return new byte[0];
            Cipher c = Cipher.getInstance("AES/CBC/NoPadding");
            c.init(Cipher.DECRYPT_MODE, new SecretKeySpec(k, "AES"), new IvParameterSpec(b, 0, 16));
            byte[] out = c.doFinal(b, 16, n);
            int pad = out[n - 1];
            return pad > 0 && pad <= 16 ? Arrays.copyOf(out, n - pad) : out;
        } catch (GeneralSecurityException e) {
            throw new IOException("unreadable", e);
        }
    }

    private static byte[] rc4(byte[] key, byte[] in) {
        int[] s = new int[256];
        for (int i = 0; i < 256; i++) s[i] = i;
        for (int i = 0, j = 0; i < 256; i++) {
            j = j + s[i] + (key[i % key.length] & 255) & 255;
            int t = s[i]; s[i] = s[j]; s[j] = t;
        }
        byte[] out = new byte[in.length];
        for (int n = 0, i = 0, j = 0; n < in.length; n++) {
            i = i + 1 & 255;
            j = j + s[i] & 255;
            int t = s[i]; s[i] = s[j]; s[j] = t;
            out[n] = (byte) (in[n] ^ s[s[i] + s[j] & 255]);
        }
        return out;
    }

    // ---------- fonts: which letter each code stands for, and how wide it is ----------
    private static final class Font {
        boolean wide;                                  // two or more bytes per letter
        final Map<Integer, String> letters = new HashMap<>();
        final Map<Integer, Double> widths = new HashMap<>();
        final List<int[]> lengths = new ArrayList<>(); // {bytes, from, to}
        double usual = 0.5, scale = 0.001;
    }

    /** Helvetica's letter widths from the space to "~", for files that rely on the reader's own fonts. */
    private static final int[] HELVETICA = {278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556,
            278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611,
            278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584};
    private static final Map<String, String> GLYPHS = new HashMap<>();
    static {
        String names = "space= zero=0 one=1 two=2 three=3 four=4 five=5 six=6 seven=7 eight=8 nine=9 period=. comma=, hyphen=- minus=- endash=- emdash=- sfthyphen=- slash=/ colon=: semicolon=; "
                + "parenleft=( parenright=) plus=+ equal== underscore=_ ampersand=& at=@ numbersign=# percent=% asterisk=* quotesingle=' quoteright=' quoteleft=` quotedbl=\" exclam=! question=? "
                + "dollar=$ less=< greater=> bar=| bracketleft=[ bracketright=] backslash=\\ braceleft={ braceright=} asciitilde=~ asciicircum=^ grave=` bullet=* fi=fi fl=fl ff=ff ffi=ffi ffl=ffl";
        for (String n : names.split(" (?=[a-z])")) {
            int at = n.indexOf('=');
            GLYPHS.put(n.substring(0, at), at + 1 == n.length() ? " " : n.substring(at + 1));
        }
    }

    private static String glyph(String name) {
        int dot = name.indexOf('.');
        if (dot > 0) name = name.substring(0, dot);
        if (GLYPHS.containsKey(name)) return GLYPHS.get(name);
        if (name.length() == 1) return name;
        try {
            if (name.matches("uni[0-9A-Fa-f]{4}")) return String.valueOf((char) Integer.parseInt(name.substring(3), 16));
            if (name.matches("u[0-9A-Fa-f]{4,6}")) return new String(Character.toChars(Integer.parseInt(name.substring(1), 16)));
        } catch (IllegalArgumentException e) { /* not a letter */ }
        return null;
    }

    private final Map<Object, Font> fonts = new HashMap<>();

    private Font font(Object ref) throws IOException {
        Object id = ref instanceof Ref ? (Object) ((Ref) ref).n : ref;
        if (id == null) return new Font();
        Font f = fonts.get(id);
        if (f != null) return f;
        fonts.put(id, f = new Font());
        Map<String, Object> d = map(ref);
        f.wide = is(d.get("Subtype"), "Type0");
        if (f.wide) {
            Map<String, Object> kid = list(d.get("DescendantFonts")).isEmpty() ? map(null) : map(list(d.get("DescendantFonts")).get(0));
            f.usual = num(kid.get("DW"), 1000);
            List<Object> w = list(kid.get("W"));
            for (int i = 0; i + 1 < w.size(); ) {
                int from = (int) num(w.get(i), 0);
                Object second = get(w.get(i + 1));
                if (second instanceof List) {
                    for (Object x : list(second)) f.widths.put(from++, num(x, f.usual));
                    i += 2;
                } else {
                    int to = Math.min((int) num(second, 0), from + 65535);
                    double x = i + 2 < w.size() ? num(w.get(i + 2), f.usual) : f.usual;
                    for (; from <= to; from++) f.widths.put(from, x);
                    i += 3;
                }
            }
            if (get(d.get("Encoding")) instanceof Stream) cmap(data(d.get("Encoding")), f, true);
            if (get(d.get("ToUnicode")) instanceof Stream) cmap(data(d.get("ToUnicode")), f, false);
            return f;
        }
        String base = get(d.get("BaseFont")) instanceof Name ? ((Name) get(d.get("BaseFont"))).s : "";
        byte[] one = new byte[1];
        for (int i = 32; i < 256; i++) {
            one[0] = (byte) i;
            f.letters.put(i, new String(one, Charset.forName("windows-1252")));
            f.widths.put(i, base.contains("Courier") ? 600.0 : i < 127 ? (double) HELVETICA[i - 32] : 556.0);
        }
        f.usual = num(map(d.get("FontDescriptor")).get("MissingWidth"), base.contains("Courier") ? 600 : 500);
        List<Object> w = list(d.get("Widths"));
        int first = (int) num(d.get("FirstChar"), 0);
        for (int i = 0; i < w.size(); i++) f.widths.put(first + i, num(w.get(i), f.usual));
        if (is(d.get("Subtype"), "Type3")) {
            List<Object> m = list(d.get("FontMatrix"));
            if (m.size() == 6) f.scale = Math.abs(num(m.get(0), 0.001));
        }
        int code = 0;
        for (Object x : list(map(d.get("Encoding")).get("Differences"))) {
            x = get(x);
            if (x instanceof Double) code = ((Double) x).intValue();
            else if (x instanceof Name) {
                String s = glyph(((Name) x).s);
                if (s == null) f.letters.remove(code); else f.letters.put(code, s);
                code++;
            }
        }
        if (get(d.get("ToUnicode")) instanceof Stream) cmap(data(d.get("ToUnicode")), f, false);
        return f;
    }

    private static int code(byte[] b) {
        int v = 0;
        for (byte x : b) v = v << 8 | x & 255;
        return v;
    }

    private static void cmap(byte[] b, Font f, boolean lengthsOnly) throws IOException {
        Lexer x = new Lexer(b, 0, false);
        List<Object> held = new ArrayList<>();
        for (Object o; (o = x.next(0)) != END; ) {
            if (!(o instanceof Op)) { held.add(o); continue; }
            String op = ((Op) o).s;
            if (op.equals("endcodespacerange") && lengthsOnly) {
                for (int i = 0; i + 1 < held.size(); i += 2)
                    if (held.get(i) instanceof byte[] && held.get(i + 1) instanceof byte[]) f.lengths.add(new int[]{((byte[]) held.get(i)).length, code((byte[]) held.get(i)), code((byte[]) held.get(i + 1))});
            } else if (op.equals("endbfchar") && !lengthsOnly) {
                for (int i = 0; i + 1 < held.size(); i += 2)
                    if (held.get(i) instanceof byte[] && held.get(i + 1) instanceof byte[]) f.letters.put(code((byte[]) held.get(i)), utf16((byte[]) held.get(i + 1), 0));
            } else if (op.equals("endbfrange") && !lengthsOnly) {
                for (int i = 0; i + 2 < held.size(); i += 3) {
                    if (!(held.get(i) instanceof byte[]) || !(held.get(i + 1) instanceof byte[])) continue;
                    int from = code((byte[]) held.get(i)), to = Math.min(code((byte[]) held.get(i + 1)), from + 65535);
                    Object out = held.get(i + 2);
                    for (int c = from; c <= to; c++) {
                        if (out instanceof byte[]) f.letters.put(c, utf16((byte[]) out, c - from));
                        else if (out instanceof List && c - from < ((List<?>) out).size() && ((List<?>) out).get(c - from) instanceof byte[]) f.letters.put(c, utf16((byte[]) ((List<?>) out).get(c - from), 0));
                    }
                }
            }
            held.clear();
        }
    }

    private static String utf16(byte[] b, int add) {
        if (b.length == 1) return String.valueOf((char) ((b[0] & 255) + add));
        String s = new String(b, StandardCharsets.UTF_16BE);
        return add == 0 || s.isEmpty() ? s : s.substring(0, s.length() - 1) + (char) (s.charAt(s.length() - 1) + add);
    }

    // ---------- pages ----------
    private static final class Glyph {
        String s;
        double x0, x1, y, size;
    }
    private static final class Pen implements Cloneable {
        double[] at = {1, 0, 0, 1, 0, 0};
        Font font = new Font();
        double size = 1, gap, wordGap, stretch = 1, lead, rise;
        Pen copy() {
            try { return (Pen) clone(); } catch (CloneNotSupportedException e) { throw new IllegalStateException(e); }
        }
    }

    private static double[] times(double[] a, double[] b) {
        return new double[]{a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3],
                a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]};
    }

    private String pages() throws IOException {
        List<Map<String, Object>> found = new ArrayList<>();
        walk(map(trailer.get("Root")).get("Pages"), new HashMap<String, Object>(), found, new HashSet<Integer>(), 0);
        if (found.isEmpty()) { // damaged page list: take the pages in the order they were written
            List<Integer> ids = new ArrayList<>(objects.keySet());
            Collections.sort(ids);
            for (int id : ids) if (objects.get(id) instanceof Map && is(map(objects.get(id)).get("Type"), "Page")) found.add(map(objects.get(id)));
        }
        StringBuilder out = new StringBuilder("[");
        for (int i = 0; i < found.size() && i < MAX_PAGES; i++) {
            if (i > 0) out.append(',');
            page(found.get(i), out);
        }
        return out.append(']').toString();
    }

    private void walk(Object node, Map<String, Object> from, List<Map<String, Object>> found, Set<Integer> seen, int depth) {
        if (depth > MAX_DEPTH || found.size() >= MAX_PAGES || node instanceof Ref && !seen.add(((Ref) node).n)) return;
        Map<String, Object> d = map(node), all = new HashMap<>(d);
        for (String k : new String[]{"Resources", "MediaBox", "Rotate"}) if (!all.containsKey(k) && from.containsKey(k)) all.put(k, from.get(k));
        if (d.containsKey("Kids")) for (Object kid : list(d.get("Kids"))) walk(kid, all, found, seen, depth + 1);
        else if (!d.isEmpty()) found.add(all);
    }

    private void page(Map<String, Object> page, StringBuilder out) throws IOException {
        List<Object> box = list(page.get("MediaBox"));
        double x = 0, y = 0, w = 612, h = 792;
        if (box.size() == 4) {
            x = Math.min(num(box.get(0), 0), num(box.get(2), 612));
            y = Math.min(num(box.get(1), 0), num(box.get(3), 792));
            w = Math.abs(num(box.get(2), 612) - num(box.get(0), 0));
            h = Math.abs(num(box.get(3), 792) - num(box.get(1), 0));
        }
        int turn = (((int) num(page.get("Rotate"), 0) / 90) % 4 + 4) % 4;
        Pen pen = new Pen(); // from here on, y runs down the page as it is seen on screen
        pen.at = turn == 0 ? new double[]{1, 0, 0, -1, -x, y + h} : turn == 1 ? new double[]{0, 1, 1, 0, -y, -x} : turn == 2 ? new double[]{-1, 0, 0, 1, x + w, -y} : new double[]{0, -1, -1, 0, y + h, x + w};
        ByteArrayOutputStream all = new ByteArrayOutputStream();
        Object c = get(page.get("Contents"));
        for (Object part : c instanceof List ? list(c) : Collections.singletonList(c)) {
            byte[] b = data(part);
            all.write(b, 0, b.length);
            all.write('\n');
        }
        List<Glyph> glyphs = new ArrayList<>();
        draw(all.toByteArray(), map(page.get("Resources")), pen, glyphs, 0);
        lines(glyphs, out);
    }

    private static double n(List<Object> a, int fromEnd) {
        int i = a.size() - fromEnd;
        return i >= 0 && a.get(i) instanceof Double ? (Double) a.get(i) : 0;
    }

    private static double[] matrix(List<Object> a) { return new double[]{n(a, 6), n(a, 5), n(a, 4), n(a, 3), n(a, 2), n(a, 1)}; }

    private void draw(byte[] b, Map<String, Object> res, Pen pen, List<Glyph> out, int depth) throws IOException {
        if (depth > 12 || ++forms > MAX_FORMS) return;
        Lexer x = new Lexer(b, 0, false);
        List<Object> a = new ArrayList<>();
        List<Pen> saved = new ArrayList<>();
        double[] line = {1, 0, 0, 1, 0, 0}, tm = line;
        for (Object o; (o = x.next(0)) != END; ) {
            if (!(o instanceof Op)) {
                if (a.size() < 1000) a.add(o);
                continue;
            }
            Object last = a.isEmpty() ? null : a.get(a.size() - 1);
            switch (((Op) o).s) {
                case "q": if (saved.size() < 500) saved.add(pen.copy()); break;
                case "Q": if (!saved.isEmpty()) pen = saved.remove(saved.size() - 1); break;
                case "cm": pen.at = times(matrix(a), pen.at); break;
                case "BT": tm = line = new double[]{1, 0, 0, 1, 0, 0}; break;
                case "Tf":
                    pen.size = n(a, 1);
                    if (a.size() > 1 && a.get(a.size() - 2) instanceof Name) pen.font = font(map(res.get("Font")).get(((Name) a.get(a.size() - 2)).s));
                    break;
                case "Tm": tm = line = matrix(a); break;
                case "TD": pen.lead = -n(a, 1); // then as Td
                case "Td": tm = line = times(new double[]{1, 0, 0, 1, n(a, 2), n(a, 1)}, line); break;
                case "T*": tm = line = times(new double[]{1, 0, 0, 1, 0, -pen.lead}, line); break;
                case "Tc": pen.gap = n(a, 1); break;
                case "Tw": pen.wordGap = n(a, 1); break;
                case "Tz": pen.stretch = n(a, 1) / 100; break;
                case "TL": pen.lead = n(a, 1); break;
                case "Ts": pen.rise = n(a, 1); break;
                case "\"": pen.wordGap = n(a, 3); pen.gap = n(a, 2); // then as '
                case "'": tm = line = times(new double[]{1, 0, 0, 1, 0, -pen.lead}, line); // then as Tj
                case "Tj": if (last instanceof byte[]) tm = show((byte[]) last, pen, tm, out); break;
                case "TJ":
                    if (last instanceof List) for (Object part : (List<?>) last) {
                        if (part instanceof byte[]) tm = show((byte[]) part, pen, tm, out);
                        else if (part instanceof Double) tm = times(new double[]{1, 0, 0, 1, -(Double) part / 1000 * pen.size * pen.stretch, 0}, tm);
                    }
                    break;
                case "Do":
                    if (!(last instanceof Name)) break;
                    Object form = get(map(res.get("XObject")).get(((Name) last).s));
                    if (!(form instanceof Stream) || !is(((Stream) form).dict.get("Subtype"), "Form")) break;
                    Map<String, Object> d = ((Stream) form).dict;
                    Pen inner = pen.copy();
                    List<Object> m = new ArrayList<>();
                    for (Object v : list(d.get("Matrix"))) m.add(get(v));
                    if (m.size() == 6) inner.at = times(matrix(m), pen.at);
                    draw(data(form), d.containsKey("Resources") ? map(d.get("Resources")) : res, inner, out, depth + 1);
                    break;
                case "ID": { // a small picture inside the page: jump to its end
                    int p = x.p;
                    do p = find(b, "EI", p + 1, b.length);
                    while (p > 0 && !(Lexer.space(b[p - 1]) && (p + 2 >= b.length || Lexer.space(b[p + 2]))));
                    x.p = p < 0 ? b.length : p + 2;
                    break;
                }
                default:
            }
            a.clear();
        }
    }

    private double[] show(byte[] s, Pen pen, double[] tm, List<Glyph> out) throws IOException {
        Font f = pen.font;
        for (int i = 0; i < s.length; ) {
            int len = 1, code = s[i] & 255;
            if (f.wide) {
                len = 0;
                for (int n = 1; n <= 4 && i + n <= s.length && len == 0; n++) {
                    int c = code(Arrays.copyOfRange(s, i, i + n));
                    for (int[] r : f.lengths) if (r[0] == n && c >= r[1] && c <= r[2]) { len = n; break; }
                }
                if (len == 0) len = Math.min(2, s.length - i);
                code = code(Arrays.copyOfRange(s, i, i + len));
            }
            i += len;
            Double w = f.widths.get(code);
            double move = (w == null ? f.usual : w) * f.scale * pen.size, step = (move + pen.gap + (len == 1 && code == 32 ? pen.wordGap : 0)) * pen.stretch;
            double[] at = times(new double[]{1, 0, 0, 1, 0, pen.rise}, times(tm, pen.at));
            String letter = f.letters.get(code);
            double size = Math.hypot(at[2], at[3]) * Math.abs(pen.size) * (f.scale > 0.002 ? f.scale * 1000 : 1);
            // Only upright text: sideways words are watermarks and margins.
            if (letter != null && at[0] * pen.size > 0 && Math.abs(at[1]) < 0.05 * Math.abs(at[0]) && size > 0.5) {
                if (++glyphCount > MAX_GLYPHS) throw new IOException("too large");
                Glyph g = new Glyph();
                g.s = letter;
                g.x0 = at[4];
                g.x1 = at[4] + move * pen.stretch * at[0];
                g.y = at[5];
                g.size = size;
                out.add(g);
            }
            tm = times(new double[]{1, 0, 0, 1, step, 0}, tm);
        }
        return tm;
    }

    /** Letters may be drawn in any order; put them back into lines and words. */
    private static void lines(List<Glyph> all, StringBuilder out) {
        Collections.sort(all, (a, b) -> Double.compare(a.y, b.y));
        out.append('[');
        boolean firstLine = true;
        for (int i = 0; i < all.size(); ) {
            int end = i;
            while (end < all.size() && all.get(end).y - all.get(i).y <= 0.3 * Math.min(all.get(i).size, all.get(end).size)) end++;
            if (end == i) end++;
            List<Glyph> line = new ArrayList<>(all.subList(i, end));
            i = end;
            Collections.sort(line, (a, b) -> Double.compare(a.x0, b.x0));
            StringBuilder words = new StringBuilder(), word = new StringBuilder();
            double from = 0, to = 0, size = 0;
            Glyph last = null;
            for (Glyph g : line) {
                boolean blank = g.s.trim().isEmpty() || g.s.equals("\u00a0");
                // Fake bold is the same letter drawn twice, almost in the same place.
                if (!blank && last != null && last.s.equals(g.s) && g.x0 - last.x0 < 0.12 * g.size) continue;
                if (word.length() > 0 && (blank || g.x0 - to > 0.2 * g.size)) { add(words, word, from, to); word.setLength(0); }
                if (blank) continue;
                if (word.length() == 0) { from = g.x0; to = g.x1; }
                word.append(g.s);
                to = Math.max(to, g.x1);
                size = Math.max(size, g.size);
                last = g;
            }
            if (word.length() > 0) add(words, word, from, to);
            if (words.length() == 0) continue;
            if (!firstLine) out.append(',');
            firstLine = false;
            out.append("{\"y\":").append(round(line.get(0).y)).append(",\"s\":").append(round(size)).append(",\"w\":[").append(words).append("]}");
        }
        out.append(']');
    }

    private static double round(double v) { return Double.isNaN(v) || Double.isInfinite(v) || Math.abs(v) > 1e6 ? 0 : Math.round(v * 10) / 10.0; }

    private static void add(StringBuilder words, StringBuilder word, double from, double to) {
        if (words.length() > 0) words.append(',');
        words.append('[').append(round(from)).append(',').append(round(to)).append(",\"");
        for (int i = 0; i < word.length(); i++) {
            char c = word.charAt(i);
            if (c == '"' || c == '\\') words.append('\\').append(c);
            else if (c < 32 || c == 0x2028 || c == 0x2029 || c >= 0xD800 && c < 0xE000) words.append(' ');
            else words.append(c);
        }
        words.append("\"]");
    }
}
