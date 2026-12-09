package com.bloxer.app;

import android.graphics.Color;
import android.os.Bundle;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final int APP_BACKGROUND = Color.rgb(6, 7, 11);

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(GameOrientationPlugin.class);
        super.onCreate(savedInstanceState);

        // Keep system chrome dark so no white status/navigation bar flashes on
        // devices that use a light system theme.
        getWindow().setStatusBarColor(APP_BACKGROUND);
        getWindow().setNavigationBarColor(APP_BACKGROUND);
        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        controller.setAppearanceLightStatusBars(false);
        controller.setAppearanceLightNavigationBars(false);

        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().setBackgroundColor(APP_BACKGROUND);
        }
    }
}
