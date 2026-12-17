package com.somniel.sdggold.preview;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.webkit.*;
import androidx.core.content.FileProvider;
import androidx.webkit.WebViewAssetLoader;
import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private static final String HOST="appassets.androidplatform.net";
    private static final String SITE="https://marcusdhaynes.github.io/SDGGold/";
    WebView content;
    private final Handler mainHandler=new Handler(Looper.getMainLooper());
    private final AtomicBoolean checking=new AtomicBoolean(false);
    private volatile String appliedVersion=null;   // downloaded webroot version, if any
    private volatile String shellUpdateTag=null;    // e.g. "v0.1.200" when a newer shell exists
    private volatile boolean shellApkReady=false;
    private long lastCheckAt=0;

    /* Serves the silently-updated webroot when one is applied; otherwise the
       bundled assets. This is what makes app updates need no install at all. */
    private final class WebRootHandler implements WebViewAssetLoader.PathHandler {
        private final WebViewAssetLoader.AssetsPathHandler fallback;
        WebRootHandler(){ fallback=new WebViewAssetLoader.AssetsPathHandler(MainActivity.this); }
        @Override public WebResourceResponse handle(String path){
            String v=appliedVersion;
            if(v!=null){
                File f=new File(new File(getFilesDir(),"web-"+v),path);
                if(f.isFile()){
                    try{
                        Map<String,String> h=new HashMap<>();
                        h.put("Cache-Control","no-store");
                        h.put("Access-Control-Allow-Origin","*");
                        return new WebResourceResponse(mime(path),isText(path)?"UTF-8":null,200,"OK",h,new FileInputStream(f));
                    }catch(IOException ignored){}
                }
            }
            return fallback.handle(path);
        }
    }
    private static boolean isText(String p){return p.endsWith(".html")||p.endsWith(".css")||p.endsWith(".js")||p.endsWith(".json")||p.endsWith(".jsonl")||p.endsWith(".md")||p.endsWith(".svg")||p.endsWith(".webmanifest")||p.endsWith(".txt");}
    private static String mime(String p){
        if(p.endsWith(".html"))return "text/html";
        if(p.endsWith(".css"))return "text/css";
        if(p.endsWith(".js"))return "application/javascript";
        if(p.endsWith(".json"))return "application/json";
        if(p.endsWith(".jsonl"))return "application/x-ndjson";
        if(p.endsWith(".md"))return "text/markdown";
        if(p.endsWith(".svg"))return "image/svg+xml";
        if(p.endsWith(".webmanifest"))return "application/manifest+json";
        if(p.endsWith(".png"))return "image/png";
        if(p.endsWith(".ico"))return "image/x-icon";
        if(p.endsWith(".txt"))return "text/plain";
        return "application/octet-stream";
    }

    public final class ShellBridge {
        @JavascriptInterface public void installShell(){
            mainHandler.post(()->{
                if(shellApkReady) launchShellInstall();
                else checkForUpdates();
            });
        }
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        appliedVersion=readAppliedVersion();
        content=new WebView(this);
        getWindow().setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(0xFF102B3D));
        content.setBackgroundColor(0xFF102B3D);
        WebSettings s=content.getSettings();
        s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false); s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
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
        content.addJavascriptInterface(new ShellBridge(),"SDGShell");
        WebViewAssetLoader assets=new WebViewAssetLoader.Builder()
            .addPathHandler("/assets/",new WebRootHandler()).build();
        content.setWebViewClient(new WebViewClient(){
            @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest request) {
                return assets.shouldInterceptRequest(request.getUrl());
            }
            @Override public void onPageFinished(WebView view,String url){
                String build=appliedVersion!=null?appliedVersion:bundledVersion();
                StringBuilder js=new StringBuilder("window.__SDG_NATIVE_PINCH=true;window.__SDG_BUILD=");
                js.append(JSONObject.quote(build==null?"":build.substring(0,Math.min(7,build.length())))).append(";");
                if(shellUpdateTag!=null)js.append("window.__SDG_SHELL_UPDATE=").append(JSONObject.quote(shellUpdateTag)).append(";");
                view.evaluateJavascript(js.toString(),null);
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
        checkForUpdates();
    }

    @Override protected void onResume(){
        super.onResume();
        if(System.currentTimeMillis()-lastCheckAt>30*60*1000) checkForUpdates();
    }

    /* ---------- silent webroot updates ---------- */
    private String bundledVersion(){
        try(InputStream in=getAssets().open("source-commit.txt")){
            byte[] b=in.readAllBytes();
            return new String(b,"UTF-8").trim();
        }catch(Exception e){ return null; }
    }
    private File pointerFile(){ return new File(getFilesDir(),"web-current.txt"); }
    private String readAppliedVersion(){
        try{
            File pf=pointerFile(); if(!pf.isFile())return null;
            String v=new String(java.nio.file.Files.readAllBytes(pf.toPath()),"UTF-8").trim();
            File dir=new File(getFilesDir(),"web-"+v);
            if(v.length()>=7&&new File(dir,"index.html").isFile())return v;
        }catch(Exception ignored){}
        return null;
    }
    private void checkForUpdates(){
        if(!checking.compareAndSet(false,true))return;
        lastCheckAt=System.currentTimeMillis();
        new Thread(()->{
            try{ updateWebroot(); }catch(Exception ignored){}
            try{ checkShellUpdate(); }catch(Exception ignored){}
            checking.set(false);
        }).start();
    }
    private static byte[] fetch(String url,long maxBytes) throws IOException {
        HttpURLConnection c=(HttpURLConnection)new URL(url).openConnection();
        c.setConnectTimeout(8000); c.setReadTimeout(60000);
        c.setRequestProperty("Cache-Control","no-cache");
        c.setRequestProperty("User-Agent","SDGGold-Android");
        if(c.getResponseCode()!=200)throw new IOException("HTTP "+c.getResponseCode());
        try(InputStream in=c.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
            byte[] buf=new byte[65536]; long total=0; int n;
            while((n=in.read(buf))>0){ total+=n; if(total>maxBytes)throw new IOException("too large"); out.write(buf,0,n); }
            return out.toByteArray();
        }finally{ c.disconnect(); }
    }
    private static String sha256(byte[] data) throws Exception {
        MessageDigest d=MessageDigest.getInstance("SHA-256");
        byte[] h=d.digest(data);
        StringBuilder sb=new StringBuilder();
        for(byte b:h)sb.append(String.format("%02x",b));
        return sb.toString();
    }
    private void updateWebroot() throws Exception {
        String current=appliedVersion!=null?appliedVersion:bundledVersion();
        JSONObject manifest=new JSONObject(new String(fetch(SITE+"update-manifest.json?t="+System.currentTimeMillis(),2_000_000),"UTF-8"));
        String version=manifest.getString("version");
        if(version.equals(current))return;
        JSONObject files=manifest.getJSONObject("files");
        File tmp=new File(getFilesDir(),"web-"+version+".tmp");
        File dest=new File(getFilesDir(),"web-"+version);
        deleteRec(tmp); if(!tmp.mkdirs())return;
        java.util.Iterator<String> keys=files.keys();
        while(keys.hasNext()){
            String path=keys.next();
            if(path.contains("..")||path.startsWith("/"))throw new IOException("bad path");
            byte[] data=fetch(SITE+path+"?v="+version,20_000_000);
            if(!sha256(data).equals(files.getString(path)))throw new IOException("hash mismatch "+path);
            File out=new File(tmp,path);
            if(out.getParentFile()!=null)out.getParentFile().mkdirs();
            java.nio.file.Files.write(out.toPath(),data);
        }
        if(!new File(tmp,"index.html").isFile())throw new IOException("no index");
        deleteRec(dest);
        if(!tmp.renameTo(dest))throw new IOException("rename failed");
        File pf=pointerFile();
        File ptmp=new File(getFilesDir(),"web-current.txt.tmp");
        java.nio.file.Files.write(ptmp.toPath(),version.getBytes("UTF-8"));
        if(pf.exists())pf.delete();
        if(!ptmp.renameTo(pf))throw new IOException("pointer failed");
        String previous=appliedVersion;
        appliedVersion=version;
        // Keep only the new root and the previous one (rollback), drop the rest.
        File[] dirs=getFilesDir().listFiles((d,name)->name.startsWith("web-")&&new File(d,name).isDirectory());
        if(dirs!=null)for(File d:dirs){
            if(d.getName().equals("web-"+version))continue;
            if(previous!=null&&d.getName().equals("web-"+previous))continue;
            if(d.getName().endsWith(".tmp"))continue;
            deleteRec(d);
        }
        mainHandler.post(()->{ if(content!=null)content.reload(); });
    }
    private static void deleteRec(File f){
        if(f==null||!f.exists())return;
        if(f.isDirectory()){ File[] kids=f.listFiles(); if(kids!=null)for(File k:kids)deleteRec(k); }
        f.delete();
    }

    /* ---------- shell (APK) updates: Android requires the install tap ---------- */
    private void checkShellUpdate() throws Exception {
        JSONObject rel=new JSONObject(new String(fetch("https://api.github.com/repos/marcusdhaynes/SDGGold/releases/latest",1_000_000),"UTF-8"));
        String tag=rel.optString("tag_name","");
        String mine=getPackageManager().getPackageInfo(getPackageName(),0).versionName;
        if(tag.length()<2||mine==null)return;
        int latest=Integer.parseInt(tag.replace("v0.1.",""));
        int current=Integer.parseInt(mine.replace("0.1.",""));
        if(latest<=current){ shellUpdateTag=null; return; }
        shellUpdateTag=tag;
        File dir=new File(getCacheDir(),"shell"); dir.mkdirs();
        File apk=new File(dir,"SDGGold-Android.apk");
        if(!apk.isFile()||apk.length()<50_000){
            byte[] data=fetch("https://github.com/marcusdhaynes/SDGGold/releases/download/"+tag+"/SDGGold-Android.apk",50_000_000);
            java.nio.file.Files.write(apk.toPath(),data);
        }
        shellApkReady=apk.isFile()&&apk.length()>50_000;
        if(shellApkReady)mainHandler.post(()->{ if(content!=null)content.evaluateJavascript("window.__SDG_SHELL_UPDATE="+JSONObject.quote(tag),null); });
    }
    private void launchShellInstall(){
        try{
            if(!getPackageManager().canRequestPackageInstalls()){
                Intent st=new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+getPackageName()));
                startActivity(st);
                return;
            }
            File apk=new File(new File(getCacheDir(),"shell"),"SDGGold-Android.apk");
            Uri uri=FileProvider.getUriForFile(this,getPackageName()+".fileprovider",apk);
            Intent it=new Intent(Intent.ACTION_VIEW);
            it.setDataAndType(uri,"application/vnd.android.package-archive");
            it.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(it);
        }catch(Exception ignored){}
    }

    @Override public void onBackPressed() { if (content.canGoBack()) content.goBack(); else super.onBackPressed(); }
    @Override public void onDestroy() { content.destroy(); super.onDestroy(); }
}
