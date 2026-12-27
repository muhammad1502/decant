package io.github.muhammad1502.decant;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ContentValues;
import android.content.Intent;
import android.content.res.Configuration;
import android.database.Cursor;
import android.graphics.Color;
import android.graphics.Outline;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.view.HapticFeedbackConstants;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewOutlineProvider;
import android.view.ViewTreeObserver;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.view.animation.PathInterpolator;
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
import android.window.BackEvent;
import android.window.OnBackAnimationCallback;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/** Shows the bundled page, and does what a web view can't: pick, save, share and receive files, and follow the Back gesture. */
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
    private int page;
    /** What Back closes: a "sheet", a "screen", or nothing, and then Android takes over. */
    private String back = "";
    /** Registered only while there is something to close, so that Android can show the home screen behind the app. */
    private Object callback;
    /** Everything other apps sent since the start. The page reads each one at /received/ and its place in this list. */
    private final List<Object> received = new ArrayList<>();
    private int handedOver;
    private String wanted = "";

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
        page = getColor(R.color.page);
        SharedFiles.clear(this);
        if (state == null) take(getIntent());
        // The icon stays until the page can be shown, so there is no empty screen in between.
        long started = SystemClock.uptimeMillis();
        root.getViewTreeObserver().addOnPreDrawListener(new ViewTreeObserver.OnPreDrawListener() {
            @Override public boolean onPreDraw() {
                if (!ready && SystemClock.uptimeMillis() - started < 4000) { root.postInvalidateDelayed(50); return false; }
                root.getViewTreeObserver().removeOnPreDrawListener(this);
                return true;
            }
        });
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
        ready = false;
        back = "";
        listen(false);
        web.setBackgroundColor(Color.TRANSPARENT);
        // Android would tint the whole page after a key press.
        web.setDefaultFocusHighlightEnabled(false);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        // Only a picture zooms, and the page does that itself.
        web.getSettings().setSupportZoom(false);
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
            String path = url.getPath().equals("/") ? "index.html" : url.getPath().substring(1);
            if (path.startsWith("received/")) return received(path.substring(9));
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

    /** A file from another app, read straight from there, so a long video never has to fit in memory here. */
    private WebResourceResponse received(String place) {
        try {
            Object it;
            synchronized (received) { it = received.get(Integer.parseInt(place)); }
            InputStream in = it instanceof Uri file ? getContentResolver().openInputStream(file) : new ByteArrayInputStream(((String) it).getBytes(StandardCharsets.UTF_8));
            if (in != null) return new WebResourceResponse("application/octet-stream", null, 200, "OK", Map.of("Cross-Origin-Resource-Policy", "same-origin"), in);
        } catch (Exception ignored) { /* The other app is gone, or took the file back. */ }
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", Map.of(), null);
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        take(intent);
    }

    /** From the Share menu of another app, or a shortcut on the app's icon. */
    @SuppressWarnings("deprecation")
    private void take(Intent intent) {
        // Opened again from the list of recent apps, an old intent comes back.
        if (intent == null || (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        String action = String.valueOf(intent.getAction());
        if (action.startsWith("decant.")) {
            wanted = action.substring(7);
            // An extra files filter would hide files that other apps describe wrongly.
            try { startActivityForResult(choose(true), SHORTCUT); } catch (ActivityNotFoundException ignored) { }
            return;
        }
        List<Uri> files = new ArrayList<>();
        if (action.equals(Intent.ACTION_SEND) && intent.getParcelableExtra(Intent.EXTRA_STREAM) instanceof Uri one) files.add(one);
        if (action.equals(Intent.ACTION_SEND_MULTIPLE)) {
            List<Uri> many = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
            if (many != null) files.addAll(many);
        }
        CharSequence text = action.equals(Intent.ACTION_SEND) && files.isEmpty() ? intent.getCharSequenceExtra(Intent.EXTRA_TEXT) : null;
        wanted = intent.getComponent() != null && intent.getComponent().getClassName().endsWith(".Clean") ? "clean" : "";
        synchronized (received) {
            // Any app may send an intent. Only addresses that Android checks are read, never a path into this app's own folder.
            for (Uri file : files) if (file != null && "content".equals(file.getScheme())) received.add(file);
            if (text != null && text.length() > 0) received.add(text.toString());
        }
        tellPage();
    }

    private void tellPage() {
        if (ready) web.evaluateJavascript("window.decantReceive && decantReceive()", null);
    }

    private static final int PICK = 1, SHORTCUT = 2;
    private static Intent choose(boolean many) {
        return new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, many);
    }

    private class Picker extends WebChromeClient {
        @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> result, FileChooserParams params) {
            if (picking != null) picking.onReceiveValue(null);
            picking = result;
            try { startActivityForResult(choose(params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE), PICK); } catch (ActivityNotFoundException e) { picking = null; return false; }
            return true;
        }
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        Uri[] files = null;
        if (result == RESULT_OK && data != null) {
            ClipData many = data.getClipData();
            if (many != null) {
                files = new Uri[many.getItemCount()];
                for (int i = 0; i < files.length; i++) files[i] = many.getItemAt(i).getUri();
            } else if (data.getData() != null) files = new Uri[] { data.getData() };
        }
        if (request == SHORTCUT) {
            if (files == null) return;
            synchronized (received) { received.addAll(List.of(files)); }
            tellPage();
        } else if (picking != null) {
            picking.onReceiveValue(files);
            picking = null;
        }
    }

    /** The page is not started again when the phone turns dark, so it is told. */
    @Override public void onConfigurationChanged(Configuration now) {
        super.onConfigurationChanged(now);
        boolean dark = (now.uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        web.evaluateJavascript("window.decantNight && decantNight(" + dark + ")", null);
    }

    /** Android 13 and later. The gesture itself can be followed from Android 14. */
    private void listen(boolean on) {
        if (Build.VERSION.SDK_INT < 33 || on == (callback != null)) return;
        var system = getOnBackInvokedDispatcher();
        if (on) {
            OnBackInvokedCallback now = Build.VERSION.SDK_INT >= 34 ? new Gesture(this) : this::goBack;
            system.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, now);
            callback = now;
        } else {
            system.unregisterOnBackInvokedCallback((OnBackInvokedCallback) callback);
            callback = null;
        }
    }

    /** Apple's smooth spring, 0.4 seconds long and without a bounce, over the 0.6 seconds it takes to lie still. */
    private static float smooth(float part) {
        double t = 0.6 * part * 2 * Math.PI / 0.4;
        return part >= 1 ? 1 : (float) (1 - Math.exp(-t) * (1 + t));
    }

    /** The screen shrinks to nine tenths and leans away from the edge, by the numbers in Android's design guide. */
    @android.annotation.TargetApi(34)
    private static class Gesture implements OnBackAnimationCallback {
        private static final PathInterpolator SLOWING = new PathInterpolator(0.1f, 0.1f, 0f, 1f);
        private final MainActivity app;
        private String moving = "";
        Gesture(MainActivity app) { this.app = app; }

        @Override public void onBackStarted(BackEvent e) {
            moving = app.back;
            if (!moving.equals("screen")) return;
            app.web.animate().cancel();
            app.root.setBackgroundColor(mix(app.page));
            float corner = 28 * app.getResources().getDisplayMetrics().density;
            app.web.setOutlineProvider(new ViewOutlineProvider() {
                @Override public void getOutline(View v, Outline o) { o.setRoundRect(0, 0, v.getWidth(), v.getHeight(), corner); }
            });
            app.web.setClipToOutline(true);
        }

        @Override public void onBackProgressed(BackEvent e) {
            float way = SLOWING.getInterpolation(e.getProgress());
            if (moving.equals("sheet")) app.web.evaluateJavascript("decantBack.move(" + way + ")", null);
            if (!moving.equals("screen")) return;
            float gap = 8 * app.getResources().getDisplayMetrics().density;
            app.web.setScaleX(1 - 0.1f * way);
            app.web.setScaleY(1 - 0.1f * way);
            app.web.setTranslationX((app.web.getWidth() / 20f - gap) * way * (e.getSwipeEdge() == BackEvent.EDGE_RIGHT ? -1 : 1));
        }

        @Override public void onBackCancelled() {
            if (moving.equals("sheet")) app.web.evaluateJavascript("decantBack.cancel()", null);
            settle();
        }

        @Override public void onBackInvoked() {
            app.goBack();
            settle();
        }

        private void settle() {
            if (!moving.equals("screen")) return;
            moving = "";
            app.web.animate().scaleX(1).scaleY(1).translationX(0).setDuration(600).setInterpolator(MainActivity::smooth).withEndAction(() -> {
                app.web.setClipToOutline(false);
                app.root.setBackgroundColor(app.page);
            });
        }

        /** A little darker than the page, or lighter when it is dark, so its edge can be seen. */
        private static int mix(int page) {
            int to = Color.luminance(page) > 0.5 ? 0 : 255;
            return Color.rgb((Color.red(page) * 88 + to * 12) / 100, (Color.green(page) * 88 + to * 12) / 100, (Color.blue(page) * 88 + to * 12) / 100);
        }
    }

    /** Up to Android 12. Later versions use the callback above. */
    @Override public void onBackPressed() {
        if (back.isEmpty()) moveTaskToBack(true); else goBack();
    }

    /** What closes is decided in src/ui/back.ts. */
    private void goBack() {
        web.evaluateJavascript("decantBack.go()", did -> {
            if (!"\"key\"".equals(did)) return;
            web.dispatchKeyEvent(new KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_ESCAPE));
            web.dispatchKeyEvent(new KeyEvent(KeyEvent.ACTION_UP, KeyEvent.KEYCODE_ESCAPE));
        });
    }

    /** Called from save() in src/ui/store.ts. A file arrives in pieces, so its size is not limited by memory. */
    private class Bridge {
        private final Map<String, OutputStream> files = new ConcurrentHashMap<>();

        /** Returns the new file's address, or an empty string when it can't be made. */
        @JavascriptInterface public String create(String name, boolean share) {
            try {
                if (share) {
                    File file = SharedFiles.place(MainActivity.this, name);
                    Uri to = SharedFiles.address(MainActivity.this, file);
                    files.put(to.toString(), new FileOutputStream(file));
                    return to.toString();
                }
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

        @JavascriptInterface public void share(String list) {
            try {
                JSONArray all = new JSONArray(list);
                ArrayList<Uri> uris = new ArrayList<>();
                String type = null;
                ClipData clip = null;
                for (int i = 0; i < all.length(); i++) {
                    Uri file = Uri.parse(all.getString(i));
                    uris.add(file);
                    String its = getContentResolver().getType(file);
                    type = type == null || type.equals(its) ? its : type.split("/")[0].equals(its.split("/")[0]) ? its.split("/")[0] + "/*" : "*/*";
                    if (clip == null) clip = ClipData.newRawUri(null, file); else clip.addItem(new ClipData.Item(file));
                }
                if (uris.isEmpty()) return;
                Intent send = new Intent(uris.size() == 1 ? Intent.ACTION_SEND : Intent.ACTION_SEND_MULTIPLE).setType(type).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                if (uris.size() == 1) send.putExtra(Intent.EXTRA_STREAM, uris.get(0)); else send.putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris);
                // The share sheet reads the pictures it shows from here.
                send.setClipData(clip);
                runOnUiThread(() -> startActivity(Intent.createChooser(send, null)));
            } catch (JSONException ignored) { }
        }

        @JavascriptInterface public String received() {
            JSONArray files = new JSONArray();
            try {
                synchronized (received) {
                    for (; handedOver < received.size(); handedOver++) {
                        Object it = received.get(handedOver);
                        String type = it instanceof Uri file ? getContentResolver().getType(file) : "text/plain";
                        files.put(new JSONObject().put("path", "/received/" + handedOver).put("type", type == null ? "" : type)
                                .put("name", it instanceof Uri file ? name(file, type) : "Text.txt"));
                    }
                }
                return new JSONObject().put("files", files).put("to", wanted).toString();
            } catch (JSONException e) { return "{\"files\":[]}"; }
        }

        /** The file's own name, with an ending, because Decant goes by that. */
        private String name(Uri file, String type) {
            String name = null;
            try (Cursor c = getContentResolver().query(file, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
                if (c != null && c.moveToFirst()) name = c.getString(0);
            } catch (Exception ignored) { /* Some apps don't say. */ }
            if (name == null || name.isEmpty()) name = file.getLastPathSegment() == null ? "File" : new File(file.getLastPathSegment()).getName();
            String ending = MimeTypeMap.getSingleton().getExtensionFromMimeType(type);
            return name.matches(".*\\.[A-Za-z0-9]{1,8}") || ending == null ? name : name + "." + ending;
        }

        @JavascriptInterface public void awake(boolean on) {
            runOnUiThread(() -> {
                if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            });
        }

        @JavascriptInterface public void back(String kind) {
            runOnUiThread(() -> { back = kind; listen(!kind.isEmpty()); });
        }

        @JavascriptInterface public String version() {
            try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Exception e) { return ""; }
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
                page = Color.parseColor(color);
                root.setBackgroundColor(page);
                int dark = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                if (Build.VERSION.SDK_INT >= 30) getWindow().getInsetsController().setSystemBarsAppearance(Color.luminance(page) > 0.5 ? dark : 0, dark);
            });
        }
    }
}
