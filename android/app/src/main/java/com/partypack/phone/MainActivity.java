package com.partypack.phone;

import android.os.Bundle;
import android.util.Log;
import android.view.WindowManager;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.Plugin;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerLocalPlugins();
        super.onCreate(savedInstanceState);
        // Games wait on the TV between turns; don't let the phone sleep (and drop off) meanwhile.
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    /**
     * Native plugins from machine-local add-ons (/local, not committed; see app/build.gradle):
     * a class com.partypack.phone.LocalPlugins there lists them in a static PLUGINS array.
     * Without one, there are none.
     */
    @SuppressWarnings("unchecked")
    private void registerLocalPlugins() {
        try {
            Class<?> list = Class.forName("com.partypack.phone.LocalPlugins");
            for (Class<?> plugin : (Class<?>[]) list.getField("PLUGINS").get(null)) {
                registerPlugin((Class<? extends Plugin>) plugin);
            }
        } catch (ClassNotFoundException e) {
            // No add-ons with native code in this build.
        } catch (Exception e) {
            Log.w("PartyPack", "Couldn't register the local add-ons' plugins", e);
        }
    }
}
