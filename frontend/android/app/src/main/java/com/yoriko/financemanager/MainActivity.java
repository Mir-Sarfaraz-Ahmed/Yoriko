package com.yoriko.financemanager;

import android.content.SharedPreferences;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final String PREFS_NAME = "yoriko_system_ui";
    private static final String KEY_IS_DARK = "is_dark";
    private boolean currentIsDark = true;
    private YorikoUpdaterBridge updaterBridge;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        currentIsDark = prefs.getBoolean(KEY_IS_DARK, true);

        applyEdgeToEdgeStatusBar();
        getWindow().getDecorView().post(this::applyEdgeToEdgeStatusBar);

        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().addJavascriptInterface(new SystemUIBridge(), "YorikoSystemUI");
            updaterBridge = new YorikoUpdaterBridge(this, getBridge().getWebView());
            getBridge().getWebView().addJavascriptInterface(updaterBridge, "YorikoUpdater");
        }

        ViewCompat.setOnApplyWindowInsetsListener(getWindow().getDecorView(), (v, insets) -> {
            pushStatusBarHeightToWeb(insets);
            return ViewCompat.onApplyWindowInsets(v, insets);
        });
    }

    @Override
    public void onResume() {
        super.onResume();
        applyEdgeToEdgeStatusBar();
        getWindow().getDecorView().post(this::applyEdgeToEdgeStatusBar);
    }

    @Override
    public void onDestroy() {
        if (updaterBridge != null) {
            updaterBridge.shutdown();
        }
        super.onDestroy();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            applyEdgeToEdgeStatusBar();
            WindowInsetsCompat insets = ViewCompat.getRootWindowInsets(getWindow().getDecorView());
            if (insets != null) {
                pushStatusBarHeightToWeb(insets);
            }
        }
    }

    @SuppressWarnings("deprecation")
    private void applyEdgeToEdgeStatusBar() {
        Window window = getWindow();
        View decorView = window.getDecorView();

        WindowCompat.setDecorFitsSystemWindows(window, false);
        window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
        window.clearFlags(WindowManager.LayoutParams.FLAG_TRANSLUCENT_STATUS);
        window.clearFlags(WindowManager.LayoutParams.FLAG_TRANSLUCENT_NAVIGATION);
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.setStatusBarContrastEnforced(false);
            window.setNavigationBarContrastEnforced(false);
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = window.getAttributes();
            lp.layoutInDisplayCutoutMode =
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                    ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
                    : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            window.setAttributes(lp);
        }

        boolean useDarkIcons = !currentIsDark; // Light mode -> dark icons; Dark mode -> bright white icons

        WindowInsetsControllerCompat compatController =
            WindowCompat.getInsetsController(window, decorView);
        if (compatController != null) {
            compatController.show(WindowInsetsCompat.Type.statusBars());
            compatController.setAppearanceLightStatusBars(useDarkIcons);
            compatController.setAppearanceLightNavigationBars(useDarkIcons);
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            WindowInsetsController nativeController = window.getInsetsController();
            if (nativeController != null) {
                int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                    | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                nativeController.setSystemBarsAppearance(useDarkIcons ? mask : 0, mask);
            }
        }

        // Also clear/set legacy flags so OEM skins (e.g. One UI) never leave dark icons stuck
        int flags = decorView.getSystemUiVisibility();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            if (useDarkIcons) flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            else flags &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            if (useDarkIcons) flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            else flags &= ~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        }
        decorView.setSystemUiVisibility(flags);
    }

    private int getStatusBarDp(WindowInsetsCompat insets) {
        if (insets == null) return 0;
        Insets status = insets.getInsets(WindowInsetsCompat.Type.statusBars());
        float density = getResources().getDisplayMetrics().density;
        return density > 0 ? Math.round(status.top / density) : 0;
    }

    private void pushStatusBarHeightToWeb(WindowInsetsCompat insets) {
        int topDp = getStatusBarDp(insets);
        if (topDp <= 0 || getBridge() == null || getBridge().getWebView() == null) return;
        WebView webView = getBridge().getWebView();
        webView.post(() ->
            webView.evaluateJavascript(
                "document.documentElement.style.setProperty('--native-top-inset','" + topDp + "px');",
                null
            )
        );
    }

    private class SystemUIBridge {
        @JavascriptInterface
        public void setDarkMode(boolean isDark) {
            currentIsDark = isDark;
            getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                .edit()
                .putBoolean(KEY_IS_DARK, isDark)
                .apply();
            runOnUiThread(() -> {
                applyEdgeToEdgeStatusBar();
                getWindow().getDecorView().post(MainActivity.this::applyEdgeToEdgeStatusBar);
            });
        }

        @JavascriptInterface
        public int getStatusBarHeightDp() {
            WindowInsetsCompat insets = ViewCompat.getRootWindowInsets(getWindow().getDecorView());
            return getStatusBarDp(insets);
        }
    }
}
