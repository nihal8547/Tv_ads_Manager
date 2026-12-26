package com.tvads.player;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.text.InputType;
import android.view.View;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;

/**
 * Shows the /tv page of the server, full screen, and nothing else. The page itself knows
 * which screen it is, keeps the ads and updates itself, so this app rarely needs to change.
 */
public class PlayerActivity extends Activity {
    private static final long RETRY_MS = 5000;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable load = this::load;
    private SharedPreferences saved;
    private WebView web;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        saved = getSharedPreferences("player", MODE_PRIVATE);
        makeWebView();
        if (address().isEmpty()) askAddress();
        else load();
        askToOpenAtStart();
    }

    private String address() {
        return saved.getString("address", getString(R.string.address)).trim();
    }

    private void load() {
        if (!address().isEmpty()) web.loadUrl(address() + "/tv");
    }

    private void retry() {
        web.setVisibility(View.INVISIBLE); // hides the browser's own error page
        handler.removeCallbacks(load);
        handler.postDelayed(load, RETRY_MS);
    }

    private void makeWebView() {
        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setAllowFileAccess(false);
        settings.setUserAgentString(settings.getUserAgentString() + " TvAdsApp/1");
        CookieManager.getInstance().setAcceptCookie(true);
        web.setWebViewClient(new WebViewClient() {
            private boolean failed;

            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
                failed = false;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (!failed) view.setVisibility(View.VISIBLE);
                CookieManager.getInstance().flush();
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (!request.isForMainFrame()) return;
                failed = true;
                retry();
            }

            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
                if (!request.isForMainFrame()) return;
                failed = true;
                retry();
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !request.getUrl().toString().startsWith(address()); // stays on our own server
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                // The browser part ran out of memory. Start it again instead of closing the app.
                view.destroy();
                makeWebView();
                load();
                return true;
            }
        });
        setContentView(web);
    }

    private void askAddress() {
        EditText box = new EditText(this);
        box.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        box.setSingleLine();
        box.setHint("ads.example.com");
        box.setText(address().replaceFirst("^https://", ""));
        new AlertDialog.Builder(this)
            .setTitle("Address of your TV Ads Manager")
            .setView(box)
            .setCancelable(false)
            .setPositiveButton("Save", (dialog, which) -> {
                String typed = box.getText().toString().trim().replaceFirst("/+(tv)?/*$", "");
                if (typed.isEmpty()) {
                    askAddress();
                    return;
                }
                saved.edit().putString("address", typed.matches("^https?://.*") ? typed : "https://" + typed).apply();
                load();
            })
            .show();
    }

    /** Asked once, the first time: without it, Android 10 and later do not let the ads open by themselves. */
    private void askToOpenAtStart() {
        if (Build.VERSION.SDK_INT < 29 || Settings.canDrawOverlays(this) || saved.getBoolean("asked", false)) return;
        saved.edit().putBoolean("asked", true).apply();
        new AlertDialog.Builder(this)
            .setTitle("Open the ads when the TV turns on?")
            .setMessage("On the next page, find TV Ads and allow it to display over other apps.")
            .setPositiveButton("Continue", (dialog, which) -> {
                try {
                    startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getPackageName())));
                } catch (RuntimeException e) {
                    new AlertDialog.Builder(this).setMessage("This TV has no such page. In its settings, look for apps that may start by themselves.").setPositiveButton("OK", null).show();
                }
            })
            .setNegativeButton("Not now", null)
            .show();
    }

    /** Hides the TV's own bars, also after a dialog or another app was on top. */
    @Override
    public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused) {
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
        }
    }

    /** Back does not stop the ads by accident. */
    @Override
    public void onBackPressed() {
        new AlertDialog.Builder(this)
            .setTitle("TV Ads")
            .setItems(new String[] {"Keep playing", "Load again", "Change the address", "Close"}, (dialog, which) -> {
                if (which == 1) load();
                if (which == 2) askAddress();
                if (which == 3) finish();
            })
            .show();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
    }

    @Override
    protected void onPause() {
        CookieManager.getInstance().flush();
        web.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacks(load);
        web.destroy();
        super.onDestroy();
    }
}
