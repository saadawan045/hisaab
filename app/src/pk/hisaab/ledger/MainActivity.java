package pk.hisaab.ledger;

import android.Manifest;
import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.util.AtomicFile;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/** Thin shell: shows the bundled screens and gives them storage, SMS and backup files. */
public class MainActivity extends Activity {
    private static final int SMS = 1, EXPORT = 2, IMPORT = 3, STATEMENT = 4;
    private static final int PAGE = 500, MAX_BACKUP = 32 * 1024 * 1024;
    private WebView web;
    private AtomicFile store;
    private final JSONArray files = new JSONArray(); // statements waiting for app.js; guarded by itself
    private final List<Object[]> locked = new ArrayList<>(); // {name, bytes} of PDFs waiting for a password; memory only, guarded by files

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        store = new AtomicFile(new File(getFilesDir(), "ledger.json"));

        web = new WebView(this);
        web.getSettings().setJavaScriptEnabled(true);
        web.addJavascriptInterface(new Phone(), "Phone");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return true; // never leave the bundled page
            }
        });

        web.setBackgroundColor(0xFF0A110E); // no white flash while the page loads
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(0xFF0A110E);
        root.addView(web);
        // Android 15+ draws under the system bars, so keep clear of them and the keyboard.
        root.setOnApplyWindowInsetsListener((v, in) -> {
            v.setPadding(in.getSystemWindowInsetLeft(), in.getSystemWindowInsetTop(),
                    in.getSystemWindowInsetRight(), in.getSystemWindowInsetBottom());
            return in.consumeSystemWindowInsets();
        });
        getWindow().setStatusBarColor(0xFF0A110E);
        getWindow().setNavigationBarColor(0xFF131D19);
        setContentView(root);
        web.loadUrl("file:///android_asset/index.html");
        if (saved == null) receive(getIntent());

        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(0, this::goBack);
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        receive(intent);
    }

    /** Statements shared to Hisaab from another app. */
    @SuppressWarnings("deprecation")
    private void receive(Intent intent) {
        if (intent == null || intent.getAction() == null || (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        List<Uri> list = new ArrayList<>();
        if (Intent.ACTION_SEND.equals(intent.getAction())) {
            Uri one = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            if (one != null) list.add(one);
        } else if (Intent.ACTION_SEND_MULTIPLE.equals(intent.getAction())) {
            List<Uri> many = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
            if (many != null) list.addAll(many);
        } else if (Intent.ACTION_VIEW.equals(intent.getAction()) && intent.getData() != null) {
            list.add(intent.getData());
        }
        readFiles(list);
    }

    private void readFiles(List<Uri> list) {
        if (list.isEmpty()) return;
        js("window.App && App.reading && App.reading()");
        new Thread(() -> {
            synchronized (files) {
                locked.clear();
            }
            for (Uri uri : list) {
                if (uri == null || !"content".equals(uri.getScheme())) continue; // never a path into our own storage
                byte[] bytes = new byte[0];
                try (InputStream in = getContentResolver().openInputStream(uri)) {
                    bytes = readAll(in);
                } catch (Exception e) { /* an empty file is reported as unreadable */ }
                if (PdfText.isPdf(bytes)) readPdf(fileName(uri), bytes, "");
                else hand(fileName(uri), "text", asText(bytes));
            }
            runOnUiThread(() -> js("window.App && App.files()"));
        }).start();
    }

    private void readPdf(String name, byte[] bytes, String password) {
        try {
            hand(name, "pdf", PdfText.read(bytes, password));
        } catch (PdfText.Locked e) {
            synchronized (files) {
                if (locked.size() < 36) locked.add(new Object[]{name, bytes});
            }
            hand(name, "locked", password.isEmpty() ? "new" : "wrong");
        } catch (IOException e) {
            hand(name, "error", "pdf");
        }
    }

    private void hand(String name, String kind, String value) {
        try {
            JSONObject file = new JSONObject().put("name", name).put(kind, value);
            synchronized (files) {
                if (files.length() < 36) files.put(file);
            }
        } catch (org.json.JSONException e) { /* cannot happen with plain text */ }
    }

    private String fileName(Uri uri) {
        try (Cursor c = getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (c != null && c.moveToFirst() && c.getString(0) != null) return c.getString(0);
        } catch (Exception e) { /* the name is only a hint */ }
        return "";
    }

    @Override
    protected void onResume() {
        super.onResume();
        AlertListener.onNew = () -> runOnUiThread(() -> js("window.App && App.resume()"));
        AlertListener.wake(this);
        js("window.App && App.resume()");
    }

    @Override
    protected void onPause() {
        AlertListener.onNew = null;
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        goBack();
    }

    private void goBack() {
        web.evaluateJavascript("!!(window.App && App.back())", r -> {
            if (!"true".equals(r)) moveTaskToBack(true);
        });
    }

    private void js(String code) {
        web.evaluateJavascript(code, null);
    }

    private boolean smsAllowed() {
        return checkSelfPermission(Manifest.permission.READ_SMS) == PackageManager.PERMISSION_GRANTED;
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] names, int[] results) {
        if (code == SMS) js("App.smsAnswer()");
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        if (result != RESULT_OK || data == null) return;
        if (code == STATEMENT) {
            List<Uri> list = new ArrayList<>();
            ClipData many = data.getClipData();
            if (many != null) for (int i = 0; i < many.getItemCount(); i++) list.add(many.getItemAt(i).getUri());
            else if (data.getData() != null) list.add(data.getData());
            readFiles(list);
            return;
        }
        if (data.getData() == null) return;
        Uri uri = data.getData();
        if (code == EXPORT) {
            boolean ok = false;
            try (OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
                out.write(store.readFully());
                ok = true;
            } catch (Exception e) { /* reported to the person below */ }
            js("App.exported(" + ok + ")");
        } else if (code == IMPORT) {
            String text = "";
            try (InputStream in = getContentResolver().openInputStream(uri)) {
                text = asText(readAll(in));
            } catch (Exception e) { /* empty text is reported as a bad backup */ }
            js("App.imported(" + JSONObject.quote(text).replace("\u2028", "\\u2028").replace("\u2029", "\\u2029") + ")");
        }
    }

    private static byte[] readAll(InputStream in) throws IOException {
        ByteArrayOutputStream all = new ByteArrayOutputStream();
        byte[] part = new byte[16384];
        for (int n; (n = in.read(part)) > 0; ) {
            all.write(part, 0, n);
            if (all.size() > MAX_BACKUP) throw new IOException("too large");
        }
        return all.toByteArray();
    }

    private static String asText(byte[] b) {
        // Some banks save CSV files in Excel's 16-bit text format.
        boolean wide = b.length > 1 && ((b[0] == (byte) 0xFF && b[1] == (byte) 0xFE) || (b[0] == (byte) 0xFE && b[1] == (byte) 0xFF));
        return new String(b, wide ? StandardCharsets.UTF_16 : StandardCharsets.UTF_8);
    }

    /** Called from app.js, on a background thread. */
    private class Phone {
        @JavascriptInterface
        public String load() {
            try {
                return new String(store.readFully(), StandardCharsets.UTF_8); // also recovers an interrupted save
            } catch (FileNotFoundException e) {
                return "";
            } catch (IOException e) {
                return "unreadable"; // app.js then refuses to overwrite the file
            }
        }

        @JavascriptInterface
        public boolean save(String text) {
            FileOutputStream out = null;
            try {
                out = store.startWrite(); // the old file survives if this is interrupted
                out.write(text.getBytes(StandardCharsets.UTF_8));
                store.finishWrite(out);
                return true;
            } catch (IOException e) {
                if (out != null) store.failWrite(out);
                return false;
            }
        }

        @JavascriptInterface
        public boolean hasSms() {
            return smsAllowed();
        }

        @JavascriptInterface
        public void askSms() {
            runOnUiThread(() -> {
                if (smsAllowed()) js("App.smsAnswer()");
                else requestPermissions(new String[]{Manifest.permission.READ_SMS}, SMS);
            });
        }

        @JavascriptInterface
        public boolean hasNotes() {
            return AlertListener.allowed(MainActivity.this);
        }

        /** Opens Android's own switch; only the person can turn this on. */
        @JavascriptInterface
        public void askNotes() {
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS));
                } catch (Exception e) {
                    appInfo();
                }
            });
        }

        /** Android 13+ can block this switch for apps installed outside a store; it is unblocked here. */
        @JavascriptInterface
        public void appInfo() {
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getPackageName(), null)));
                } catch (Exception e) { /* no such screen on this phone */ }
            });
        }

        @JavascriptInterface
        public void setBanks(String apps) {
            AlertListener.setBanks(MainActivity.this, apps);
        }

        /** {on: switch is on, live: Android is connected to us, seen: last notification of any kind, free: no battery limit}. */
        @JavascriptInterface
        public String noteHealth() {
            PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
            try {
                return new JSONObject().put("on", hasNotes()).put("live", AlertListener.connected).put("seen", AlertListener.lastSeen)
                        .put("free", pm.isIgnoringBatteryOptimizations(getPackageName())).toString();
            } catch (org.json.JSONException e) {
                return "{}";
            }
        }

        /** Android's own list, where the person can let Hisaab run without battery limits. */
        @JavascriptInterface
        public void askBattery() {
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
                } catch (Exception e) {
                    appInfo();
                }
            });
        }

        @JavascriptInterface
        public String readNotes() {
            return AlertListener.waiting(MainActivity.this);
        }

        @JavascriptInterface
        public void forgetNotes(int n) {
            AlertListener.forget(MainActivity.this, n);
        }

        /** Inbox messages received after the given time, oldest first, one page at a time. */
        @JavascriptInterface
        public String readSms(String after) {
            JSONArray list = new JSONArray();
            if (!smsAllowed()) return "[]";
            try (Cursor c = getContentResolver().query(Uri.parse("content://sms/inbox"),
                    new String[]{"address", "body", "date"}, "date > ?", new String[]{after}, "date ASC")) {
                long last = -1;
                while (c != null && c.moveToNext()) {
                    long date = c.getLong(2);
                    // Never split messages that share a timestamp, or the next page would skip some.
                    if (list.length() >= PAGE && date != last) break;
                    last = date;
                    list.put(new JSONObject().put("s", String.valueOf(c.getString(0)))
                            .put("b", String.valueOf(c.getString(1))).put("t", date));
                }
            } catch (Exception e) {
                return "[]";
            }
            return list.toString();
        }

        @JavascriptInterface
        public void exportFile(String text) {
            save(text);
            pick(new Intent(Intent.ACTION_CREATE_DOCUMENT).setType("application/json")
                    .putExtra(Intent.EXTRA_TITLE, "hisaab-backup.json"), EXPORT);
        }

        @JavascriptInterface
        public void importFile() {
            pick(new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*"), IMPORT);
        }

        @JavascriptInterface
        public void pickStatements() {
            pick(new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true), STATEMENT);
        }

        /** Tries the password on every locked PDF; most people have the same one for all their months. It is not kept. */
        @JavascriptInterface
        public void unlock(String password) {
            new Thread(() -> {
                List<Object[]> all;
                synchronized (files) {
                    all = new ArrayList<>(locked);
                    locked.clear();
                }
                for (Object[] f : all) readPdf((String) f[0], (byte[]) f[1], password);
                runOnUiThread(() -> js("App.files()"));
            }).start();
        }

        @JavascriptInterface
        public void dropLocked() {
            synchronized (files) {
                locked.clear();
            }
        }

        /** Hands over the waiting statements and forgets them: {name} with text, pdf (words and places), locked ("new" or "wrong") or error. */
        @JavascriptInterface
        public String takeFiles() {
            synchronized (files) {
                String all = files.toString();
                while (files.length() > 0) files.remove(0);
                return all;
            }
        }

        private void pick(Intent intent, int code) {
            runOnUiThread(() -> {
                try {
                    startActivityForResult(intent.addCategory(Intent.CATEGORY_OPENABLE), code);
                } catch (Exception e) {
                    js("App.exported(false)");
                }
            });
        }
    }
}
