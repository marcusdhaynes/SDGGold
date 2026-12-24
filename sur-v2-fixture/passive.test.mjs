import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {PassiveFixture,FEED,INTERVAL,encode,fixtureSigned} from './passive.mjs';
const keys=()=>generateKeyPairSync('ec',{namedCurve:'prime256v1'});
const setup=()=>{
 const k=keys();let time=1,build=1,bytes=encode({density:'compact',motion:'reduced'}),mode='normal';let calls=[];
 const state={floor:0,active:{density:'system',motion:'system'},pending:null,etag:null,checked:null,local:{note:'synthetic local marker'}};
 const f=new PassiveFixture({key:k.publicKey,state,clock:()=>time,transport:async(url,opt)=>{
  calls.push({url,opt});
  if(mode==='close'){f.close()}
  if(url===FEED){
   if(mode==='304')return {url,status:304};
   let m=fixtureSigned(bytes,build,mode==='wrong-key'?keys().privateKey:k.privateKey);
   if(mode==='cross-app')m=Buffer.from(m.toString().replace('"sdggold"','"otherapp"'));
   return {url:mode==='redirect'?'https://other.invalid':url,status:200,bytes:m,etag:'"fixture1"'};
  }
  return {url,status:200,bytes:mode==='corrupt'?Buffer.from('bad'):bytes};
 }});
 f.open();
 return {f,state,calls,setMode:v=>mode=v,setTime:v=>time=v,setBuild:v=>build=v,setBytes:v=>bytes=v};
};
test('foreground stage, boot and preserved synthetic local data; persisted throttle',async()=>{
 const t=setup();assert.equal(await t.f.poll(),'staged');
 assert.equal(t.state.floor,0);assert.equal(t.calls.length,2);
 assert.equal(t.calls[0].opt.max,8192);assert.equal(t.calls[1].opt.max,512);
 assert.deepEqual(t.f.boot(true),{density:'compact',motion:'reduced'});
 assert.equal(t.state.floor,1);assert.equal(t.state.local.note,'synthetic local marker');
 t.f.close();assert.equal(await t.f.poll(),'idle');t.f.open();
 assert.equal(await t.f.poll(),'throttled');assert.equal(t.calls.length,2);
});
test('304 is only one bounded request with prior ETag',async()=>{
 const t=setup();await t.f.poll();t.f.boot(true);t.setTime(INTERVAL+1);t.setMode('304');
 assert.equal(await t.f.poll(),'unchanged');assert.equal(t.calls.length,3);
 assert.equal(t.calls[2].opt.etag,'"fixture1"');
});
test('unknown fields executable payload and arbitrary URLs fail closed',async()=>{
 for(const body of [{density:'compact',motion:'reduced',html:'<script>'},{density:'https://bad.invalid',motion:'reduced'},{density:'compact',motion:'javascript:'}]){
  const t=setup();t.setBytes(encode(body));assert.equal(await t.f.poll(),'rejected');assert.equal(t.state.pending,null);
 }
});
test('wrong key, cross-app, redirect, corrupt and replay reject',async()=>{
 for(const mode of ['wrong-key','cross-app','redirect','corrupt']){
  const t=setup();t.setMode(mode);assert.equal(await t.f.poll(),'rejected');assert.equal(t.state.floor,0);
 }
 const t=setup();await t.f.poll();t.f.boot(true);t.setTime(INTERVAL+1);
 assert.equal(await t.f.poll(),'rejected');assert.equal(t.state.floor,1);
});
test('close invalidates pending transfer; failure stays on prior active and local data',async()=>{
 const t=setup();t.setMode('close');assert.equal(await t.f.poll(),'rejected');assert.equal(t.calls.length,1);assert.equal(t.calls[0].opt.signal.aborted,true);assert.equal(t.state.pending,null);
 const u=setup();await u.f.poll();assert.deepEqual(u.f.boot(false),{density:'system',motion:'system'});assert.equal(u.state.floor,0);assert.equal(u.state.local.note,'synthetic local marker');
});
test('oversized and duplicate JSON reject',async()=>{
 for(const bytes of [Buffer.from('x'.repeat(513)),Buffer.from('{"density":"system","density":"compact","motion":"reduced"}')]){
  const t=setup();t.setBytes(bytes);assert.equal(await t.f.poll(),'rejected');assert.equal(t.state.pending,null);
 }
});
test('clock rollback is throttled and concurrent polls do not duplicate',async()=>{
 const t=setup();const p=t.f.poll();assert.equal(await t.f.poll(),'idle');await p;t.f.boot(true);t.setTime(0);assert.equal(await t.f.poll(),'throttled');assert.equal(t.calls.length,2);
});
