package pro.xaucore.app;

import android.annotation.SuppressLint;
import android.annotation.TargetApi;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Insets;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.DisplayCutout;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.view.animation.DecelerateInterpolator;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.SslErrorHandler;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.window.OnBackInvokedDispatcher;

import java.util.Locale;

/**
 * XAUCORE's own app around https://www.xaucore.pro: no Chrome bar, no «Running in Chrome», no browser error page.
 *
 * <p>The opening is one motion: the system splash (Android 12+) shows the site's opening mark, glides it to where the
 * site draws its own (the middle of the page, 22 dp up), and a native copy of the mark holds there until the site says
 * its opening is on screen ({@code XCApp.ready()}); the site's opening then opens out of the mark as it does on the web.
 *
 * <p>The site talks to the app through {@code window.XCApp} (only on its own pages, see {@link #onUi}):
 * {@code ready()}, {@code bars(top, bottom)} - the colours behind the status and navigation bars, {@code lang(code)},
 * {@code share(text)}, {@code copy(text)}, {@code open(url)} - outside the app, {@code exit()}.
 */
public final class LauncherActivity extends Activity {
    static final String HOST = "www.xaucore.pro";
    static final String START = "https://" + HOST + "/";
    /** the site's opening (#boot) and the splash */
    static final int BOOT = 0xFF0B0D12;
    /** the site's opening mark: 110 px wide, its centre 22 px above the middle (#boot .bt-ico) */
    static final int MARK_DP = 110, MARK_UP_DP = 22;
    /** the splash icon square and the plate inside it (res/drawable/splash_icon.xml) */
    static final float SPLASH_DP = 288f;

    private final Handler ui = new Handler(Looper.getMainLooper());
    private SharedPreferences prefs;
    private FrameLayout root, content;
    private View navBack;
    private WebView web;
    private FrameLayout boot;
    private ImageView bootMark;
    private View offline;
    private ConnectivityManager.NetworkCallback netCb;
    private String lastUrl = START;
    private boolean failed;
    private int insetBottom;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        prefs = getSharedPreferences("xc", MODE_PRIVATE);
        edgeToEdge(getWindow());

