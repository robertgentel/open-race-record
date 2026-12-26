const {test} = require("node:test");
const assert = require("node:assert/strict");
const {renderTable,resultNotes} = require("open-race-record/viewer");
const table = (facts,kind="finish") => renderTable({kind,entries:[
  {participant:"a",position:1,total_time:60},
  {participant:"b",position:2,total_time:62,...facts}
]}, {participant:id=>({id,name:id})});

test("timing evidence coexists with total time and is absent otherwise",()=>{
  for(const kind of ["finish","heat"]){
    assert.doesNotMatch(table({},kind),/orr-evidence|To leader|To racer ahead/);
    const html=table({gap:{laps:1,time:2},interval:{time:0}},kind);
    for(const item of ["1:02.000","+1 lap","+2.000 s","+0.000 s","To racer ahead"])assert.ok(html.includes(item),kind+" "+item);
  }
});
test("penalties show only recorded inclusion and escape free text",()=>{
  const note=included=>resultNotes({penalties:[{time_s:2,included}],inferred:{status:"<img>"}});
  assert.match(note(true),/\+2 s · Included in time/);
  assert.match(note(false),/Not included in time/);
  assert.doesNotMatch(note(),/in time|<img>/);
  assert.match(note(),/Inferred — &lt;img&gt;/);
});
test("all supported languages have evidence labels",()=>{
  for(const lang of ["de","es","pt","it","nl","fr","ja","zh","zh-Hant","pl","ru","ko"]){
    const html=resultNotes({penalties:[{time_s:2,included:true}],inferred:{status:"ok"}},{evidenceLanguage:lang});
    assert.doesNotMatch(html,/Included in time|Inferred|undefined/,lang);
  }
});
