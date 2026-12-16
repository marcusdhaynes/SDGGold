const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
test("import, load-into-tree and exam submit never depend on window.confirm",()=>{
 const studio=fs.readFileSync("course-studio.js","utf8");
 const app=fs.readFileSync("app.js","utf8");
 assert.ok(!studio.includes('confirm("Replace the previously imported'));
 assert.ok(!studio.includes('confirm("Load "'));
 assert.ok(!app.includes('confirm("Some questions are unanswered'));
 assert.ok(app.includes("Submit anyway?"));
});
