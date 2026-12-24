package io.github.muhammad1502.decant;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ContentValues;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.HapticFeedbackConstants;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewTreeObserver;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.JavascriptInterface;
import android.webkit.MimeTypeMap;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;
import java.io.OutputStream;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/** Shows the bundled website, and does the three things a web view can't: pick files, save files, and go back. */
public class MainActivity extends Activity {
    /** Reserved by Android for bundled pages, so it never reaches a real server. */
    private static final String HOST = "appassets.androidplatform.net";
    private static final Map<String, String> TYPES = Map.of(
            "html", "text/html", "js", "text/javascript", "mjs", "text/javascript", "css", "text/css", "wasm", "application/wasm",
            "svg", "image/svg+xml", "png", "image/png", "woff2", "font/woff2", "ttf", "font/ttf", "webmanifest", "application/manifest+json");

    private FrameLayout root;
    private WebView web;
    private ValueCallback<Uri[]> picking;
    private int top, bottom;
    private boolean ready;
    /** Files shared in from another app, served to the page at /shared/<index>. */
    private final List<Uri> shared = new ArrayList<>();

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        root = new FrameLayout(this);
        root.setBackgroundColor(getColor(R.color.page));
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            var edge = insets.getSystemWindowInsets();
            // The page draws behind the bars, so a sheet dims the whole screen. Only the keyboard and side cutouts push it in.
            boolean typing = edge.bottom > insets.getStableInsetBottom();
            v.setPadding(edge.left, 0, edge.right, typing ? edge.bottom : 0);
            top = edge.top;
            bottom = typing ? 0 : edge.bottom;
            fit();
            return insets.consumeSystemWindowInsets();
        });
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        getWindow().setStatusBarColor(Color.TRANSPARENT);
        getWindow().setNavigationBarColor(Color.TRANSPARENT);
        setContentView(root);
        // The icon stays until the page can be shown, so there is no empty screen in between.
        long started = SystemClock.uptimeMillis();
        root.getViewTreeObserver().addOnPreDrawListener(new ViewTreeObserver.OnPreDrawListener() {
            @Override public boolean onPreDraw() {
                if (!ready && SystemClock.uptimeMillis() - started < 4000) { root.postInvalidateDelayed(50); return false; }
                root.getViewTreeObserver().removeOnPreDrawListener(this);
                return true;
            }
        });
        takeShared(getIntent());
        open();
        // The document converter uses a WebAssembly feature that arrived in version 137.
        var engine = WebView.getCurrentWebViewPackage();
        if (engine != null && engine.versionName.matches("\\d{1,4}\\..*") && Integer.parseInt(engine.versionName.split("\\.")[0]) < 137)
            Toast.makeText(this, "Documents won’t convert until you update Android System WebView in the Play Store.", Toast.LENGTH_LONG).show();
    }

    /** Tells the page how tall the phone's bars are, in the page's own units. */
    private void fit() {
        float unit = getResources().getDisplayMetrics().density;
        if (web != null) web.evaluateJavascript("document.documentElement.style.setProperty('--top', '" + top / unit + "px');"
                + "document.documentElement.style.setProperty('--bottom', '" + bottom / unit + "px')", null);
    }

    private void open() {
        web = new WebView(this);
        web.setBackgroundColor(Color.TRANSPARENT);
        // Android would tint the whole page after a key press.
        web.setDefaultFocusHighlightEnabled(false);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.addJavascriptInterface(new Bridge(), "DecantAndroid");
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new Picker());
        root.addView(web);
        web.loadUrl("https://" + HOST + "/index.html");
    }

    private class Pages extends WebViewClient {
        @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (!HOST.equals(url.getHost())) return null;
            if (url.getPath().startsWith("/shared/")) return sharedFile(url.getLastPathSegment());
            String path = url.getPath().equals("/") ? "index.html" : url.getPath().substring(1);
            String type = TYPES.getOrDefault(path.substring(path.lastIndexOf('.') + 1), "application/octet-stream");
            try {
                return new WebResourceResponse(type, type.startsWith("text/") ? "utf-8" : null, 200, "OK",
                        Map.of("Cross-Origin-Opener-Policy", "same-origin", "Cross-Origin-Embedder-Policy", "require-corp"),
                        getAssets().open(path));
            } catch (IOException e) {
                return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", Map.of(), null);
            }
        }

        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            if (HOST.equals(request.getUrl().getHost())) return false;
            try { startActivity(new Intent(Intent.ACTION_VIEW, request.getUrl())); } catch (ActivityNotFoundException ignored) { }
            return true;
        }

        @Override public void onPageFinished(WebView view, String url) {
            fit();
            ready = true;
            // The page has its own dark mode switch, so the system bars follow the page, not the phone.
            view.evaluateJavascript("(() => { const m = document.querySelector('meta[name=theme-color]'), tell = () => DecantAndroid.bars(m.content);"
                    + " tell(); new MutationObserver(tell).observe(m, { attributes: true }) })()", null);
        }

        /** A file too big for the phone's memory ends the page, not the app. */
        @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            root.removeView(view);
            view.destroy();
            Toast.makeText(MainActivity.this, "That needed more memory than this phone has. Decant restarted.", Toast.LENGTH_LONG).show();
            open();
            return true;
        }
    }

    private class Picker extends WebChromeClient {
        @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> result, FileChooserParams params) {
            if (picking != null) picking.onReceiveValue(null);
            picking = result;
            Intent pick = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
                    .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
            try { startActivityForResult(pick, 1); } catch (ActivityNotFoundException e) { picking = null; return false; }
            return true;
        }
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (takeShared(intent) && web != null) web.evaluateJavascript("window.decantShared && window.decantShared()", null);
    }

    @SuppressWarnings("deprecation")
    private boolean takeShared(Intent intent) {
        if (intent == null) return false;
        List<Uri> uris = new ArrayList<>();
        if (Intent.ACTION_SEND.equals(intent.getAction())) {
            Uri one = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            if (one != null) uris.add(one);
        } else if (Intent.ACTION_SEND_MULTIPLE.equals(intent.getAction())) {
            ArrayList<Uri> many = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
            if (many != null) uris.addAll(many);
        }
        if (uris.isEmpty()) return false;
        synchronized (shared) { shared.clear(); shared.addAll(uris); }
        return true;
    }

    /** Streams a shared file to the page, so it never has to pass through a string. */
    private WebResourceResponse sharedFile(String index) {
        try {
            Uri file;
            synchronized (shared) { file = shared.get(Integer.parseInt(index)); }
            String type = getContentResolver().getType(file);
            InputStream in = getContentResolver().openInputStream(file);
            return new WebResourceResponse(type != null ? type : "application/octet-stream", null, 200, "OK",
                    Map.of("Cross-Origin-Resource-Policy", "same-origin"), in);
        } catch (Exception e) {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", Map.of(), null);
        }
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        if (picking == null) return;
        Uri[] files = null;
        if (result == RESULT_OK && data != null) {
            ClipData many = data.getClipData();
            if (many != null) {
                files = new Uri[many.getItemCount()];
                for (int i = 0; i < files.length; i++) files[i] = many.getItemAt(i).getUri();
            } else if (data.getData() != null) files = new Uri[] { data.getData() };
        }
        picking.onReceiveValue(files);
        picking = null;
    }

    /** Back closes an open sheet or menu, then the file list, which can be undone. After that it leaves the app running. */
    @Override public void onBackPressed() {
        web.evaluateJavascript("(() => { if (document.querySelector('dialog[open], .menu')) return 'close';"
                + " const back = document.querySelector('[data-back]'); if (back) back.click(); return back ? 'done' : 'leave' })()", did -> {
            if ("\"leave\"".equals(did)) moveTaskToBack(true);
            if (!"\"close\"".equals(did)) return;
            web.dispatchKeyEvent(new KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_ESCAPE));
            web.dispatchKeyEvent(new KeyEvent(KeyEvent.ACTION_UP, KeyEvent.KEYCODE_ESCAPE));
        });
    }

    /** Called from save() in src/ui/store.ts. A file arrives in pieces, so its size is not limited by memory. */
    private class Bridge {
        private final Map<String, OutputStream> files = new ConcurrentHashMap<>();

        /** Returns the new file's address, or an empty string when it can't be made. */
        @JavascriptInterface public String create(String name) {
            try {
                String type = MimeTypeMap.getSingleton().getMimeTypeFromExtension(name.substring(name.lastIndexOf('.') + 1).toLowerCase());
                ContentValues about = new ContentValues();
                about.put(MediaStore.Downloads.DISPLAY_NAME, name);
                about.put(MediaStore.Downloads.MIME_TYPE, type != null ? type : "application/octet-stream");
                about.put(MediaStore.Downloads.IS_PENDING, 1);
                Uri file = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, about);
                files.put(file.toString(), getContentResolver().openOutputStream(file));
                return file.toString();
            } catch (Exception e) { return ""; }
        }

        @JavascriptInterface public boolean write(String file, String base64) {
            try {
                files.get(file).write(Base64.decode(base64, Base64.DEFAULT));
                return true;
            } catch (Exception e) { return false; }
        }

        /** Shows the finished file in Downloads, or removes it if a piece was lost. */
        @JavascriptInterface public boolean finish(String file, boolean good) {
            OutputStream out = files.remove(file);
            if (out == null) return false;
            try { out.close(); } catch (IOException e) { good = false; }
            ContentValues done = new ContentValues();
            done.put(MediaStore.Downloads.IS_PENDING, 0);
            if (good) getContentResolver().update(Uri.parse(file), done, null, null);
            else getContentResolver().delete(Uri.parse(file), null, null);
            return good;
        }

        /** Opens a saved file in whichever app the person uses for it. */
        @JavascriptInterface public void open(String file) {
            Uri saved = Uri.parse(file);
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(saved, getContentResolver().getType(saved)).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
                } catch (ActivityNotFoundException e) {
                    Toast.makeText(MainActivity.this, "No app on this phone opens this kind of file.", Toast.LENGTH_LONG).show();
                }
            });
        }

        /** The files shared in, as [{ "name": …, "type": … }]. Each is fetched from /shared/<index>. */
        @JavascriptInterface public String shared() {
            StringBuilder out = new StringBuilder("[");
            synchronized (shared) {
                for (int i = 0; i < shared.size(); i++) {
                    Uri file = shared.get(i);
                    String name = "shared-" + (i + 1);
                    try (android.database.Cursor c = getContentResolver().query(file, new String[] { android.provider.OpenableColumns.DISPLAY_NAME }, null, null, null)) {
                        if (c != null && c.moveToFirst() && !c.isNull(0)) name = c.getString(0);
                    } catch (Exception ignored) { }
                    String type = getContentResolver().getType(file);
                    out.append(i > 0 ? "," : "").append("{\"name\":").append(org.json.JSONObject.quote(name))
                            .append(",\"type\":").append(org.json.JSONObject.quote(type != null ? type : "")).append('}');
                }
            }
            return out.append(']').toString();
        }

        /** Called once the page has read the shared files. */
        @JavascriptInterface public void clearShared() {
            synchronized (shared) { shared.clear(); }
        }

        @JavascriptInterface public void feel(String kind) {
            int sdk = Build.VERSION.SDK_INT;
            int touch = kind.equals("good") ? (sdk >= 30 ? HapticFeedbackConstants.CONFIRM : HapticFeedbackConstants.CONTEXT_CLICK)
                    : kind.equals("bad") ? (sdk >= 30 ? HapticFeedbackConstants.REJECT : HapticFeedbackConstants.LONG_PRESS)
                    : sdk >= 34 ? HapticFeedbackConstants.SEGMENT_TICK : HapticFeedbackConstants.CLOCK_TICK;
            runOnUiThread(() -> web.performHapticFeedback(touch));
        }

        @JavascriptInterface public void bars(String color) {
            runOnUiThread(() -> {
                int page = Color.parseColor(color);
                root.setBackgroundColor(page);
                int dark = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                if (Build.VERSION.SDK_INT >= 30) getWindow().getInsetsController().setSystemBarsAppearance(Color.luminance(page) > 0.5 ? dark : 0, dark);
            });
        }
    }
}
