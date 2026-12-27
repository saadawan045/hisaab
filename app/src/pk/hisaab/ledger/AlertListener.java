package pk.hisaab.ledger;

import android.app.Notification;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.provider.Settings;
import android.provider.Telephony;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.io.Writer;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Android shows this service every notification. It keeps only text that mentions rupees, never from chat,
 * mail or SMS apps, and leaves it in a private file until the ledger is next opened. engine.js decides the rest.
 */
public class AlertListener extends NotificationListenerService {
    private static final Pattern MONEY = Pattern.compile("(?i)(?<![a-z])(rs|pkr|rupees?)(?![a-z]).{0,4}[0-9\u06f0-\u06f9]|(\u20a8|\u0631\u0648\u067e).{0,8}[0-9\u06f0-\u06f9]"
            + "|[0-9\u06f0-\u06f9]\\s*((rs|pkr|rupees?)(?![a-z])|/-|\u0631\u0648\u067e)");
    private static final Set<String> NEVER = new HashSet<>(Arrays.asList(
            "com.whatsapp", "com.whatsapp.w4b", "com.facebook.orca", "com.facebook.katana", "com.facebook.lite", "com.facebook.mlite",
            "com.instagram.android", "org.telegram.messenger", "org.thoughtcrime.securesms", "com.snapchat.android", "com.zhiliaoapp.musically",
            "com.imo.android.imoim", "com.viber.voip", "com.skype.raider", "com.twitter.android", "com.google.android.youtube",
            "com.google.android.gm", "com.microsoft.office.outlook", "com.yahoo.mobile.client.android.mail",
            "com.google.android.apps.messaging", "com.samsung.android.messaging", "com.android.mms", "com.android.messaging",
            "com.truecaller", "com.android.chrome", "android", "com.android.systemui"));
    private static final int MAX_WAITING = 3000, MAX_TEXT = 1000, REMEMBER = 300;
    private static final Object LOCK = new Object();
    private static final Pattern DIGIT = Pattern.compile("[0-9\u06f0-\u06f9]");
    private static final Pattern CODE = Pattern.compile("(?i)\\b(otp|code|pin|password|passcode)\\b");

    /** For the connection check screen. */
    static volatile boolean connected;
    static volatile long lastSeen;
    /** Set while the ledger is on screen, so a new payment appears at once. */
    static volatile Runnable onNew;

    /** Apps known to be banks: for these, alerts without the word "Rs" are kept as well. */
    static void setBanks(Context c, String apps) {
        c.getSharedPreferences("alerts", MODE_PRIVATE).edit().putString("banks", ' ' + apps + ' ').apply();
    }

    static boolean allowed(Context c) {
        String on = Settings.Secure.getString(c.getContentResolver(), "enabled_notification_listeners");
        if (on == null) return false;
        for (String s : on.split(":")) {
            ComponentName n = ComponentName.unflattenFromString(s);
            if (n != null && n.getPackageName().equals(c.getPackageName())) return true;
        }
        return false;
    }

    /** Some phones stop background services to save battery; this asks Android to start it again. */
    static void wake(Context c) {
        try {
            if (allowed(c)) requestRebind(new ComponentName(c, AlertListener.class));
        } catch (RuntimeException e) { /* already running */ }
    }

    @Override
    public void onListenerConnected() {
        connected = true;
        try {
            StatusBarNotification[] now = getActiveNotifications();
            if (now != null) for (StatusBarNotification n : now) onNotificationPosted(n);
        } catch (RuntimeException e) { /* nothing to catch up on */ }
    }

