package pk.hisaab.ledger;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.util.AtomicFile;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;

/** The ledger file and the SMS inbox. Shared by the screens and the warning check, so one never reads while the other writes. */
final class Store {
    private static final int PAGE = 500;

    private static AtomicFile file(Context c) {
        return new AtomicFile(new File(c.getFilesDir(), "ledger.json"));
    }

    static synchronized byte[] read(Context c) throws IOException {
        return file(c).readFully(); // also recovers an interrupted save
    }

    static String load(Context c) {
        try {
            return new String(read(c), StandardCharsets.UTF_8);
        } catch (FileNotFoundException e) {
            return "";
        } catch (IOException e) {
            return "unreadable"; // app.js then refuses to overwrite the file
        }
    }

    static synchronized boolean save(Context c, String text) {
        AtomicFile store = file(c);
        FileOutputStream out = null;
        try {
            out = store.startWrite(); // the old file survives if this is interrupted
            out.write(text.getBytes(StandardCharsets.UTF_8));
            store.finishWrite(out);
        } catch (IOException e) {
            if (out != null) store.failWrite(out);
            return false;
        }
        Warner.forget(c);
        return true;
    }

    /** Inbox messages received after the given time, oldest first, one page at a time. */
    static String sms(Context c, String after) {
        JSONArray list = new JSONArray();
        if (c.checkSelfPermission(Manifest.permission.READ_SMS) != PackageManager.PERMISSION_GRANTED) return "[]";
        try (Cursor q = c.getContentResolver().query(Uri.parse("content://sms/inbox"),
                new String[]{"address", "body", "date"}, "date > ?", new String[]{after}, "date ASC")) {
            long last = -1;
            while (q != null && q.moveToNext()) {
                long date = q.getLong(2);
                // Never split messages that share a timestamp, or the next page would skip some.
                if (list.length() >= PAGE && date != last) break;
                last = date;
                list.put(new JSONObject().put("s", String.valueOf(q.getString(0)))
                        .put("b", String.valueOf(q.getString(1))).put("t", date));
            }
        } catch (Exception e) {
            return "[]";
        }
        return list.toString();
    }
}
