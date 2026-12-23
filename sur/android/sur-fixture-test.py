#!/usr/bin/env python3
"""Isolated emulator fixture only: disposable key, TLS, APK and synthetic preference."""
import json, pathlib, subprocess, ssl, threading, time, urllib.request, xml.etree.ElementTree as ET
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import sys, websocket

lab=pathlib.Path(sys.argv[1]); apk=sys.argv[2]; pkg="com.somniel.sdggold.android.fixture"
mode="invalid"; seen=[]
class Server(BaseHTTPRequestHandler):
 def do_GET(self):
  if self.path=="/stable.json":
   body=(lab/(mode+".json")).read_bytes(); seen.append(mode)
  elif self.path.startswith("/objects/") and len(self.path.split("/")[-1])==64:
   f=lab/"objects"/self.path.split("/")[-1]
   if not f.is_file(): self.send_error(404);return
   body=f.read_bytes(); seen.append(self.path)
  else: self.send_error(404);return
  self.send_response(200);self.send_header("Content-Length",str(len(body)));self.end_headers()
  self.wfile.write(body)
 def log_message(self,*args): pass
server=ThreadingHTTPServer(("127.0.0.1",18443),Server)
ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);ctx.load_cert_chain(lab/"tls.pem",lab/"tls.key")
server.socket=ctx.wrap_socket(server.socket,server_side=True)
threading.Thread(target=server.serve_forever,daemon=True).start()
def adb(*args, data=None, check=True):
 p=subprocess.run(["adb",*args],input=data,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,check=False)
 if check and p.returncode: raise RuntimeError(p.stdout.decode(errors="replace"))
 return p.stdout
def prefs():
 try:
  root=ET.fromstring(adb("shell","run-as",pkg,"cat","shared_prefs/sur.xml"))
  out={}
  for n in root:
   key=n.get("name")
   if n.tag=="set":out[key]=[x.text for x in n]
   elif n.tag=="string":out[key]=n.text or ""
   elif n.tag in ("int","long"):out[key]=int(n.get("value","0"))
   elif n.tag=="boolean":out[key]=n.get("value")=="true"
  return out
 except (RuntimeError,ET.ParseError):return {}
def await_(fn, label, seconds=60):
 stop=time.monotonic()+seconds; last=None
 while time.monotonic()<stop:
  try:
   last=fn()
   if last:return last
  except (RuntimeError,OSError,ValueError,websocket.WebSocketException) as ex:last=str(ex)
  time.sleep(1)
 raise AssertionError(label+": "+str(last))
def force_stop():adb("shell","am","force-stop",pkg)
def reset_schedule():
 # Advance only fixture's launch-check timing without altering content or user storage.
 xml=ET.fromstring(adb("shell","run-as",pkg,"cat","shared_prefs/sur.xml"))
 for n in list(xml):
  if n.get("name") in ("lastCheck","backoffUntil"):xml.remove(n)
 adb("shell",f"run-as {pkg} sh -c 'cat > shared_prefs/sur.xml'",data=ET.tostring(xml))
 assert "lastCheck" not in prefs() and "backoffUntil" not in prefs(),"fixture schedule reset failed"
def launch():
 adb("shell","monkey","-p",pkg,"-c","android.intent.category.LAUNCHER","1")
 await_(lambda:adb("shell","pidof",pkg).strip(),"fixture process")
def evaluate(expr):
 pid=adb("shell","pidof",pkg).decode().strip().split()[0]
 adb("forward","--remove","tcp:19222",check=False)
 adb("forward","tcp:19222","localabstract:webview_devtools_remote_"+pid)
 pages=json.load(urllib.request.urlopen("http://127.0.0.1:19222/json",timeout=3))
 page=next((p for p in pages if p.get("url","").startswith("https://appassets.androidplatform.net/assets/")),None)
 if not page:raise RuntimeError("no local WebView")
 url=page["webSocketDebuggerUrl"]
 ws=websocket.create_connection(url,timeout=8,suppress_origin=True)
 try:
  ws.send(json.dumps({"id":1,"method":"Runtime.evaluate","params":{"expression":expr,"awaitPromise":True,"returnByValue":True}}))
  while True:
   response=json.loads(ws.recv())
   if response.get("id")==1:break
  if "exceptionDetails" in response.get("result",{}):raise RuntimeError("fixture JS evaluation failed")
  return response.get("result",{}).get("result",{}).get("value")
 finally:ws.close()
def ready():
 return evaluate("typeof window.SDGGoldState==='object' && !!document.querySelector('#sidebarToggle')") is True
