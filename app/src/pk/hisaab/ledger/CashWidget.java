package pk.hisaab.ledger;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;

/** Two buttons on the home screen that open Hisaab ready to write down cash. No amounts are shown, because anyone can see a home screen. */
public class CashWidget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.cash);
        v.setOnClickPendingIntent(R.id.out, open(c, "out", 11));
        v.setOnClickPendingIntent(R.id.in, open(c, "in", 12));
        for (int id : ids) m.updateAppWidget(id, v);
    }

    private static PendingIntent open(Context c, String what, int code) {
        Intent i = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK).putExtra(MainActivity.START, what);
        return PendingIntent.getActivity(c, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
