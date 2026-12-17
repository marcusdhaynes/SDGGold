"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const base=path.resolve(__dirname,"..");
const html=fs.readFileSync(path.join(base,"index.html"),"utf8");
const app=fs.readFileSync(path.join(base,"app.js"),"utf8");
const css=fs.readFileSync(path.join(base,"layout-controls.css"),"utf8");
test("tree viewport has no title/subtitle or old decorative header",()=>{
  assert.doesNotMatch(html,/class="canvas-header"/);
  assert.doesNotMatch(html,/id="courseSubtitle"/);
  assert.doesNotMatch(html,/>Learning Progression Tree</);
  assert.doesNotMatch(html,/A structured path to build your thinking and learning skills/);
  assert.doesNotMatch(app,/getElementById\("courseSubtitle"\)|\$\("courseSubtitle"\)/);
});
test("zoom buttons, percent display and fit button are present and wired (Marcus, Dec 17 2026: zoom is the biggest fix)",()=>{
  assert.match(html,/class="fitbtn" id="zoomFit"/);
  assert.match(html,/id="zoomOut"/);assert.match(html,/id="zoomIn"/);assert.match(html,/id="zoomPct"/);
  assert.match(app,/\$\("zoomIn"\)\?\.addEventListener/);
  assert.match(app,/\$\("zoomFit"\)\.addEventListener\("click",fitTree\)/);
});
test("wheel and pinch zoom remain active alongside visible zoom controls",()=>{
  assert.match(app,/window\.SDGTreeGestures\.attach\(\{viewport:\$\("viewport"\),graph:\$\("graph"\),onChange:/);
  assert.match(app,/function setZoom\(value,anchor\)/);
  assert.match(app,/function fitTree\(\)/);
  const gesture=fs.readFileSync(path.join(base,"tree-gestures.js"),"utf8");
  assert.match(gesture,/listen\(viewport,"wheel",wheel,\{passive:false\}\)/);
  assert.match(gesture,/zoomAt\(camera,camera\.z\*next\.distance\/pinch\.distance,pinch\.middle,next\.middle\)/);
  assert.match(gesture,/translate3d/);
  assert.doesNotMatch(gesture,/scrollLeft|scrollTop|spacer\.style/);
  assert.match(html,/id="settingsGear"/);
});