def sidebar():
 return evaluate("localStorage.getItem('sdggold.sidebar.collapsed.v1')==='1' && document.querySelector('#sidebarToggle')?.getAttribute('aria-label')==='Expand sidebar'") is True
def marker():
 return evaluate("fetch('/assets/sur-fixture-marker.txt',{cache:'no-store'}).then(r=>r.ok?r.text():'ABSENT')")
def installtime():
 return next(line.strip() for line in adb("shell","dumpsys","package",pkg).decode().splitlines() if "firstInstallTime" in line)
try:
 adb("wait-for-device");adb("reverse","tcp:18443","tcp:18443")
 adb("uninstall",pkg,check=False);adb("install",apk)
 stamp=installtime()
 launch()
 await_(lambda:"invalid" in seen and prefs().get("failures",0)>0,"invalid signature rejected")
 assert prefs().get("current")=="fixture-base" and not prefs().get("provisional"),prefs()
 await_(ready,"baseline visible")
 assert marker()=="ABSENT"
 # On narrow displays the initial collapsed state is only a media-query default, not persisted.
 evaluate("if(document.querySelector('#sidebarToggle').getAttribute('aria-label')==='Expand sidebar')document.querySelector('#sidebarToggle').click(); true")
 await_(lambda:evaluate("document.querySelector('#sidebarToggle').getAttribute('aria-label')==='Collapse sidebar'"),"real expanded sidebar")
 evaluate("document.querySelector('#sidebarToggle').click(); true")
 await_(sidebar,"synthetic sidebar marker")
 force_stop();reset_schedule();mode="native-too-old";launch()
 await_(lambda:"native-too-old" in seen and prefs().get("lastCheck",0)>0,"signed incompatible native minimum rejected")
 assert prefs().get("current")=="fixture-base" and not prefs().get("provisional"),prefs()
 force_stop();reset_schedule();mode="good";launch()
 await_(lambda:prefs().get("provisional")=="fixture-good","valid signature/digest staged")
 await_(ready,"running old UI")
 assert marker()=="ABSENT","asset switch occurred before restart"
 assert sidebar()
 force_stop();launch()
 await_(lambda:prefs().get("current")=="fixture-good" and not prefs().get("provisional"),"healthy provisional activation")
 await_(lambda:ready() and marker()=="VERIFIED-FIXTURE-2" and sidebar(),"valid activated slot and sidebar")
 # Corrupt only a disposable cached object, not the current copied slot.
 force_stop()
 cached=next(x["sha256"] for x in json.loads((lab/"good.json").read_text())["files"] if x["path"]=="index.html")
 adb("shell",f"run-as {pkg} sh -c 'cat > files/sur/objects/{cached}'",data=b"bad")
 assert adb("shell","run-as",pkg,"cat","files/sur/objects/"+cached)==b"bad","fixture cache tamper failed"
 seen.clear();reset_schedule();mode="cache-repair";launch()
 await_(lambda:prefs().get("provisional")=="fixture-cache-repair","invalid cached object repaired and signed successor staged")
 assert "/objects/"+cached in seen
 assert marker()=="VERIFIED-FIXTURE-2"
 force_stop();launch()
 await_(lambda:prefs().get("current")=="fixture-cache-repair" and not prefs().get("provisional"),"repaired successor activation")
 await_(lambda:ready() and marker()=="VERIFIED-FIXTURE-3" and sidebar(),"repaired content and sidebar")
 force_stop();reset_schedule();mode="badhealth";launch()
 await_(lambda:prefs().get("provisional")=="fixture-badhealth","signed unhealthy content staged")
 assert marker()=="VERIFIED-FIXTURE-3","next boot atomicity broken"
 force_stop();launch()
 await_(lambda:"fixture-badhealth" in prefs().get("quarantine",[]) and prefs().get("current")=="fixture-cache-repair" and not prefs().get("provisional"),"unhealthy auto rollback")
 await_(lambda:ready() and marker()=="VERIFIED-FIXTURE-3" and sidebar(),"rolled-back working content and local preference")
 assert installtime()==stamp
 print("PASS: disposable P-256 fixture rejected tampered signature and incompatible signed native minimum, repaired corrupt cache, staged signed payload without mid-boot mixing, activated next launch, rolled back unhealthy payload, preserved sidebar and same APK install timestamp.")
finally:
 adb("forward","--remove","tcp:19222",check=False)
 adb("reverse","--remove","tcp:18443",check=False)
 server.shutdown()
