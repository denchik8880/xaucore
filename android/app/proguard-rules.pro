# window.XCApp: the page calls these by name.
-keepattributes JavascriptInterface
-keepclassmembers class pro.xaucore.app.LauncherActivity$Bridge {
    @android.webkit.JavascriptInterface <methods>;
}
