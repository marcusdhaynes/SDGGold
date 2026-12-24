// Synthetic fixture only: no live URL requests, production pins or native wiring.
import { createHash, sign, verify } from 'node:crypto';
export const FEED='https://marcusdhaynes.github.io/SDGGold/sur-v2/stable.json';
const OBJECTS=FEED.replace('stable.json','objects/');
const maxManifest=8192,maxObject=512;
export const INTERVAL=6*60*60*1000;
const keyId='sdggold-sur-fixture-v2';
const hash=x=>createHash('sha256').update(x).digest('hex');
const canonical=o=>JSON.stringify(Object.fromEntries(Object.entries(o).sort(([a],[b])=>a.localeCompare(b,'en'))));
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).sort().join(',')===keys.sort().join(',');
const check=v=>{if(!v)throw new Error('Rejected')};
function parse(bytes,max){
 check(Buffer.isBuffer(bytes)&&bytes.length>0&&bytes.length<=max);
 const text=new TextDecoder('utf8',{fatal:true}).decode(bytes);
 const obj=JSON.parse(text);check(canonical(obj)===text);return obj;
}
export function encode(o){return Buffer.from(canonical(o))}
export function fixtureSigned(bytes,build,key){
 const body={appId:'sdggold',channel:'fixture',keyId,build,size:bytes.length,sha256:hash(bytes)};
 return encode({...body,signature:sign('sha256',encode(body),key).toString('base64')});
}
function manifest(bytes,key,floor){
 const obj=parse(bytes,maxManifest);
 check(exact(obj,['appId','channel','keyId','build','size','sha256','signature']));
 check(obj.appId==='sdggold'&&obj.channel==='fixture'&&obj.keyId===keyId);
 check(Number.isSafeInteger(obj.build)&&obj.build>floor&&Number.isSafeInteger(obj.size)&&obj.size>0&&obj.size<=maxObject&&/^[a-f0-9]{64}$/.test(obj.sha256));
 check(key.asymmetricKeyType==='ec'&&key.asymmetricKeyDetails.namedCurve==='prime256v1');
 const {signature,...body}=obj;
 check(typeof signature==='string'&&/^[A-Za-z0-9+/]{80,104}={0,2}$/.test(signature)&&Buffer.from(signature,'base64').toString('base64')===signature);
 check(verify('sha256',encode(body),key,Buffer.from(signature,'base64')));
 return obj;
}
function passive(bytes){
 const p=parse(bytes,maxObject);check(exact(p,['density','motion']));
 check(['system','compact','comfortable'].includes(p.density)&&['system','reduced'].includes(p.motion));
 return Object.freeze(p);
}
export class PassiveFixture {
 constructor({key,transport,state,clock}){Object.assign(this,{key,transport,state,clock});this.visible=false;this.generation=0}
 open(){this.visible=true;this.generation++}
 close(){this.visible=false;this.generation++;this.abort?.abort()}
 async poll(){
  if(!this.visible||this.running||this.state.pending)return 'idle';
  const now=this.clock();
  if(this.state.checked!==null&&(now<this.state.checked||now-this.state.checked<INTERVAL))return 'throttled';
  this.running=true;this.state.checked=now;const generation=this.generation;this.abort=new AbortController();
  const alive=()=>check(this.visible&&generation===this.generation&&!this.abort.signal.aborted);
  try{
   const res=await this.transport(FEED,{max:maxManifest,redirect:'error',etag:this.state.etag,signal:this.abort.signal});alive();
   check(res.url===FEED);
   if(res.status===304){check(this.state.etag!==null);return 'unchanged'}
   check(res.status===200);
   const m=manifest(res.bytes,this.key,this.state.floor);
   const url=OBJECTS+m.sha256;
   const obj=await this.transport(url,{max:maxObject,redirect:'error',signal:this.abort.signal});alive();
   check(obj.url===url&&obj.status===200&&obj.bytes.length===m.size&&hash(obj.bytes)===m.sha256);
   const value=passive(obj.bytes);alive();
   this.state.pending={build:m.build,value,etag:typeof res.etag==='string'&&/^"[A-Za-z0-9_-]{1,80}"$/.test(res.etag)?res.etag:null};
   return 'staged';
  }catch{return 'rejected'}finally{this.running=false;this.abort=null}
 }
 boot(healthy){
  if(!this.state.pending)return this.state.active;
  const p=this.state.pending;this.state.pending=null;
  if(!healthy)return this.state.active;
  this.state.floor=p.build;this.state.active=p.value;this.state.etag=p.etag;
  return this.state.active;
 }
}
