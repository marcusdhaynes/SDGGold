#!/usr/bin/env bash
set -euo pipefail
PKG=com.somniel.sdggold.android
APK=sur/dist/android/SDGGold-sur-v0.1.0-android.apk
test -s "$APK"; test -s /tmp/sdg-previous.apk
adb wait-for-device
adb shell settings put system accelerometer_rotation 0
adb shell settings put system user_rotation 1
adb shell wm size 1280x800
adb shell wm density 160
launch() { adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 >/dev/null; }
toggle_info() {
  local i
  for i in $(seq 1 15); do
    adb shell uiautomator dump /sdcard/sdg-ui.xml >/dev/null 2>&1 || true
    adb pull /sdcard/sdg-ui.xml /tmp/sdg-ui.xml >/dev/null 2>&1 || true
    if python3 - <<'PY'
import re,sys,xml.etree.ElementTree as E
try:
 for n in E.parse('/tmp/sdg-ui.xml').iter('node'):
  label=n.attrib.get('content-desc') or n.attrib.get('text')
  if label in ('Collapse sidebar','Expand sidebar'):
   x1,y1,x2,y2=map(int,re.findall(r'\d+',n.attrib['bounds']))
   assert x2>x1 and y2>y1
   print(label.replace(' ','_'),(x1+x2)//2,(y1+y2)//2)
   sys.exit(0)
except (OSError,E.ParseError,AssertionError): pass
sys.exit(1)
PY
    then return 0; fi
    sleep 2
  done
  echo "No visible sidebar toggle after launch" >&2
  return 1
}
adb uninstall "$PKG" >/dev/null 2>&1 || true
adb install "$APK"
launch
toggle_info
adb shell pidof "$PKG"
adb shell input swipe 630 380 810 380 400
adb shell pidof "$PKG"
adb uninstall "$PKG"
adb install /tmp/sdg-previous.apk
launch
read -r before x y <<< "$(toggle_info)"
adb shell input tap "$x" "$y"
sleep 2
read -r marker _ _ <<< "$(toggle_info)"
test "$before" != "$marker"
adb shell am force-stop "$PKG"
launch
read -r persisted _ _ <<< "$(toggle_info)"
test "$marker" = "$persisted"
old_install=$(adb shell dumpsys package "$PKG" | grep -m1 firstInstallTime | tr -d '\r')
adb install -r "$APK"
new_install=$(adb shell dumpsys package "$PKG" | grep -m1 firstInstallTime | tr -d '\r')
test -n "$old_install"; test "$old_install" = "$new_install"
launch
read -r after _ _ <<< "$(toggle_info)"
test "$after" = "$marker"
adb shell pidof "$PKG"
echo "PASS: fresh install, launch, swipe, signed in-place upgrade, unchanged install time, persistent UI sidebar preference"