        root = new FrameLayout(this);
        root.setBackgroundColor(BOOT);
        navBack = new View(this);
        navBack.setBackgroundColor(BOOT);
        root.addView(navBack, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, Gravity.BOTTOM));
        content = new FrameLayout(this);
        root.addView(content, match());
        web = makeWebView();
        content.addView(web, match());
        boot = makeBoot();
        content.addView(boot, match());
        setContentView(root);
        root.setOnApplyWindowInsetsListener(this::onInsets);

        if (Build.VERSION.SDK_INT >= 31) splashHandOff();
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
        }
        watchNetwork();

        Uri link = linkOf(getIntent());
        load(link != null ? link.toString() : START);
        ui.postDelayed(this::bootDone, 12000);               // the site's own opening gives up after 12 s too
    }

    // ---------------------------------------------------------------------------------------------------------------
    // The opening

    private FrameLayout makeBoot() {
        FrameLayout f = new FrameLayout(this);
        f.setBackgroundColor(BOOT);
        f.setClickable(true);                                 // nothing under it is touched while it opens
        bootMark = new ImageView(this);
        bootMark.setImageResource(R.drawable.xc_mark);
        int s = dp(MARK_DP);
        f.addView(bootMark, new FrameLayout.LayoutParams(s, s, Gravity.CENTER));
        bootMark.setTranslationY(-dp(MARK_UP_DP));
        return f;
    }

    /** Android 12+: the splash's mark glides (and scales) onto the native mark, then the splash goes. */
    @TargetApi(Build.VERSION_CODES.S)
    private void splashHandOff() {
        getSplashScreen().setOnExitAnimationListener(sv -> {
            View icon = sv.getIconView();
            if (icon == null || bootMark == null || boot == null || icon.getWidth() == 0 || bootMark.getWidth() == 0) {
                sv.remove();
                return;
            }
            int[] a = new int[2], b = new int[2];
            icon.getLocationOnScreen(a);
            bootMark.getLocationOnScreen(b);
            float plate = icon.getWidth() * MARK_DP / SPLASH_DP;   // the plate as the splash draws it
            float k = bootMark.getWidth() / plate;
            float dx = (b[0] + bootMark.getWidth() / 2f) - (a[0] + icon.getWidth() / 2f);
            float dy = (b[1] + bootMark.getHeight() / 2f) - (a[1] + icon.getHeight() / 2f);
            icon.animate().translationX(icon.getTranslationX() + dx).translationY(icon.getTranslationY() + dy)
                    .scaleX(icon.getScaleX() * k).scaleY(icon.getScaleY() * k)
                    .setDuration(260).setInterpolator(new DecelerateInterpolator(1.6f))
                    .withEndAction(sv::remove).start();
        });
    }

    /** The site's opening is on screen: the native mark is over the very same mark, so it can simply go. */
    private void bootDone() {
        if (boot == null) return;
        final View b = boot;
        boot = null;
        b.animate().alpha(0f).setDuration(120).withEndAction(() -> content.removeView(b)).start();
    }

    // ---------------------------------------------------------------------------------------------------------------
    // The page

    @SuppressLint("SetJavaScriptEnabled")
    private WebView makeWebView() {
        WebView v = new WebView(this);
        v.setBackgroundColor(BOOT);
        v.setOverScrollMode(View.OVER_SCROLL_NEVER);
        v.setVerticalScrollBarEnabled(false);
        v.setHorizontalScrollBarEnabled(false);
        WebSettings s = v.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setTextZoom(100);                                  // the system font size must not reflow the terminal
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setSupportMultipleWindows(false);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setMediaPlaybackRequiresUserGesture(true);
        s.setUserAgentString(s.getUserAgentString() + " XAUCOREApp/" + versionName());
        if (Build.VERSION.SDK_INT >= 26) s.setSafeBrowsingEnabled(true);
        CookieManager cm = CookieManager.getInstance();
        cm.setAcceptCookie(true);
        cm.setAcceptThirdPartyCookies(v, false);
        v.addJavascriptInterface(new Bridge(), "XCApp");
        v.setWebViewClient(new Client());
        v.setWebChromeClient(new WebChromeClient());
        WebView.setWebContentsDebuggingEnabled((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0);
        return v;
    }

    private void load(String url) {
        failed = false;
        lastUrl = url;
        web.loadUrl(url);
    }

    private final class Client extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl();
            if (isOurs(u)) return false;
            if (!r.isForMainFrame()) return !isOurs(r.getUrl());   // (a foreign page inside ours is not loaded: the bridge answers every frame)
            openOutside(u);                                   // Telegram and every other site open outside the app
            return true;
        }

        @Override
        public void onPageStarted(WebView v, String url, Bitmap favicon) {
            if (isOurs(Uri.parse(url))) lastUrl = url;
        }

        @Override
        public void onPageFinished(WebView v, String url) {
            if (!failed) hideOffline();
        }

        @Override
        public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
            if (!r.isForMainFrame()) return;
            failed = true;
            showOffline();
        }

        // a certificate that cannot be trusted (the phone's clock days off, a hotel's sign-in page): never let through, and
        // told as no connection with its «Retry» - it left a blank screen (2026-12-24)
        @Override
        public void onReceivedSslError(WebView v, SslErrorHandler h, SslError e) {
            h.cancel();
            if (e != null && lastUrl != null && !lastUrl.equals(e.getUrl()) && !isOurs(Uri.parse(e.getUrl()))) return;
            failed = true;
            showOffline();
        }

        @Override
        public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
            rebuildWebView();                                 // a crashed or killed page comes back, the app stays
            return true;
        }
    }

    private void rebuildWebView() {
        String url = lastUrl;
        if (web != null) {
            content.removeView(web);
            web.destroy();
        }
        web = makeWebView();
        content.addView(web, 0, match());
        load(url);
    }

    static boolean isOurs(Uri u) {
        if (u == null || !"https".equals(u.getScheme())) return false;
        String h = u.getHost();
        return HOST.equals(h) || "xaucore.pro".equals(h);
    }

    private static Uri linkOf(Intent i) {
        if (i == null || !Intent.ACTION_VIEW.equals(i.getAction())) return null;
        Uri u = i.getData();
        return isOurs(u) ? u : null;
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        setIntent(i);
        Uri u = linkOf(i);
        // a link to a page of the site opens it; a link to the site itself just brings the app forward
        if (u != null && web != null && ((u.getPath() != null && u.getPath().length() > 1) || u.getQuery() != null)) {
            load(u.toString());
        }
    }

    // ---------------------------------------------------------------------------------------------------------------
    // The bridge: window.XCApp. Calls arrive on a background thread; each runs on the UI thread, and only while the
    // page shown is the site's own.

    private final class Bridge {
        @JavascriptInterface
        public void ready() { onUi(LauncherActivity.this::bootDone); }

        @JavascriptInterface
        public void bars(String top, String bottom) {
            final int t = parseColor(top, BOOT), b = parseColor(bottom, t);
            onUi(() -> setBars(t, b));
        }

        @JavascriptInterface
        public void lang(String code) {
            onUi(() -> prefs.edit().putString("lang", code).apply());
        }

        @JavascriptInterface
        public void share(String text) { onUi(() -> shareText(text)); }

        @JavascriptInterface
        public void copy(String text) { onUi(() -> copyText(text)); }

        @JavascriptInterface
        public void open(String url) { onUi(() -> openOutside(Uri.parse(url))); }

        @JavascriptInterface
        public void exit() { onUi(LauncherActivity.this::finish); }
    }

    private void onUi(Runnable r) {
        ui.post(() -> {
            if (web != null && isOurs(Uri.parse(String.valueOf(web.getUrl())))) r.run();
        });
    }

    private void shareText(String text) {
        if (text == null || text.isEmpty()) return;
        Intent s = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text);
        try { startActivity(Intent.createChooser(s, null)); } catch (Exception e) { /* nothing can share */ }
    }

    private void copyText(String text) {
        ClipboardManager cb = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
        if (cb != null && text != null) cb.setPrimaryClip(ClipData.newPlainText("XAUCORE", text));
    }

    private void openOutside(Uri u) {
        if (u == null) return;
        try {
            Intent i;
            if ("intent".equals(u.getScheme())) {
                i = Intent.parseUri(u.toString(), Intent.URI_INTENT_SCHEME);
                i.addCategory(Intent.CATEGORY_BROWSABLE);
                i.setComponent(null);
                i.setSelector(null);
            } else {
                i = new Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE);
            }
            startActivity(i);
        } catch (Exception e) {
            // nothing on the phone opens it
        }
    }

    // ---------------------------------------------------------------------------------------------------------------
    // The bars: the page sits between them; what is behind them is the page's own colour, top and bottom

    @SuppressWarnings("deprecation")
    private static void edgeToEdge(Window w) {
        w.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
        w.setStatusBarColor(Color.TRANSPARENT);
        w.setNavigationBarColor(Color.TRANSPARENT);
        if (Build.VERSION.SDK_INT >= 28) {
            WindowManager.LayoutParams lp = w.getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            w.setAttributes(lp);
        }
        if (Build.VERSION.SDK_INT >= 29) {
            w.setStatusBarContrastEnforced(false);
            w.setNavigationBarContrastEnforced(false);
        }
        if (Build.VERSION.SDK_INT >= 30) {
            w.setDecorFitsSystemWindows(false);
        } else {
            w.getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
    }

    @SuppressWarnings("deprecation")
    private WindowInsets onInsets(View v, WindowInsets ins) {
        int l, t, r, b, nav;
        if (Build.VERSION.SDK_INT >= 30) {
            Insets i = ins.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            Insets n = ins.getInsets(WindowInsets.Type.navigationBars());
            l = i.left; t = i.top; r = i.right; b = i.bottom; nav = n.bottom;
        } else {
            l = ins.getSystemWindowInsetLeft(); t = ins.getSystemWindowInsetTop();
            r = ins.getSystemWindowInsetRight(); b = ins.getSystemWindowInsetBottom(); nav = ins.getStableInsetBottom();
            if (Build.VERSION.SDK_INT >= 28) {
                DisplayCutout c = ins.getDisplayCutout();
                if (c != null) {
                    l = Math.max(l, c.getSafeInsetLeft()); t = Math.max(t, c.getSafeInsetTop());
                    r = Math.max(r, c.getSafeInsetRight());
                }
            }
        }
        content.setPadding(l, t, r, b);
        insetBottom = Math.min(b, Math.max(nav, 0));           // the navigation bar's strip (not the keyboard)
        ViewGroup.LayoutParams lp = navBack.getLayoutParams();
        lp.height = insetBottom;
        navBack.setLayoutParams(lp);
        return Build.VERSION.SDK_INT >= 30 ? WindowInsets.CONSUMED : ins.consumeSystemWindowInsets();
    }

    @SuppressWarnings("deprecation")
    private void setBars(int top, int bottom) {
        root.setBackgroundColor(top);
        navBack.setBackgroundColor(bottom);
        boolean lightTop = luminance(top) > 0.5, lightBottom = luminance(bottom) > 0.5;
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController c = getWindow().getInsetsController();
            if (c != null) {
                int st = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS, nv = WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                c.setSystemBarsAppearance((lightTop ? st : 0) | (lightBottom ? nv : 0), st | nv);
            }
        } else {
            View d = getWindow().getDecorView();
            int f = d.getSystemUiVisibility();
            f = lightTop ? (f | View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR) : (f & ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
            if (Build.VERSION.SDK_INT >= 26) {
                f = lightBottom ? (f | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR) : (f & ~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
            }
            d.setSystemUiVisibility(f);
        }
        if (top != BOOT) prefs.edit().putInt("bar", top).apply();     // the theme, for the «no connection» screen
    }

    static int parseColor(String s, int fallback) {
        if (s == null) return fallback;
        s = s.trim();
        try {
            if (s.matches("#[0-9a-fA-F]{6}")) return 0xFF000000 | Integer.parseInt(s.substring(1), 16);
            if (s.matches("#[0-9a-fA-F]{3}")) {
                int r = Integer.parseInt(s.substring(1, 2), 16), g = Integer.parseInt(s.substring(2, 3), 16), b = Integer.parseInt(s.substring(3, 4), 16);
                return Color.rgb(r * 17, g * 17, b * 17);
            }
        } catch (NumberFormatException e) {
            // fall through
        }
        return fallback;
    }

    static double luminance(int c) {
        return (0.2126 * Color.red(c) + 0.7152 * Color.green(c) + 0.0722 * Color.blue(c)) / 255.0;
    }

    // ---------------------------------------------------------------------------------------------------------------
    // No connection: the app's own screen, in the app's language and theme, and it retries by itself

    private void showOffline() {
        bootDone();
        if (offline == null) {
            offline = makeOffline();
            content.addView(offline, match());
        }
        offline.setVisibility(View.VISIBLE);
        setBars(offlineBg(), offlineBg());
    }

    private void hideOffline() {
        if (offline != null && offline.getVisibility() == View.VISIBLE) offline.setVisibility(View.GONE);
    }

    private boolean offlineShown() { return offline != null && offline.getVisibility() == View.VISIBLE; }

    private int offlineBg() {
        int bar = prefs.getInt("bar", BOOT);
        return luminance(bar) > 0.5 ? 0xFFEFF1F4 : BOOT;
    }

    private View makeOffline() {
        int bg = offlineBg();
        boolean light = luminance(bg) > 0.5;
        int ink = light ? 0xFF111418 : 0xFFFFFFFF, ink2 = light ? 0xFF5F6670 : 0xFF9AA1AB;
        Context t = texts();

        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(bg);
        box.setPadding(dp(32), dp(32), dp(32), dp(32));
        box.setClickable(true);

        ImageView mark = new ImageView(this);
        mark.setImageResource(R.drawable.xc_mark);
        box.addView(mark, new LinearLayout.LayoutParams(dp(72), dp(72)));

        TextView h = new TextView(this);
        h.setText(t.getString(R.string.offline_title));
        h.setTextColor(ink);
        h.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20);
        h.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        h.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams hp = wrap();
        hp.topMargin = dp(24);
        box.addView(h, hp);

        TextView p = new TextView(this);
        p.setText(t.getString(R.string.offline_text));
        p.setTextColor(ink2);
        p.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        p.setGravity(Gravity.CENTER);
        p.setLineSpacing(0, 1.2f);
        LinearLayout.LayoutParams pp = wrap();
        pp.topMargin = dp(10);
        box.addView(p, pp);

        TextView retry = new TextView(this);
        retry.setText(t.getString(R.string.retry));
        retry.setTextColor(ink);
        retry.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        retry.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        retry.setGravity(Gravity.CENTER);
        retry.setPadding(dp(28), dp(12), dp(28), dp(12));
        GradientDrawable pill = new GradientDrawable();
        pill.setCornerRadius(dp(999));
        pill.setColor(light ? 0x14000000 : 0x24FFFFFF);
        retry.setBackground(pill);
        retry.setClickable(true);
        retry.setFocusable(true);
        retry.setOnClickListener(x -> retry());
        LinearLayout.LayoutParams rp = wrap();
        rp.topMargin = dp(28);
        box.addView(retry, rp);
        return box;
    }

    /** the texts in the language chosen in the app (localStorage xc_lang, sent by the site), else the phone's */
    private Context texts() {
        String l = prefs.getString("lang", null);
        if (l == null || l.isEmpty()) return this;
        Configuration c = new Configuration(getResources().getConfiguration());
        c.setLocale(new Locale(l));
        return createConfigurationContext(c);
    }

    private void retry() {
        if (web == null) return;
        // the screen stays until the page has loaded (onPageFinished) or fails again
        load(lastUrl);
    }

    private void watchNetwork() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) return;
        netCb = new ConnectivityManager.NetworkCallback() {
            @Override
            public void onAvailable(Network n) {
                ui.post(() -> { if (offlineShown()) retry(); });
            }
        };
        try {
            cm.registerDefaultNetworkCallback(netCb);
        } catch (Exception e) {
            netCb = null;
        }
    }

    // ---------------------------------------------------------------------------------------------------------------
    // Back: the site walks it back (a menu, a sheet, a screen, «Рынки») and at the root asks «Выход из приложения»,
    // whose «Да» calls XCApp.exit(). The site keeps one step of history for that; when there is none left, the app goes.

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() { back(); }                   // Android 12 and older; 13+ use the callback above

    private void back() {
        if (web == null || offlineShown()) { finish(); return; }
        if (web.canGoBack()) web.goBack();
        else finish();
    }

    // ---------------------------------------------------------------------------------------------------------------

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
    }

    @Override
    protected void onPause() {
        if (web != null) web.onPause();                       // the page is hidden, as a tab in the background
        CookieManager.getInstance().flush();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (netCb != null) {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            try { if (cm != null) cm.unregisterNetworkCallback(netCb); } catch (Exception e) { /* already gone */ }
        }
        ui.removeCallbacksAndMessages(null);
        if (web != null) {
            content.removeView(web);
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    private String versionName() {
        try {
            return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (Exception e) {
            return "0";
        }
    }

    private int dp(float v) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics()));
    }

    private static FrameLayout.LayoutParams match() {
        return new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
    }

    private static LinearLayout.LayoutParams wrap() {
        return new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
    }
}
