/* SDGGold convergent tree layout: Civilization-style. Tracks start spread
   apart on the left and merge progressively toward the center as tiers
   advance, until only the final mastery node remains. Pure geometry;
   never alters learning dependencies. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.SDGGraphLayout=api})(typeof globalThis!=="undefined"?globalThis:this,function(){
"use strict";
const NODE_W=235,NODE_H=79,COLUMN=304,ROW=104,MAX_ROWS=6;
const COLORS=["#368fa9","#a67a43","#5c8b78","#916eaf","#c27c66","#6484a5","#a68d54","#729395"];
function layout(course){
 const nodes=course?.nodes||[];
 const rawTracks=Array.isArray(course.tracks)&&course.tracks.length?course.tracks.map(t=>({id:t.id,title:t.title})):null;
 const tracks=rawTracks||[...new Set(nodes.map(n=>n.subject||"General"))].map(s=>({id:s,title:s}));
 const trackIds=new Set(tracks.map(t=>t.id)),masteryId=course?.course?.mastery_node_id||null;
 const terminalIds=new Set(nodes.flatMap(n=>n.prerequisites||[]));
 const isMastery=n=>n.id===masteryId||(masteryId==null&&n.kind==="milestone"&&!terminalIds.has(n.id));
 const groupOf=n=>{
  if(isMastery(n))return "__mastery";
  if(rawTracks){const ids=(n.track_ids||[]).filter(id=>trackIds.has(id));return ids.length===1?ids[0]:"__shared";}
  return tracks.some(t=>t.id===(n.subject||"General"))?(n.subject||"General"):tracks[0]?.id||"General";
 };
 const groups=new Map();
 for(const n of nodes){const id=groupOf(n);if(id!=="__mastery"){if(!groups.has(id))groups.set(id,[]);groups.get(id).push(n)}}
 const ordered=[...(groups.has("__shared")?[{id:"__shared",title:"Shared foundations & cross-track concepts",shared:true}]:[]),...tracks.filter(t=>groups.has(t.id))];
 const tiers=[...new Set(nodes.map(n=>n.tier))].sort((a,b)=>a-b);
 const maxTier=Math.max(...tiers,0),finalNode=nodes.find(isMastery);
 const byTier=new Map(tiers.map(t=>[t,nodes.filter(n=>n.tier===t)]));
 /* Columns by tier; wrap a crowded tier into extra columns. */
 const tierX=new Map(),colOf=new Map();let x=58;
 for(const t of tiers){
  const count=byTier.get(t).length;
  const cols=Math.max(1,Math.ceil(count/24));
  tierX.set(t,x);
  byTier.get(t).forEach((n,i)=>colOf.set(n.id,Math.floor(i/24)));
  x+=cols*COLUMN+34;
 }
 const maxPerTier=Math.max(1,...tiers.map(t=>Math.min(24,byTier.get(t).length)));
 const height=Math.max(800,maxPerTier*ROW+260);
 const centerY=height/2;
 const trackIndex=new Map(ordered.map((g,i)=>[g.id,i]));
 const trackCenter=gid=>{
  if(gid==="__shared"||gid==="__mastery"||ordered.length<2)return centerY;
  const i=trackIndex.get(gid),spread=(ordered.length-1)*ROW*2.6;
  return centerY-spread/2+i*ROW*2.6;
 };
 /* Desired y: track center pulled toward the global center as the tier
    advances — tracks visibly merge, synthesis near center, final centered. */
 const desired=new Map();
 for(const n of nodes){
  if(isMastery(n)){desired.set(n.id,centerY);continue}
  const progress=maxTier?Math.pow(n.tier/maxTier,1.4):0;
  const pull=Math.min(0.88,progress*0.95);
  desired.set(n.id,trackCenter(groupOf(n))*(1-pull)+centerY*pull);
 }
 const dependents=new Map(nodes.map(n=>[n.id,[]]));
 for(const n of nodes)for(const p of n.prerequisites||[])if(dependents.has(p))dependents.get(p).push(n.id);
 const byId=new Map(nodes.map(n=>[n.id,n]));
 const yOf=new Map(desired);
 function resolveColumn(list){
  const sorted=list.slice().sort((a,b)=>yOf.get(a.id)-yOf.get(b.id)||a.title.localeCompare(b.title));
  for(let i=1;i<sorted.length;i++){
   const min=yOf.get(sorted[i-1].id)+ROW;
   if(yOf.get(sorted[i].id)<min)yOf.set(sorted[i].id,min);
  }
  for(let i=sorted.length-2;i>=0;i--){
   const max=yOf.get(sorted[i+1].id)-ROW;
   if(yOf.get(sorted[i].id)>max)yOf.set(sorted[i].id,max);
  }
  /* Recenter the column on its desired centroid so convergence reads. */
  if(sorted.length){
   const want=sorted.reduce((s,n)=>s+desired.get(n.id),0)/sorted.length;
   const got=sorted.reduce((s,n)=>s+yOf.get(n.id),0)/sorted.length;
   const shift=Math.max(-ROW,Math.min(ROW,want-got));
   for(const n of sorted)yOf.set(n.id,yOf.get(n.id)+shift);
  }
 }
 const columns=new Map();
 for(const n of nodes){
  const key=n.tier+":"+colOf.get(n.id);
  if(!columns.has(key))columns.set(key,[]);
  columns.get(key).push(n);
 }
 for(let pass=0;pass<6;pass++){
  for(const list of columns.values())resolveColumn(list);
  /* Barycenter: drift toward prerequisites and dependents so merging
     concepts sit between the things they join. */
  for(const n of nodes){
   if(isMastery(n))continue;
   const kin=[...(n.prerequisites||[]),...(dependents.get(n.id)||[])].filter(id=>yOf.has(id));
   if(!kin.length)continue;
   const avg=kin.reduce((s,id)=>s+yOf.get(id),0)/kin.length;
   yOf.set(n.id,yOf.get(n.id)*0.55+avg*0.25+desired.get(n.id)*0.2);
  }
 }
 for(const list of columns.values())resolveColumn(list);
 if(finalNode)yOf.set(finalNode.id,centerY);
 const pos=new Map();
 for(const n of nodes)pos.set(n.id,{x:tierX.get(n.tier)+COLUMN*colOf.get(n.id),y:yOf.get(n.id)-NODE_H/2,group:groupOf(n)});
 const minY=Math.min(...[...pos.values()].map(p=>p.y));
 const shiftY=minY<120?120-minY:0;
 if(shiftY)for(const p of pos.values())p.y+=shiftY;
 const bands=ordered.map((g,index)=>{
  const members=groups.get(g.id)||[];
  const ys=members.map(n=>pos.get(n.id).y);
  const top=ys.length?Math.min(...ys)-20:0,bottom=ys.length?Math.max(...ys)+NODE_H+20:0;
  return {id:g.id,title:g.title,top,height:bottom-top,bottom,
   color:g.shared?"#b69a61":COLORS[(index-(ordered[0]?.shared?1:0))%COLORS.length],
   count:members.length,shared:!!g.shared};
 });
 const width=Math.max(1200,x+60);
 const finalHeight=Math.max(height+2*shiftY,Math.max(...[...pos.values()].map(p=>p.y))+NODE_H+140);
 return {pos,bands,collectors:[],width,height:finalHeight,tiers,groupOf,nodes:pos.size,nodeWidth:NODE_W,nodeHeight:NODE_H};
}
function overlaps(result){const positions=[...result.pos.entries()],bad=[];
 for(let i=0;i<positions.length;i++)for(let j=i+1;j<positions.length;j++){
  const a=positions[i][1],b=positions[j][1];
  if(Math.abs(a.x-b.x)<NODE_W+6&&Math.abs(a.y-b.y)<NODE_H+6)bad.push([positions[i][0],positions[j][0]]);
 }return bad;
}
return {layout,overlaps,NODE_W,NODE_H,COLUMN,ROW,MAX_ROWS};
});
