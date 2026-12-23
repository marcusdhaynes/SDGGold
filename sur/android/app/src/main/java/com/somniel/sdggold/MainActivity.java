package com.somniel.sdggold;
// Thin SUR container (Pheme-proven pattern) + SDGGold's existing shell hooks.
// ORIGIN PRESERVED: https://appassets.androidplatform.net/assets/ is exactly
// what android-preview (signed v0.1.183, com.somniel.sdggold.android) uses, so
// localStorage/IndexedDB progress and imported private courses survive upgrade.
// Preserved hooks: native pinch bridge (__SDG_NATIVE_PINCH/SDGNativePinch),
// WebView zoom off, system-bar insets padding, external https links to browser,
// dark background. NOT preserved: SDGShell.installShell / REQUEST_INSTALL_PACKAGES
// shell-APK self-update (content updates are SUR; native shell = store/manual),
// unsigned update-manifest.json webroot fetcher (replaced by signed SUR).
import android.app.Activity; import android.content.*; import android.content.res.Configuration;
import android.net.Uri; import android.os.*; import android.webkit.*;
import java.io.*; import java.util.*;
public class MainActivity extends Activity {
  private WebView web; private SurUpdater sur; private final Handler h=new Handler(Looper.getMainLooper());
  private static final String HOST="appassets.androidplatform.net";
  private static boolean local(Uri u){return u!=null&&"https".equals(u.getScheme())&&HOST.equals(u.getHost())&&u.getUserInfo()==null&&(u.getPort()==-1||u.getPort()==443)&&u.getPath()!=null&&u.getPath().startsWith("/assets/");}
  private static WebResourceResponse missing(){return new WebResourceResponse("text/plain",null,404,"Not Found",Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));}
  @Override protected void onCreate(Bundle b){ super.onCreate(b);
    sur=new SurUpdater(this); sur.onBoot();
    web=new WebView(this);
    getWindow().setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(0xFF102B3D));
    web.setBackgroundColor(0xFF102B3D);
    WebSettings s=web.getSettings(); s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true);
    s.setAllowFileAccess(false); s.setAllowContentAccess(false);
    s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
    s.setSupportZoom(false); s.setBuiltInZoomControls(false); s.setDisplayZoomControls(false);
    final android.view.ScaleGestureDetector scaler=new android.view.ScaleGestureDetector(this,new android.view.ScaleGestureDetector.SimpleOnScaleGestureListener(){
      @Override public boolean onScale(android.view.ScaleGestureDetector d){
        web.evaluateJavascript("window.SDGNativePinch&&window.SDGNativePinch("+d.getScaleFactor()+","+d.getFocusX()+","+d.getFocusY()+")",null);
        return true; }});
    web.setOnTouchListener((v,ev)->{scaler.onTouchEvent(ev);return false;});
    web.setWebViewClient(new WebViewClient(){
      @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
        if(!HOST.equals(r.getUrl().getHost())) return null; // Supabase/Kokoro CDN: real network
        if(!local(r.getUrl())||!"GET".equals(r.getMethod())) return missing();
        String path=r.getUrl().getPath();
        path=path.substring("/assets".length()); if(path.equals("/")) path="/index.html";
        if(path.contains("\\")||Arrays.asList(path.split("/")).contains(".."))return missing();
        if(path.endsWith("/sw.js")) return resp("text/javascript",new ByteArrayInputStream(new byte[0])); // native no-op SW
        File slot=sur.activeSlot();
        try{ if(slot!=null){ File f=new File(slot,path.substring(1));
            if(f.getCanonicalPath().startsWith(slot.getCanonicalPath()+File.separator)&&f.isFile())
              return resp(mime(path),new FileInputStream(f)); return missing(); }
          return resp(mime(path),getAssets().open("www"+path));
        }catch(Exception e){ return new WebResourceResponse("text/plain",null,404,"Not Found",Collections.emptyMap(),new ByteArrayInputStream(new byte[0])); } }
      @Override public void onPageFinished(WebView v,String u){
        if(u==null||!local(Uri.parse(u)))return;
        v.evaluateJavascript("window.__SDG_NATIVE_PINCH=true;",null);
        if(sur.provisional()) scheduleHealth(); }
      @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request){
        Uri u=request.getUrl();
        if(local(u)) return false;
        if(request.isForMainFrame()&&request.hasGesture()&&"https".equals(u.getScheme())){
          try{ startActivity(new Intent(Intent.ACTION_VIEW,u)); }catch(ActivityNotFoundException ignored){} }
        return true; }
    });
    android.widget.FrameLayout root=new android.widget.FrameLayout(this);
    root.setBackgroundColor(0xFF102B3D); root.addView(web);
    root.setOnApplyWindowInsetsListener((v,insets)->{ int l,t,ri,bo;
      if(android.os.Build.VERSION.SDK_INT>=30){ android.graphics.Insets bars=insets.getInsets(android.view.WindowInsets.Type.systemBars());
        l=bars.left; t=bars.top; ri=bars.right; bo=bars.bottom; }
      else { l=insets.getSystemWindowInsetLeft(); t=insets.getSystemWindowInsetTop();
        ri=insets.getSystemWindowInsetRight(); bo=insets.getSystemWindowInsetBottom(); }
      v.setPadding(l,t,ri,bo); return insets; });
    setContentView(root);
    boolean tv=(getResources().getConfiguration().uiMode&Configuration.UI_MODE_TYPE_MASK)==Configuration.UI_MODE_TYPE_TELEVISION;
    web.loadUrl("https://"+HOST+"/assets/index.html"+(tv?"?sur-tv=1":""));
    sur.checkAsync(); // staged update applies next launch; silent, no ribbon
  }
  void scheduleHealth(){ long t=sur.healthTimeoutMs();
    h.postDelayed(()->web.evaluateJavascript(
      "(document.readyState!=='loading'&&typeof window.SDGGoldState==='object')",ok->{
        if("true".equals(ok)) sur.healthOk();
        else { sur.rollback(); web.reload(); } }),Math.min(t,8000)); }
  @Override protected void onResume(){ super.onResume(); if(sur!=null) sur.checkAsync(); }
  static WebResourceResponse resp(String m,InputStream in){ return new WebResourceResponse(m,"utf-8",in); }
  static String mime(String p){ if(p.endsWith(".html"))return"text/html"; if(p.endsWith(".js"))return"text/javascript";
    if(p.endsWith(".css"))return"text/css"; if(p.endsWith(".json"))return"application/json";
    if(p.endsWith(".jsonl"))return"application/x-ndjson"; if(p.endsWith(".md"))return"text/markdown";
    if(p.endsWith(".webmanifest"))return"application/manifest+json";
    if(p.endsWith(".svg"))return"image/svg+xml"; if(p.endsWith(".png"))return"image/png";
    if(p.endsWith(".webp"))return"image/webp"; return"application/octet-stream"; }
}
