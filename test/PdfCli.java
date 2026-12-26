package pk.hisaab.ledger;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;

/** For the tests only: prints what PdfText finds in each "file=password" given, one line each. */
class PdfCli {
    public static void main(String[] args) throws Exception {
        StringBuilder out = new StringBuilder();
        for (String a : args) {
            int at = a.lastIndexOf('=');
            String r;
            try { r = PdfText.read(Files.readAllBytes(Paths.get(a.substring(0, at))), a.substring(at + 1)); }
            catch (PdfText.Locked e) { r = "\"locked\""; }
            catch (java.io.IOException e) { r = "\"unreadable\""; }
            out.append(r).append('\n');
        }
        System.out.write(out.toString().getBytes(StandardCharsets.UTF_8));
        System.out.flush();
    }
}
