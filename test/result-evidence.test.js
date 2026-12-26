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
  assert.match(note(),/\(inferred\): &lt;img&gt;/);
});
test("all supported languages have evidence labels",()=>{
  for(const lang of ["de","es","pt","it","nl","fr","ja","zh","zh-Hant","pl","ru","ko"]){
    const html=resultNotes({penalties:[{time_s:2,included:true}],inferred:{status:"ok"}},{evidenceLanguage:lang});
    assert.doesNotMatch(html,/Included in time|Inferred|undefined/,lang);
  }
});

test("a ruling is a full-width row, with one amount and the actual outcome",()=>{
  const html=table({status:"finished",inferred:{status:"The sheet lists a place."},
    penalties:[{time_s:2,effect:"+2 s",included:true,what:"Missed gate"},{effect:"warning"}]});
  assert.match(html,/<\/tr><tr class="orr-evidence-row"><td colspan="3">/);
  assert.equal(html.split("+2 s").length,2);
  assert.match(html,/Penalty · Warning/);
  assert.match(html,/Finished \(inferred\): The sheet lists a place/);
  assert.match(resultNotes({status:"dns",inferred:{status:"Absent"}}),/DNS \(inferred\): Absent/);
  assert.match(resultNotes({penalties:[{time_s:2,effect:"+2.00s: warning"}]}),/\+2 s · Warning/);
});

test("a penalty effect with its own label does not repeat the recorded amount", () => {
  const render = effect => resultNotes({penalties:[{time_s:2,effect}]});
  assert.match(render("Penalty +2 s"), /Penalty · \+2 s<\/span>/);
  assert.match(render("Penalty: +2 s; missed gate"), /Penalty · \+2 s · Missed gate/);
  assert.match(render("Penalty +3 s"), /Penalty · \+2 s · Penalty \+3 s/);
});

test("a matching time after the reason appears once, in either published text field", () => {
  for (const key of ["effect", "what"]) {
    const render = text => resultNotes({penalties:[{time_s:2,[key]:text}]});
    assert.match(render("Missed gate: +2 s"), /Penalty · \+2 s · Missed gate<\/span>/);
    assert.match(render("Missed gate (+2.00 seconds)"), /Penalty · \+2 s · Missed gate<\/span>/);
    assert.match(render("Missed gate: +12 s"), /Penalty · \+2 s · Missed gate: \+12 s<\/span>/);
  }
});
