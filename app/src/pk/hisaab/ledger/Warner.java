package pk.hisaab.ledger;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Warns right after spending on a goal, while Hisaab is closed. An unseen page runs warn.js, so the same rules decide
 * here and on screen; this class only starts it and shows what it says. Everything here runs on the main thread,
 * except the page's calls into Bridge.
 */
final class Warner {
    static final String GOAL = "pk.hisaab.ledger.GOAL";
    private static final String CHANNEL = "goals";
    private static final int ID = 1;
    /** A bank's SMS and its app's alert often come together; waiting a moment makes one warning of them. */
    private static final long SETTLE = 2500, GIVE_UP = 30000;
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static Runnable waiting;
    private static WebView page;

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("warn", Context.MODE_PRIVATE);
    }

    static void set(Context c, boolean on) {
        prefs(c).edit().putBoolean("on", on).apply();
    }

    /** The ledger was saved, so it now holds every payment warned about. */
    static void forget(Context c) {
        prefs(c).edit().remove("said").apply();
    }

    private static NotificationManager manager(Context c) {
        return (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
    }

    static boolean allowed(Context c) {
        NotificationManager m = manager(c);
        if (!m.areNotificationsEnabled()) return false;
        if (Build.VERSION.SDK_INT < 26) return true;
        NotificationChannel ch = m.getNotificationChannel(CHANNEL);
        return ch == null || ch.getImportance() != NotificationManager.IMPORTANCE_NONE;
    }

    static void clear(Context c) {
        manager(c).cancelAll();
    }

    static void soon(Context any) {
        Context c = any.getApplicationContext();
        MAIN.post(() -> {
            if (!prefs(c).getBoolean("on", false)) return;
            if (waiting != null) MAIN.removeCallbacks(waiting);
            waiting = () -> check(c);
            MAIN.postDelayed(waiting, SETTLE);
        });
    }

    private static void check(Context c) {
        waiting = null;
        if (AlertListener.onNew != null || !allowed(c)) return; // on screen, the goal itself opens instead
        if (page != null) { // still busy with the payment before this one
            soon(c);
            return;
        }
        try {
            WebView w = new WebView(c);
            page = w;
            MAIN.postDelayed(() -> close(w), GIVE_UP);
            w.getSettings().setJavaScriptEnabled(true);
            w.addJavascriptInterface(new Bridge(c, w), "Phone");
            w.setWebViewClient(new WebViewClient() {
                @Override
                public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                    return true;
                }

                @Override
                public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                    close(w); // Android took the memory back; without this it would stop the whole app
                    return true;
                }
            });
            w.loadUrl("file:///android_asset/warn.html");
        } catch (RuntimeException e) {
            page = null; // WebView is being updated; the payment is still counted when Hisaab opens
        }
    }

    private static void close(WebView w) {
        if (page != w) return;
        page = null;
        w.destroy();
    }

    private static void show(Context c, JSONObject o) throws JSONException {
        String goal = o.getString("k"), level = o.getString("level"), text = o.getString("text");
        Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK).putExtra(GOAL, goal);
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) {
            manager(c).createNotificationChannel(new NotificationChannel(CHANNEL, c.getString(R.string.warnings), NotificationManager.IMPORTANCE_HIGH));
            b = new Notification.Builder(c, CHANNEL);
        } else {
            b = old(c);
        }
        b.setSmallIcon(R.drawable.warn).setContentTitle(o.getString("title")).setContentText(text)
                .setStyle(new Notification.BigTextStyle().bigText(text))
                .setProgress(100, o.getInt("pc"), false)
                .setColor("over".equals(level) ? 0xFFD93A3A : "near".equals(level) ? 0xFFB7791F : 0xFF14693F)
                .setVisibility(Notification.VISIBILITY_PRIVATE).setAutoCancel(true)
                .setContentIntent(PendingIntent.getActivity(c, goal.hashCode(), open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        manager(c).notify(goal, ID, b.build());
    }

    @SuppressWarnings("deprecation")
    private static Notification.Builder old(Context c) {
        return new Notification.Builder(c).setPriority(Notification.PRIORITY_HIGH).setDefaults(Notification.DEFAULT_ALL);
    }

    /** Called from warn.js, on a background thread. It can read the ledger but not change it. */
    private static final class Bridge {
        private final Context c;
        private final WebView w;

        Bridge(Context c, WebView w) {
            this.c = c;
            this.w = w;
        }

        @JavascriptInterface
        public String load() {
            return Store.load(c);
        }

        @JavascriptInterface
        public String readNotes() {
            return AlertListener.waiting(c);
        }

        @JavascriptInterface
        public String readSms(String after) {
            return Store.sms(c, after);
        }

        @JavascriptInterface
        public String warned() {
            return prefs(c).getString("said", "{}");
        }

        @JavascriptInterface
        public void tell(String show, String said) {
            MAIN.post(() -> {
                if (page != w) return;
                close(w);
                if (AlertListener.onNew != null) return; // opened meanwhile
                prefs(c).edit().putString("said", said).apply();
                try {
                    JSONArray all = new JSONArray(show);
                    for (int i = 0; i < all.length(); i++) show(c, all.getJSONObject(i));
                } catch (JSONException | RuntimeException e) { /* it is still counted when Hisaab opens */ }
            });
        }
    }
}