    @Override
    public void onListenerDisconnected() {
        connected = false;
        wake(this);
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null) return;
        lastSeen = System.currentTimeMillis();
        try {
            keep(sbn);
        } catch (RuntimeException | IOException | JSONException e) {
            // One odd notification must never stop the service.
        }
    }

    private void keep(StatusBarNotification sbn) throws IOException, JSONException {
        String app = sbn.getPackageName();
        Notification n = sbn.getNotification();
        if (n == null || n.extras == null || app.equals(getPackageName())) return;
        if ((n.flags & (Notification.FLAG_GROUP_SUMMARY | Notification.FLAG_ONGOING_EVENT)) != 0) return;
        if (app.equals(Telephony.Sms.getDefaultSmsPackage(this))) {
            // Nothing is kept from here: it only says that a bank SMS may have arrived in the inbox.
            if (MONEY.matcher(text(n.extras, Notification.EXTRA_TEXT)).find()) Warner.soon(this);
            return;
        }
        if (NEVER.contains(app)) return;

        Bundle x = n.extras;
        String title = text(x, Notification.EXTRA_TITLE), body = text(x, Notification.EXTRA_TEXT), big = text(x, Notification.EXTRA_BIG_TEXT);
        if (big.length() > body.length()) body = big;
        if (body.isEmpty() && n.tickerText != null) body = n.tickerText.toString().trim();
        String all = title.isEmpty() ? body : body.isEmpty() ? title : title + ". " + body;
        if (all.length() > MAX_TEXT) all = all.substring(0, MAX_TEXT);
        boolean bank = getSharedPreferences("alerts", MODE_PRIVATE).getString("banks", "").contains(' ' + app + ' ');
        if (!MONEY.matcher(all).find() && !(bank && DIGIT.matcher(all).find() && !CODE.matcher(all).find())) return;

        // Reconnecting shows us the same notifications again.
        String mark = Integer.toHexString((sbn.getKey() + '|' + sbn.getPostTime() + '|' + all).hashCode());
        String line = new JSONObject().put("s", name(app)).put("p", app).put("b", all).put("t", sbn.getPostTime()).toString();
        synchronized (LOCK) {
            SharedPreferences seen = getSharedPreferences("alerts", MODE_PRIVATE);
            String marks = seen.getString("seen", "");
            if ((' ' + marks + ' ').contains(' ' + mark + ' ')) return;
            List<String> lines = lines(this);
            if (lines.size() >= MAX_WAITING) return;
            try (Writer w = new OutputStreamWriter(new FileOutputStream(file(this), true), StandardCharsets.UTF_8)) {
                w.write(line + '\n');
            }
            String[] old = marks.split(" ");
            StringBuilder next = new StringBuilder(mark);
            for (int i = 0; i < old.length && i < REMEMBER; i++) if (!old[i].isEmpty()) next.append(' ').append(old[i]);
            seen.edit().putString("seen", next.toString()).apply();
        }
        Runnable tell = onNew;
        if (tell != null) tell.run();
        else Warner.soon(this);
    }

    private static String text(Bundle x, String key) {
        CharSequence c = x.getCharSequence(key);
        return c == null ? "" : c.toString().trim();
    }

    private String name(String app) {
        try {
            PackageManager pm = getPackageManager();
            ApplicationInfo info = pm.getApplicationInfo(app, 0);
            return pm.getApplicationLabel(info).toString();
        } catch (PackageManager.NameNotFoundException e) {
            return app;
        }
    }

    private static File file(Context c) {
        return new File(c.getFilesDir(), "alerts.txt");
    }

    private static List<String> lines(Context c) throws IOException {
        List<String> all = new ArrayList<>();
        if (!file(c).exists()) return all;
        try (BufferedReader r = new BufferedReader(new InputStreamReader(new FileInputStream(file(c)), StandardCharsets.UTF_8))) {
            for (String s; (s = r.readLine()) != null; ) all.add(s);
        }
        return all;
    }

    /** Waiting alerts as {n: lines read, list: [...]}. They stay until forget(n), called once the ledger is saved. */
    static String waiting(Context c) {
        synchronized (LOCK) {
            try {
                JSONArray list = new JSONArray();
                List<String> all = lines(c);
                for (String s : all) {
                    try {
                        list.put(new JSONObject(s));
                    } catch (JSONException e) { /* a half-written line */ }
                }
                return new JSONObject().put("n", all.size()).put("list", list).toString();
            } catch (IOException | JSONException e) {
                return "{\"n\":0,\"list\":[]}";
            }
        }
    }

    static void forget(Context c, int n) {
        synchronized (LOCK) {
            try {
                List<String> all = lines(c);
                if (n >= all.size()) {
                    file(c).delete();
                    return;
                }
                try (Writer w = new OutputStreamWriter(new FileOutputStream(file(c)), StandardCharsets.UTF_8)) {
                    for (String s : all.subList(Math.max(0, n), all.size())) w.write(s + '\n');
                }
            } catch (IOException e) { /* read again next time; the ledger skips ones it already has */ }
        }
    }
}
