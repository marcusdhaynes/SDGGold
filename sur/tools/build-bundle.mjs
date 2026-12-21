#!/usr/bin/env node
// Universal bundle builder: ONE schema-2 bundle for ALL containers.
// Usage (CI, clean checkout): node build-bundle.mjs --src . --out dist/sur \
//   --version 1.2.3 --build 42 --created 2026-12-21T00:00:00Z \
//   --blob-base https://marcusdhaynes.github.io/SDGGold/sur/objects/ [--previous dist/sur/stable.json]
// Explicit allowlist only (SW shell list + tts.js). Private course packages
// (any *c715* path, case-insensitive) are HARD-REJECTED. sw.js excluded.
// Writes objects/<sha256> (raw; gzip is HTTP transport) + stable.json LAST.
// Signing: only if SUR_PRIVATE_KEY_PATH is set (see sign.mjs); else stable.unsigned.json.
import fs from 'node:fs';import path from 'node:path';import zlib from 'node:zlib';
import {buildManifest,validate} from '../shared/sur.mjs';
import {signFromEnv} from './sign.mjs';
const a={};for(let i=2;i<process.argv.length;i+=2)a[process.argv[i].replace(/^--/,'')]=process.argv[i+1];
const ALLOW=["index.html", "styles.css", "graph-tracks.css", "graph-layout.js", "layout-controls.css", "tree-gestures.js", "architect.css", "settings.css", "app.js", "study-engine.js", "progress-sync.js", "somniel-login.js", "course-package.js", "architect-store.js", "course-cloud.js", "studio-copy-kit.js", "course-studio.js", "settings-reference.js", "settings-ui.js", "settings-panel.html", "architect-panel.html", "CHATGPT_COURSE_TEMPLATE.md", "EXAMPLE_COMPLETE_COURSE.json", "EXAMPLE_BATCH_B001.jsonl", "EXAMPLE_BATCH_B002.jsonl", "EXAMPLE_BATCH_B003.jsonl", "COURSE_PACKAGE_SCHEMA.json", "icon.svg", "manifest.webmanifest", "tts.js"];
for(const f of ALLOW){if(/c715/i.test(f))throw Error('private C715 package must never be bundled: '+f);
 if(!fs.existsSync(path.join(a.src,f)))throw Error('allowlisted bundle file missing: '+f)}
const files=ALLOW.map(p=>({path:p,kind:/^(EXAMPLE_|COURSE_PACKAGE_SCHEMA|CHATGPT_COURSE_TEMPLATE)/.test(p)?'content':'interface',data:fs.readFileSync(path.join(a.src,p))}));
if(files.some(f=>/c715/i.test(f.path)||f.path==='sw.js'))throw Error('C715/sw.js must never be bundled');
const {manifest,objects}=buildManifest({appId:'sdggold',files,version:a.version,buildNumber:+a.build,
 createdAt:a.created,blobBaseUrl:a['blob-base'],entrypoint:'index.html',
 health:{timeoutMs:8000,requiredChecks:['booted','sdggold-state']}});
fs.mkdirSync(path.join(a.out,'objects'),{recursive:true});
for(const[s,d]of objects)fs.writeFileSync(path.join(a.out,'objects',s),d);
// Bundled stamp for containers built from this exact tree (prevents first-check redownload)
fs.writeFileSync(path.join(a.out,'bundled-release.json'),JSON.stringify({releaseId:manifest.releaseId,buildNumber:manifest.buildNumber},null,2));
const prev=a.previous&&fs.existsSync(a.previous)?JSON.parse(fs.readFileSync(a.previous,'utf8')):null;
const signed=signFromEnv(manifest,prev);
if(signed){const v=validate(signed);if(!v.ok)throw Error(v.errors.join(';'));
 fs.writeFileSync(path.join(a.out,'stable.json'),JSON.stringify(signed));console.log('signed',manifest.releaseId)}
else{fs.writeFileSync(path.join(a.out,'stable.unsigned.json'),JSON.stringify(manifest,null,2));
 console.log('UNSIGNED (no SUR_PRIVATE_KEY_PATH)',manifest.releaseId)}
console.log(JSON.stringify({files:files.length,raw:manifest.totalSizeBytes,
 gzipSum:files.reduce((s,f)=>s+zlib.gzipSync(f.data).length,0),releaseId:manifest.releaseId}));
