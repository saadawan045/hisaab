package pk.hisaab.ledger;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Bills, committees, zakat and backups. dues.js works out every reminder for the next two months each time the ledger is
 * saved; this class only keeps that list, wakes up for the next one and shows it.
 */
public class Reminder extends BroadcastReceiver {
    private static final String CHANNEL = "dues", NEXT = "pk.hisaab.ledger.NEXT";
    private static final int ID = 2;
    private static final long LATE = 3 * 86400000L; // the phone was off: still worth showing for three days

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("dues", Context.MODE_PRIVATE);
    }

    static synchronized void set(Context c, String list) {
        if (list.equals(prefs(c).getString("list", "[]"))) return;
        prefs(c).edit().putString("list", list).commit();
        schedule(c);
    }

    static boolean allowed(Context c) {
        NotificationManager m = manager(c);
        if (!m.areNotificationsEnabled()) return false;
        if (Build.VERSION.SDK_INT < 26) return true;
        NotificationChannel ch = m.getNotificationChannel(CHANNEL);
        return ch == null || ch.getImportance() != NotificationManager.IMPORTANCE_NONE;
    }

    private static NotificationManager manager(Context c) {
        return (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
    }

    /** Runs when a reminder is due, and after the phone restarts or Hisaab is updated, when Android has forgotten the alarm. */
    @Override
    public void onReceive(Context c, Intent intent) {
        show(c);
        schedule(c);
    }

    private static synchronized void show(Context c) {
        long now = System.currentTimeMillis();
        JSONArray later = new JSONArray();
        try {
            JSONArray all = new JSONArray(prefs(c).getString("list", "[]"));
            boolean may = allowed(c);
            for (int i = 0; i < all.length(); i++) {
                JSONObject o = all.getJSONObject(i);
                long t = o.getLong("t");
                if (t > now) later.put(o);
                else if (may && t > now - LATE) notify(c, o);
            }
        } catch (JSONException | RuntimeException e) { /* written again when Hisaab is next opened */ }
        prefs(c).edit().putString("list", later.toString()).commit();
    }

    private static void notify(Context c, JSONObject o) throws JSONException {
        String key = o.getString("k"), text = o.getString("text");
        Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK).putExtra(MainActivity.START, "due");
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) {
            manager(c).createNotificationChannel(new NotificationChannel(CHANNEL, c.getString(R.string.reminders), NotificationManager.IMPORTANCE_DEFAULT));
            b = new Notification.Builder(c, CHANNEL);
        } else {
            b = old(c);
        }
        b.setSmallIcon(R.drawable.warn).setContentTitle(o.getString("title")).setContentText(text).setStyle(new Notification.BigTextStyle().bigText(text))
                .setColor(0xFF14693F).setVisibility(Notification.VISIBILITY_PRIVATE).setAutoCancel(true)
                .setContentIntent(PendingIntent.getActivity(c, ID, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        manager(c).notify(key, ID, b.build());
    }

    @SuppressWarnings("deprecation")
    private static Notification.Builder old(Context c) {
        return new Notification.Builder(c).setDefaults(Notification.DEFAULT_ALL);
    }

    private static void schedule(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        PendingIntent me = PendingIntent.getBroadcast(c, 0, new Intent(c, Reminder.class).setAction(NEXT), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        long next = Long.MAX_VALUE;
        try {
            JSONArray all = new JSONArray(prefs(c).getString("list", "[]"));
            for (int i = 0; i < all.length(); i++) next = Math.min(next, all.getJSONObject(i).getLong("t"));
        } catch (JSONException e) { /* nothing to wake up for */ }
        am.cancel(me);
        // Android may move this by some minutes to save battery, which is fine for a bill.
        if (next != Long.MAX_VALUE) am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, me);
    }
}
