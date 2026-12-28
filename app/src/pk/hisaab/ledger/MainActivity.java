package pk.hisaab.ledger;

import android.Manifest;
import android.app.Activity;
import android.app.KeyguardManager;
import android.appwidget.AppWidgetManager;
import android.content.ClipData;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.PowerManager;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.speech.tts.TextToSpeech;
import android.speech.tts.Voice;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/** Thin shell: shows the bundled screens and gives them storage, SMS and backup files. */
public class MainActivity extends Activity {
    private static final int SMS = 1, EXPORT = 2, IMPORT = 3, STATEMENT = 4, WARN = 5, RESET = 6;
    static final String START = "pk.hisaab.ledger.START";
    private static final int MAX_BACKUP = 32 * 1024 * 1024;
    private WebView web;
    private volatile String start = ""; // "out", "in" or "due": the home screen button or reminder that was tapped
    private boolean busy;                // a file or screen-lock window of ours is in front, so Hisaab has not really been left
    private CancellationSignal finger;
    private TextToSpeech voice;
    private boolean voiceReady;
    private volatile String goal = ""; // the goal whose warning was tapped, until app.js opens it
    private final JSONArray files = new JSONArray(); // statements waiting for app.js; guarded by itself
    private final List<Object[]> locked = new ArrayList<>(); // {name, bytes} of PDFs waiting for a password; memory only, guarded by files

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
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
        secret();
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
        if (intent != null && intent.getStringExtra(Warner.GOAL) != null && (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0) goal = intent.getStringExtra(Warner.GOAL);
        if (intent != null && intent.getStringExtra(START) != null && (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0) start = intent.getStringExtra(START);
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
        Warner.clear(this);
        web.evaluateJavascript("window.App && App.resume()", r -> web.setVisibility(View.VISIBLE));
    }

    @Override
    protected void onStart() {
        super.onStart();
        // Hidden until app.js has covered it with the lock, so no amount flashes by.
        if (Lock.back(this)) web.setVisibility(View.INVISIBLE);
        busy = false;
    }

    @Override
    protected void onStop() {
        if (!busy) Lock.left();
        if (voice != null) voice.stop();
        super.onStop();
    }

    @Override
    protected void onPause() {
        AlertListener.onNew = null;
        super.onPause();
    }

    /** With the lock on, the list of recent apps must not show the ledger either. */
    private void secret() {
        if (Lock.on(this)) getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
    }

    private boolean canFinger() {
        if (Build.VERSION.SDK_INT < 28) return false;
        KeyguardManager k = (KeyguardManager) getSystemService(KEYGUARD_SERVICE);
        if (!k.isDeviceSecure()) return false;
        if (Build.VERSION.SDK_INT >= 30) return getSystemService(BiometricManager.class).canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG) == BiometricManager.BIOMETRIC_SUCCESS;
        return getPackageManager().hasSystemFeature(PackageManager.FEATURE_FINGERPRINT);
    }

