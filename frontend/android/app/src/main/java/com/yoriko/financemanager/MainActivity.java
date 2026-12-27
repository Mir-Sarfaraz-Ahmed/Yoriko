package com.yoriko.financemanager;

import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.Window;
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
    private boolean currentIsDark = true;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        applyEdgeToEdgeStatusBar();

        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().addJavascriptInterface(new SystemUIBridge(), "YorikoSystemUI");
        }

        // Read exact status bar height without adding native padding to the root view
        ViewCompat.setOnApplyWindowInsetsListener(getWindow().getDecorView(), (v, insets) -> {
            pushStatusBarHeightToWeb(insets);
            return ViewCompat.onApplyWindowInsets(v, insets);
        });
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

    private void applyEdgeToEdgeStatusBar() {
        Window window = getWindow();
        WindowCompat.setDecorFitsSystemWindows(window, false);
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

        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(window, window.getDecorView());
        if (controller != null) {
            controller.show(WindowInsetsCompat.Type.statusBars());
            controller.setAppearanceLightStatusBars(!currentIsDark);
            controller.setAppearanceLightNavigationBars(!currentIsDark);
        }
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
            runOnUiThread(() -> applyEdgeToEdgeStatusBar());
        }

        @JavascriptInterface
        public int getStatusBarHeightDp() {
            WindowInsetsCompat insets = ViewCompat.getRootWindowInsets(getWindow().getDecorView());
            return getStatusBarDp(insets);
        }
    }
}
