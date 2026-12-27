package com.yoriko.financemanager;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import androidx.core.content.FileProvider;

import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

public class YorikoUpdaterBridge {
    private static final int CONNECT_TIMEOUT_MS = 12_000;
    private static final int READ_TIMEOUT_MS = 30_000;
    private static final int MAX_REDIRECTS = 6;

    private final Activity activity;
    private final WebView webView;
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean cancelRequested = new AtomicBoolean(false);

    public YorikoUpdaterBridge(Activity activity, WebView webView) {
        this.activity = activity;
        this.webView = webView;
    }

    @JavascriptInterface
    public void fetchManifest(final String manifestUrl, final String requestId) {
        executor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                conn = openFollowingRedirects(manifestUrl);
                int code = conn.getResponseCode();
                if (code < 200 || code >= 300) {
                    emitManifestResult(requestId, null, "HTTP " + code);
                    return;
                }
                StringBuilder sb = new StringBuilder();
                try (BufferedReader reader = new BufferedReader(
                        new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = reader.readLine()) != null) {
                        sb.append(line);
                    }
                }
                emitManifestResult(requestId, sb.toString(), null);
            } catch (Exception e) {
                emitManifestResult(requestId, null, e.getMessage() != null ? e.getMessage() : "Network error");
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }

    @JavascriptInterface
    public void downloadApk(final String apkUrl, final int buildNumber) {
        cancelRequested.set(false);
        executor.execute(() -> {
            HttpURLConnection conn = null;
            File updatesDir = new File(activity.getCacheDir(), "updates");
            if (!updatesDir.exists() && !updatesDir.mkdirs()) {
                emitError("Unable to create update cache directory");
                return;
            }

            // Clean older APK files in cache/updates
            File[] existing = updatesDir.listFiles();
            if (existing != null) {
                for (File f : existing) {
                    //noinspection ResultOfMethodCallIgnored
                    f.delete();
                }
            }

            File tempFile = new File(updatesDir, "yoriko-b" + buildNumber + ".apk.part");
            File finalFile = new File(updatesDir, "yoriko-b" + buildNumber + ".apk");

            try {
                conn = openFollowingRedirects(apkUrl);
                int code = conn.getResponseCode();
                if (code < 200 || code >= 300) {
                    emitError("Download failed (HTTP " + code + ")");
                    return;
                }

                long totalBytes = conn.getContentLengthLong();
                long downloaded = 0L;
                long lastEmitMs = 0L;
                boolean cancelled = false;

                try (InputStream in = new BufferedInputStream(conn.getInputStream());
                     FileOutputStream out = new FileOutputStream(tempFile)) {

                    byte[] buffer = new byte[16 * 1024];
                    int read;
                    while ((read = in.read(buffer)) != -1) {
                        if (cancelRequested.get()) {
                            cancelled = true;
                            break;
                        }
                        out.write(buffer, 0, read);
                        downloaded += read;

                        long now = System.currentTimeMillis();
                        if (now - lastEmitMs >= 100 || (totalBytes > 0 && downloaded >= totalBytes)) {
                            lastEmitMs = now;
                            int percent = totalBytes > 0
                                    ? (int) Math.min(100, (downloaded * 100L) / totalBytes)
                                    : -1;
                            JSONObject detail = new JSONObject();
                            detail.put("downloaded", downloaded);
                            detail.put("total", totalBytes);
                            detail.put("percent", percent);
                            emitEvent("yoriko:update-progress", detail.toString());
                        }
                    }
                    if (!cancelled) {
                        out.flush();
                    }
                }

                if (cancelled) {
                    //noinspection ResultOfMethodCallIgnored
                    tempFile.delete();
                    emitEvent("yoriko:update-cancelled", "{}");
                    return;
                }

                if (!tempFile.renameTo(finalFile)) {
                    emitError("Failed to finalize downloaded APK");
                    return;
                }

                JSONObject done = new JSONObject();
                done.put("build", buildNumber);
                done.put("size", finalFile.length());
                emitEvent("yoriko:update-downloaded", done.toString());
            } catch (Exception e) {
                //noinspection ResultOfMethodCallIgnored
                tempFile.delete();
                if (!cancelRequested.get()) {
                    emitError(e.getMessage() != null ? e.getMessage() : "Download failed");
                }
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }

    @JavascriptInterface
    public void cancelDownload() {
        cancelRequested.set(true);
    }

    @JavascriptInterface
    public boolean isApkReady(int buildNumber) {
        File apkFile = new File(new File(activity.getCacheDir(), "updates"), "yoriko-b" + buildNumber + ".apk");
        return apkFile.exists() && apkFile.length() > 0;
    }

    @JavascriptInterface
    public boolean canInstallPackages() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return true;
        }
        return activity.getPackageManager().canRequestPackageInstalls();
    }

    @JavascriptInterface
    public void openInstallPermissionSettings() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            activity.runOnUiThread(() -> {
                Intent intent = new Intent(
                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + activity.getPackageName())
                );
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                activity.startActivity(intent);
            });
        }
    }

    @JavascriptInterface
    public boolean installDownloadedApk(int buildNumber) {
        File apkFile = new File(new File(activity.getCacheDir(), "updates"), "yoriko-b" + buildNumber + ".apk");
        if (!apkFile.exists() || apkFile.length() == 0) {
            emitError("Update package not found. Please download again.");
            return false;
        }

        if (!canInstallPackages()) {
            openInstallPermissionSettings();
            return false;
        }

        activity.runOnUiThread(() -> {
            try {
                Uri apkUri = FileProvider.getUriForFile(
                        activity,
                        activity.getPackageName() + ".fileprovider",
                        apkFile
                );
                Intent intent = new Intent(Intent.ACTION_VIEW);
                intent.setDataAndType(apkUri, "application/vnd.android.package-archive");
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                activity.startActivity(intent);
            } catch (Exception e) {
                emitError(e.getMessage() != null ? e.getMessage() : "Unable to launch package installer");
            }
        });
        return true;
    }

    public void shutdown() {
        cancelRequested.set(true);
        executor.shutdownNow();
    }

    private HttpURLConnection openFollowingRedirects(String urlStr) throws Exception {
        String current = urlStr;
        for (int i = 0; i < MAX_REDIRECTS; i++) {
            URL url = new URL(current);
            if (!"https".equalsIgnoreCase(url.getProtocol())) {
                throw new IllegalStateException("Only HTTPS update URLs are allowed");
            }
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
            conn.setReadTimeout(READ_TIMEOUT_MS);
            conn.setRequestProperty("Cache-Control", "no-cache");
            conn.setRequestProperty("User-Agent", "Yoriko-Android-Updater");

            int status = conn.getResponseCode();
            if (status == HttpURLConnection.HTTP_MOVED_PERM
                    || status == HttpURLConnection.HTTP_MOVED_TEMP
                    || status == HttpURLConnection.HTTP_SEE_OTHER
                    || status == 307
                    || status == 308) {
                String location = conn.getHeaderField("Location");
                conn.disconnect();
                if (location == null || location.isEmpty()) {
                    throw new IllegalStateException("Redirect missing Location header");
                }
                current = new URL(url, location).toString();
                continue;
            }
            return conn;
        }
        throw new IllegalStateException("Too many redirects");
    }

    private void emitManifestResult(String requestId, String payloadJson, String error) {
        try {
            JSONObject wrapper = new JSONObject();
            wrapper.put("requestId", requestId);
            if (payloadJson != null) wrapper.put("payload", payloadJson);
            if (error != null) wrapper.put("error", error);
            final String js = "window.__yorikoManifestCallback && window.__yorikoManifestCallback("
                    + JSONObject.quote(wrapper.toString()) + ");";
            webView.post(() -> webView.evaluateJavascript(js, null));
        } catch (Exception ignored) {
        }
    }

    private void emitError(String message) {
        try {
            JSONObject detail = new JSONObject();
            detail.put("message", message);
            emitEvent("yoriko:update-error", detail.toString());
        } catch (Exception ignored) {
        }
    }

    private void emitEvent(String eventName, String detailJson) {
        final String js = "window.dispatchEvent(new CustomEvent("
                + JSONObject.quote(eventName)
                + ", { detail: " + detailJson + " }));";
        webView.post(() -> webView.evaluateJavascript(js, null));
    }
}
