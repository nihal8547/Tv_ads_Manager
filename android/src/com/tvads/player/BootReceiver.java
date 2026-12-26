package com.tvads.player;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Opens the ads when the TV or TV box starts. */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        try {
            context.startActivity(new Intent(context, PlayerActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (RuntimeException e) {
            // This TV does not let apps open by themselves: it has to be opened by hand.
        }
    }
}
