package com.somniel.sdggold.preview;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import android.content.Context;
import android.webkit.WebView;
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class HeldFactoryTest {
 private String eval(ActivityScenario<MainActivity> s,String js) throws Exception {
  CountDownLatch done=new CountDownLatch(1);
  AtomicReference<String> result=new AtomicReference<>();
  s.onActivity(a->a.content.evaluateJavascript(js,v->{result.set(v);done.countDown();}));
  assertTrue(done.await(4,TimeUnit.SECONDS));
  return result.get();
 }
 private void ready(ActivityScenario<MainActivity> s) throws Exception {
  for(int i=0;i<40;i++){
   if("true".equals(eval(s,"document.readyState==='complete' && !!document.querySelector('.node')")))return;
   Thread.sleep(500);
  }
  fail("Actual bundled app did not render node");
 }
 @Test public void actualFactoryAppOfflineAndLocalDataRetainedDespiteLegacyPoison() throws Exception {
  Context c=InstrumentationRegistry.getInstrumentation().getTargetContext();
  File legacy=new File(c.getFilesDir(),"web-abcd1234"); assertTrue(legacy.mkdirs()||legacy.isDirectory());
  Files.write(new File(legacy,"index.html").toPath(),"<html><title>LEGACY-UNSIGNED-SENTINEL</title></html>".getBytes(StandardCharsets.UTF_8));
  Files.write(new File(c.getFilesDir(),"web-current.txt").toPath(),"abcd1234".getBytes(StandardCharsets.UTF_8));
  File shell=new File(c.getCacheDir(),"shell");assertTrue(shell.mkdirs()||shell.isDirectory());
  Files.write(new File(shell,"SDGGold-Android.apk").toPath(),new byte[]{1,2,3});
  String test="typeof window.SDGShell==='undefined' && !window.__SDG_SHELL_UPDATE && document.title!=='LEGACY-UNSIGNED-SENTINEL' && location.origin==='https://appassets.androidplatform.net' && location.pathname==='/factory-v2/index.html'";
  try(ActivityScenario<MainActivity> a=ActivityScenario.launch(MainActivity.class)){
   ready(a);assertEquals("true",eval(a,test));
   assertEquals("true",eval(a,"(()=>{const b=document.querySelector('.node');b.click();return document.querySelector('#panelLayer').classList.contains('open');})()"));
   assertEquals("true",eval(a,"(()=>{localStorage.setItem('sdg-held-fixture','synthetic-offline-marker');return localStorage.getItem('sdg-held-fixture')==='synthetic-offline-marker';})()"));
  }
  try(ActivityScenario<MainActivity> b=ActivityScenario.launch(MainActivity.class)){
   ready(b);assertEquals("true",eval(b,test));assertEquals("true",eval(b,"localStorage.getItem('sdg-held-fixture')==='synthetic-offline-marker'"));
   assertEquals("true",eval(b,"(()=>{localStorage.removeItem('sdg-held-fixture');return localStorage.getItem('sdg-held-fixture')===null;})()"));
  }
  assertTrue("Legacy bytes left untouched but never loaded",new File(legacy,"index.html").isFile());
  assertEquals("No installer permission",android.content.pm.PackageManager.PERMISSION_DENIED,c.getPackageManager().checkPermission("android.permission.REQUEST_INSTALL_PACKAGES",c.getPackageName()));
 }
}
