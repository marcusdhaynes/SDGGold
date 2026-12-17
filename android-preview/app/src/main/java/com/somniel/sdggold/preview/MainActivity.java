package com.somniel.sdggold.preview;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.*;
import androidx.webkit.WebViewAssetLoader;
public final class MainActivity extends Activity {
    private static final String HOST="appassets.androidplatform.net";
    WebView content;
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        content=new WebView(this);
        getWindow().setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(0xFF102B3D));
        content.setBackgroundColor(0xFF102B3D);
        WebSettings s=content.getSettings();
        s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true);
        /* The page does its own pinch zoom; the WebView's built-in zoom must
           not compete for the gesture. A native scale detector bridges pinch
           straight into the page zoom as a guarantee. */
        s.setSupportZoom(false); s.setBuiltInZoomControls(false); s.setDisplayZoomControls(false);
        final android.view.ScaleGestureDetector scaler=new android.view.ScaleGestureDetector(this,new android.view.ScaleGestureDetector.SimpleOnScaleGestureListener(){
            @Override public boolean onScale(android.view.ScaleGestureDetector d){
                content.evaluateJavascript("window.SDGNativePinch&&window.SDGNativePinch("+d.getScaleFactor()+","+d.getFocusX()+","+d.getFocusY()+")",null);
                return true;
            }
        });
        content.setOnTouchListener((v,ev)->{scaler.onTouchEvent(ev);return false;});
        s.setAllowFileAccess(false); s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        WebViewAssetLoader assets=new WebViewAssetLoader.Builder()
            .addPathHandler("/assets/",new WebViewAssetLoader.AssetsPathHandler(this)).build();
        content.setWebViewClient(new WebViewClient(){
            @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest request) {
                return assets.shouldInterceptRequest(request.getUrl());
            }
            @Override public void onPageFinished(WebView view,String url){
                view.evaluateJavascript("window.__SDG_NATIVE_PINCH=true",null);
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request) {
                Uri u=request.getUrl();
                if ("https".equals(u.getScheme()) && HOST.equals(u.getHost()) && u.getPath()!=null && u.getPath().startsWith("/assets/")) return false;
                if (request.isForMainFrame() && request.hasGesture() && "https".equals(u.getScheme())) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW,u)); }
                    catch(ActivityNotFoundException ignored) { }
                }
                return true;
            }
        });
        android.widget.FrameLayout root=new android.widget.FrameLayout(this);
        root.setBackgroundColor(0xFF102B3D);
        root.addView(content);
        // targetSdk 35 enforces edge-to-edge: keep web content clear of the status/navigation bars.
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            int left, top, right, bottom;
            if (android.os.Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets bars = insets.getInsets(android.view.WindowInsets.Type.systemBars());
                left = bars.left; top = bars.top; right = bars.right; bottom = bars.bottom;
            } else {
                left = insets.getSystemWindowInsetLeft(); top = insets.getSystemWindowInsetTop();
                right = insets.getSystemWindowInsetRight(); bottom = insets.getSystemWindowInsetBottom();
            }
            v.setPadding(left, top, right, bottom);
            return insets;
        });
        setContentView(root);
        content.loadUrl("https://"+HOST+"/assets/index.html");
    }
    @Override public void onBackPressed() { if (content.canGoBack()) content.goBack(); else super.onBackPressed(); }
    @Override public void onDestroy() { content.destroy(); super.onDestroy(); }
}