    private void askFinger() {
        if (Build.VERSION.SDK_INT < 28 || !Lock.locked(this) || !Lock.finger(this) || !canFinger() || finger != null) return;
        CancellationSignal mine = finger = new CancellationSignal();
        BiometricPrompt.Builder b = new BiometricPrompt.Builder(this).setTitle("Hisaab حساب")
                .setNegativeButton("PIN", getMainExecutor(), (d, w) -> finger = null);
        if (Build.VERSION.SDK_INT >= 30) b.setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG);
        try {
            b.build().authenticate(mine, getMainExecutor(), new BiometricPrompt.AuthenticationCallback() {
                @Override
                public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult r) {
                    finger = null;
                    Lock.unlock(MainActivity.this);
                    js("App.unlocked()");
                }

                @Override
                public void onAuthenticationError(int code, CharSequence text) {
                    finger = null; // the PIN is still there
                }
            });
        } catch (RuntimeException e) {
            finger = null;
        }
    }

    /** Only with a voice that is stored on the phone: some voices send the words to the internet. */
    private void say(String text, String lang) {
        Voice best = null;
        try {
            Set<Voice> all = voice.getVoices();
            if (all != null) for (Voice v : all) {
                Set<String> f = v.getFeatures();
                if (!v.getLocale().getLanguage().equals(new Locale(lang).getLanguage()) || v.isNetworkConnectionRequired()
                        || (f != null && f.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED))) continue;
                if (best == null || v.getQuality() > best.getQuality()) best = v;
            }
        } catch (RuntimeException e) { /* some engines fail here; treated as no voice */ }
        if (best == null || voice.setVoice(best) != TextToSpeech.SUCCESS) js("App.noVoice()");
        else voice.speak(text, TextToSpeech.QUEUE_FLUSH, null, "hisaab");
    }

    @Override
    protected void onDestroy() {
        if (voice != null) voice.shutdown();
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
        else if (code == WARN) js("App.warnAnswer()");
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        if (code == RESET) {
            if (result != RESULT_OK) return;
            Lock.unlock(this);
            Lock.clear(this);
            secret();
            js("App.pinReset()");
            return;
        }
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
                out.write(Store.read(this));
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
            return Lock.locked(MainActivity.this) ? "unreadable" : Store.load(MainActivity.this);
        }

        @JavascriptInterface
        public boolean save(String text) {
            return !Lock.locked(MainActivity.this) && Store.save(MainActivity.this, text);
        }

        @JavascriptInterface
        public boolean hasLock() {
            return Lock.on(MainActivity.this);
        }

        @JavascriptInterface
        public boolean locked() {
            return Lock.locked(MainActivity.this);
        }

        @JavascriptInterface
        public int tryPin(String pin) {
            return Lock.attempt(MainActivity.this, pin);
        }

        @JavascriptInterface
        public void setPin(String pin) {
            Lock.set(MainActivity.this, pin);
            runOnUiThread(MainActivity.this::secret);
        }

        @JavascriptInterface
        public void clearPin() {
            Lock.clear(MainActivity.this);
            runOnUiThread(MainActivity.this::secret);
        }

        @JavascriptInterface
        public boolean canFinger() {
            return MainActivity.this.canFinger();
        }

        @JavascriptInterface
        public boolean fingerOn() {
            return Lock.finger(MainActivity.this) && MainActivity.this.canFinger();
        }

        @JavascriptInterface
        public void setFinger(boolean on) {
            Lock.setFinger(MainActivity.this, on);
        }

        @JavascriptInterface
        public void askFinger() {
            runOnUiThread(MainActivity.this::askFinger);
        }

        /** Forgotten PIN: whoever can open the phone's own screen lock may remove it. */
        @JavascriptInterface
        @SuppressWarnings("deprecation")
        public void resetPin() {
            runOnUiThread(() -> {
                Intent ask = ((KeyguardManager) getSystemService(KEYGUARD_SERVICE)).createConfirmDeviceCredentialIntent("Hisaab حساب", null);
                if (ask == null) {
                    js("App.noReset()");
                    return;
                }
                busy = true;
                startActivityForResult(ask, RESET);
            });
        }

        @JavascriptInterface
        public String takeStart() {
            String s = start;
            start = "";
            return s;
        }

        @JavascriptInterface
        public void setDues(String list) {
            Reminder.set(MainActivity.this, list);
        }

        @JavascriptInterface
        public boolean canRemind() {
            return Reminder.allowed(MainActivity.this);
        }

        /** Hands words to an app the person picks. Hisaab itself sends nothing. */
        @JavascriptInterface
        public void share(String text) {
            runOnUiThread(() -> {
                Intent send = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text);
                startActivity(Intent.createChooser(send, null).putExtra(Intent.EXTRA_EXCLUDE_COMPONENTS, new ComponentName[]{getComponentName()}));
            });
        }

        @JavascriptInterface
        public void speak(String text, String lang) {
            runOnUiThread(() -> {
                if (voice != null && voiceReady) {
                    say(text, lang);
                    return;
                }
                if (voice != null) voice.shutdown();
                voice = new TextToSpeech(MainActivity.this, status -> runOnUiThread(() -> {
                    voiceReady = status == TextToSpeech.SUCCESS;
                    if (voiceReady) say(text, lang);
                    else js("App.noVoice()");
                }));
            });
        }

        @JavascriptInterface
        public boolean canPin() {
            return Build.VERSION.SDK_INT >= 26 && AppWidgetManager.getInstance(MainActivity.this).isRequestPinAppWidgetSupported();
        }

        @JavascriptInterface
        public void pinWidget() {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= 26) AppWidgetManager.getInstance(MainActivity.this).requestPinAppWidget(new ComponentName(MainActivity.this, CashWidget.class), null, null);
            });
        }

        @JavascriptInterface
        public void setWarn(boolean on) {
            Warner.set(MainActivity.this, on);
        }

        @JavascriptInterface
        public boolean canWarn() {
            return Warner.allowed(MainActivity.this);
        }

        @JavascriptInterface
        public void askWarn() {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, WARN);
                else js("App.warnAnswer()");
            });
        }

        @JavascriptInterface
        public void warnSettings() {
            runOnUiThread(() -> {
                try {
                    if (Build.VERSION.SDK_INT < 26) appInfo();
                    else startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()));
                } catch (Exception e) {
                    appInfo();
                }
            });
        }

        @JavascriptInterface
        public String takeGoal() {
            String g = goal;
            goal = "";
            return g;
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
            return Store.sms(MainActivity.this, after);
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
                    busy = true;
                    startActivityForResult(intent.addCategory(Intent.CATEGORY_OPENABLE), code);
                } catch (Exception e) {
                    busy = false;
                    js("App.exported(false)");
                }
            });
        }
    }
}
