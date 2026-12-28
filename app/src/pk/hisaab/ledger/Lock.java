package pk.hisaab.ledger;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.SystemClock;
import android.util.Base64;

import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;

import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;

/**
 * The PIN. It is kept apart from the ledger, so a backup file never holds it, and only as a slow one-way hash.
 * While locked, the ledger is neither handed to the screens nor overwritten.
 */
final class Lock {
    static final long AWAY = 60000;
    private static final int FREE_TRIES = 5, ROUNDS = 30000;
    private static boolean open;      // for as long as this process lives, or until Hisaab has been away for a minute
    private static long leftAt;

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("lock", Context.MODE_PRIVATE);
    }

    static boolean on(Context c) {
        return !prefs(c).getString("hash", "").isEmpty();
    }

    static synchronized boolean locked(Context c) {
        return on(c) && !open;
    }

    static synchronized void unlock(Context c) {
        open = true;
        prefs(c).edit().remove("tries").remove("until").apply();
    }

    static synchronized void left() {
        leftAt = SystemClock.elapsedRealtime();
    }

    /** Returns true when Hisaab has just become locked. */
    static synchronized boolean back(Context c) {
        boolean late = leftAt > 0 && SystemClock.elapsedRealtime() - leftAt > AWAY;
        leftAt = 0;
        if (!late || !open) return false;
        open = false;
        return on(c);
    }

    static synchronized void set(Context c, String pin) {
        if (locked(c) || pin == null || !pin.matches("[0-9]{4}")) return;
        byte[] salt = new byte[16];
        new SecureRandom().nextBytes(salt);
        String s = Base64.encodeToString(salt, Base64.NO_WRAP), h = Base64.encodeToString(hash(pin, salt), Base64.NO_WRAP);
        prefs(c).edit().putString("salt", s).putString("hash", h).remove("tries").remove("until").commit();
        open = true;
    }

    static synchronized void clear(Context c) {
        if (locked(c)) return;
        prefs(c).edit().clear().commit();
    }

    /** 0 when right, -1 when wrong, otherwise the seconds to wait before the next try. */
    static synchronized int attempt(Context c, String pin) {
        SharedPreferences p = prefs(c);
        long now = System.currentTimeMillis(), until = p.getLong("until", 0);
        // A wait never lasts longer than it was set for, even if the phone's clock is changed.
        if (until > now && until - now <= 3600000) return (int) ((until - now + 999) / 1000);
        byte[] want = Base64.decode(p.getString("hash", ""), Base64.NO_WRAP), salt = Base64.decode(p.getString("salt", ""), Base64.NO_WRAP);
        if (want.length > 0 && MessageDigest.isEqual(want, hash(String.valueOf(pin), salt))) {
            unlock(c);
            return 0;
        }
        int tries = p.getInt("tries", 0) + 1;
        int wait = wait(tries);
        p.edit().putInt("tries", tries).putLong("until", wait > 0 ? now + wait * 1000L : 0).commit();
        return wait > 0 ? wait : -1;
    }

    /** Seconds to wait after this many wrong tries: 30 after five, then doubling up to an hour. */
    static int wait(int tries) {
        return tries < FREE_TRIES ? 0 : (int) Math.min(3600, 30L << Math.min(10, tries - FREE_TRIES));
    }

    static byte[] hash(String pin, byte[] salt) {
        try {
            return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA1").generateSecret(new PBEKeySpec(pin.toCharArray(), salt, ROUNDS, 256)).getEncoded();
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e); // every Android phone has this
        }
    }

    static boolean finger(Context c) {
        return prefs(c).getBoolean("finger", false);
    }

    static void setFinger(Context c, boolean yes) {
        if (!locked(c)) prefs(c).edit().putBoolean("finger", yes).apply();
    }
}
