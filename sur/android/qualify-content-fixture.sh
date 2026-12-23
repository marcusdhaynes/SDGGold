#!/usr/bin/env bash
set -euo pipefail
# Disposable fixture only; never use the production signing certificate or payload key.
ROOT=$(pwd)
LAB=$(mktemp -d "${RUNNER_TEMP:-/tmp}/sdg-sur-fixture.XXXXXX")
trap 'rm -rf "$LAB"' EXIT
export LAB ROOT
cp -a sur/android "$LAB/android"
bash sur/tools/stage-interface.sh . "$LAB/android/app/src/main/assets/www"
mkdir -p "$LAB/objects" "$LAB/android/app/src/main/res/raw" "$LAB/android/app/src/main/res/xml"
# Temporary laboratory TLS trust, restricted to emulator loopback. Never copied to main tree.
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=127.0.0.1 \
 -addext subjectAltName=IP:127.0.0.1 -keyout "$LAB/tls.key" -out "$LAB/tls.pem" >/dev/null 2>&1
cp "$LAB/tls.pem" "$LAB/android/app/src/main/res/raw/sur_fixture_ca.pem"
cat > "$LAB/android/app/src/main/res/xml/sur_fixture_network.xml" <<'XML'
<network-security-config>
 <base-config cleartextTrafficPermitted="false"/>
 <domain-config cleartextTrafficPermitted="false">
  <domain includeSubdomains="false">127.0.0.1</domain>
  <trust-anchors><certificates src="@raw/sur_fixture_ca"/></trust-anchors>
 </domain-config>
</network-security-config>
XML
node --input-type=module <<'JS'
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
import {buildManifest,sign,verify,KEY_ID} from './sur/shared/sur.mjs';
const lab=process.env.LAB,a=path.join(lab,'android/app/src/main/assets/www');
const {privateKey,publicKey}=crypto.generateKeyPairSync('ec',{namedCurve:'prime256v1'});
const pub=publicKey.export({type:'spki',format:'der'}).toString('base64');
function walk(dir,rel=''){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>{const n=rel?rel+'/'+e.name:e.name;return e.isDirectory()?walk(path.join(dir,e.name),n):[{path:n,data:fs.readFileSync(path.join(dir,e.name))}];});}
const base=walk(a);
function make(id,build,files){
 const {manifest,objects}=buildManifest({appId:'sdggold',releaseId:id,version:'1.0.'+build,buildNumber:build,files,
  createdAt:new Date().toISOString().replace(/\.\d+Z$/,'Z'),blobBaseUrl:'https://127.0.0.1:18443/objects/',
  entrypoint:'index.html',health:{timeoutMs:5000,requiredChecks:['booted','sdggold-state']}});
 const signed=sign(manifest,privateKey);if(!verify(signed,{[KEY_ID]:publicKey}))throw Error('fixture signature rejected');
 for(const[h,data]of objects)fs.writeFileSync(path.join(lab,'objects',h),data);
 return signed;
}
const good=make('fixture-good',2,[...base,{path:'sur-fixture-marker.txt',data:Buffer.from('VERIFIED-FIXTURE-2')}]);
const repaired=make('fixture-cache-repair',3,[...base,{path:'sur-fixture-marker.txt',data:Buffer.from('VERIFIED-FIXTURE-3')}]);
const bad=make('fixture-badhealth',4,[{path:'index.html',data:Buffer.from('<!doctype html><html><body>UNHEALTHY-FIXTURE-3</body></html>')}]);
fs.writeFileSync(path.join(lab,'good.json'),JSON.stringify(good));
fs.writeFileSync(path.join(lab,'cache-repair.json'),JSON.stringify(repaired));
const oldNative=sign({...good,releaseId:'fixture-native-too-old',minNativeVersion:'99.0.0'},privateKey);
fs.writeFileSync(path.join(lab,'native-too-old.json'),JSON.stringify(oldNative));fs.writeFileSync(path.join(lab,'badhealth.json'),JSON.stringify(bad));
fs.writeFileSync(path.join(lab,'invalid.json'),JSON.stringify({...good,version:'9.9.9'})); // signed bytes tampered
const updater=path.join(lab,'android/app/src/main/java/com/somniel/sdggold/SurUpdater.java');
let u=fs.readFileSync(updater,'utf8').replace(/static final String MANIFEST_URL = "[^"]+"/,'static final String MANIFEST_URL = "https://127.0.0.1:18443/stable.json"').replace(/static final String PUBLIC_KEY_B64 = "[^"]+"/,'static final String PUBLIC_KEY_B64 = "'+pub+'"');
if(!u.includes(pub)||!u.includes('127.0.0.1:18443'))throw Error('fixture-only trust rewrite failed');
fs.writeFileSync(updater,u);
const main=path.join(lab,'android/app/src/main/java/com/somniel/sdggold/MainActivity.java');
let m=fs.readFileSync(main,'utf8').replace('web=new WebView(this);','WebView.setWebContentsDebuggingEnabled(true); web=new WebView(this);');
if(!m.includes('setWebContentsDebuggingEnabled(true)'))throw Error('debug fixture hook absent');
fs.writeFileSync(main,m);
const grad=path.join(lab,'android/app/build.gradle');
let g=fs.readFileSync(grad,'utf8').replace("applicationId 'com.somniel.sdggold.android'","applicationId 'com.somniel.sdggold.android.fixture'");fs.writeFileSync(grad,g);
const xml=path.join(lab,'android/app/src/main/AndroidManifest.xml');
let mx=fs.readFileSync(xml,'utf8').replace('<application ','<application android:networkSecurityConfig="@xml/sur_fixture_network" ');fs.writeFileSync(xml,mx);
JS
printf 'sdk.dir=%s\n' "$ANDROID_HOME" > "$LAB/android/local.properties"
if [ ! -x /tmp/gradle-8.9/bin/gradle ]; then
 curl -fsSL -o "$LAB/gradle.zip" https://services.gradle.org/distributions/gradle-8.9-bin.zip
 unzip -q "$LAB/gradle.zip" -d /tmp
fi
export JAVA_HOME="${JAVA_HOME_17_X64:-$JAVA_HOME}"
export PATH="$JAVA_HOME/bin:/tmp/gradle-8.9/bin:$PATH"
gradle -p "$LAB/android" assembleDebug --no-daemon -PsurVersionCode=999999 -PbundledReleaseId=fixture-base -PbundledBuild=1
APK="$LAB/android/app/build/outputs/apk/debug/app-debug.apk"
test -s "$APK"
# Only the disposable debug fixture is installed and its own DB is accessed.
python3 sur/android/sur-fixture-test.py "$LAB" "$APK"
