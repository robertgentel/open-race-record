// Produce portable JSON Schema for competition profiles. No executable scoring rules.
"use strict";
const fs=require("node:fs");
const file=__dirname+"/../schema/competition.schema.json";
const {latest}=require("../lib/version-numbers.js");
const obj=(properties,required=Object.keys(properties))=>({type:"object",required,properties,additionalProperties:false});
const list=(items,minItems=0)=>({type:"array",items,minItems});
const one=(...values)=>({enum:values});
const any=(...schemas)=>({oneOf:schemas});
const ref=name=>({$ref:"#/$defs/"+name});
const id=ref("id"), person=ref("ref"), text={type:"string",pattern:"\\S"}, bool={type:"boolean"};
const nat=ref("nat"), pos=ref("pos"), time={type:"number",exclusiveMinimum:0};
const ids=(min=1,items=id)=>({...list(items,min),uniqueItems:true});
const order=ids(), refs=ids(0,person);
const defs={
  id:{type:"string",minLength:1,not:{pattern:"\\s"}},
  ref:{type:"string",pattern:"^[a-z0-9_-]+:[^\\s]+$"},
  nat:{type:"integer",minimum:0,maximum:Number.MAX_SAFE_INTEGER},
  pos:{type:"integer",minimum:1,maximum:Number.MAX_SAFE_INTEGER},
  lap:any(time,obj({time,valid:bool},["time"]),obj({time:{const:0},valid:{const:false}})),
  duration:{type:"number",minimum:0},
  fixed16:{...ids(16),maxItems:16},
  four:{...ids(4),maxItems:4},
  ranked:obj({ref:person,position:pos}),
  points:obj({participant:id,points:ref("duration"),position:pos,dropped:ids(0)},["participant","position","points"])
};
const profiles={};
function profile(name,parameters,input,expected){
  profiles[name+"-v1"]={parameters,input,expected};
}
const duration=ref("duration"), four=ref("four"), seed=ref("fixed16");
const counting=any(obj({mode:one("all")}),obj({mode:one("best"),count:pos}),
  obj({mode:one("half-plus-one"),cap:pos}),obj({mode:one("half-attendance"),minimum:pos}),
  obj({mode:one("drop-worst"),count:nat,keep_at_least_half:bool}),
  obj({mode:one("drop-fraction"),numerator:pos,denominator:pos,rounding:one("floor","ceil","round"),keep_at_least_half:bool}));
profile("field-points",obj({per_beaten:nat,participation:nat,podium:list(nat),fastest_bonus:nat,counting,
    tie:one("shared","countback-ten")}),
  obj({rounds:list(obj({id,order,excluded:ids(0),fastest:ids(0),no_award:text,weight:duration,must_count:bool},["id","order"]),1)}),
  obj({standings:list(ref("points")),keep:nat}));
profile("attendance-points",obj({cap:pos,best:pos},[]),
  obj({events:list(obj({id,size:pos,entries:list(ref("ranked"))}),1)}),
  obj({standings:list(obj({ref:person,position:pos,points:nat}))}));
profile("round-sum",obj({best:pos,tie:one("shared","last")}),
  obj({legs:list(obj({id,order}),1)}),obj({standings:list(ref("points"),1)}));
profile("win-series",any(obj({wins:pos,distance:pos,opening_win:{const:false}}),
  obj({wins:{const:2},distance:pos,opening_win:{const:true}})),
  obj({legs:list(obj({id,order,lap_counts:list(nat,1)}),1),eligible:obj({participant:id,reason:text})},["legs"]),
  obj({standings:list(ref("points"),1),voids:ids(0)}));
profile("carried-win",obj({wins:{type:"integer",minimum:2,maximum:Number.MAX_SAFE_INTEGER}}),
  obj({credit:obj({participant:id,heat:id}),legs:list(obj({id,order}),1)}),
  obj({standings:list(ref("points"),1),uncounted:ids(0)}));
profile("leg-points",obj({distance:pos,points:list(nat,1)}),
  obj({legs:list(obj({id,order,lap_counts:list(nat,1)}),1)}),
  obj({standings:list(ref("points"),1)}));
profile("lap-window",obj({laps:pos,mode:one("consecutive","best-in-run","best-in-session")}),
  obj({runs:list(obj({id,laps:list(ref("lap")),excluded:text},["id","laps"]))}),
  any(obj({status:one("no-mark")}),obj({mark:time,sources:list(obj({run:id,lap:pos}),1)})));
profile("layout-board",obj({layout:id,measure:id}),
  obj({events:list(obj({id,layout:id,measure:id,date:{type:"string",format:"date"},
    entries:list(any(obj({ref:person,mark:time,heat:id}),obj({ref:person,excluded:text})))}),1)}),
  obj({board:list(obj({ref:person,position:pos,mark:time,events:ids()}))}));
profile("rank-merge",obj({priority:ids(2)}),
  obj({boards:list(obj({id,entries:list(ref("ranked"),1)}),2)}),
  obj({order:ids(1,person)}));
profile("common-rounds",obj({minimum:pos}),
  obj({pilots:list(obj({id,rounds:ids(0)}),1)}),obj({count:nat,status:one("postpone","review")}));
profile("invitation",obj({minimum:pos,depth:pos,capacity:pos}),
  obj({prior:refs,events:list(obj({id,eligible_count:nat,order:refs})),board:list(ref("ranked"))}),
  obj({invited:refs,pending:refs,open:nat}));
const calls=obj({id,participant:id,scope:id,kind:one("qualifying","bracket","match"),continued:bool},
  ["id","participant","scope","kind"]);
calls.if={properties:{kind:one("qualifying")}};
calls.then={required:["continued"]};
calls.else={not:{required:["continued"]}};
profile("start-calls",obj({}),obj({calls:list(calls,1)}),
  obj({actions:list(one("warning","heat-dq","exclude-first-lap","no-penalty"),1)}));
profile("distance-finish",obj({distance:pos}),
  obj({entries:list(obj({participant:id,crossings:list(time)}),1)}),
  obj({winner:id,review:ids(0),finishes:list(obj({participant:id,lap_count:pos,total_time:time}))},["review","finishes"]));
profile("crossing-review",obj({}),obj({laps:list(ref("lap"),1),lap:pos,best:time},["laps","lap"]),
  obj({review:one("yes","no","unknown"),estimates:list(time),whole:list(time)}));
profile("double-elimination-16",obj({}),obj({seeds:seed,heats:{...list(four),maxItems:13},final:four},["seeds","heats"]),
  any(obj({next:pos,field:four}),obj({order:seed})));
profile("match-series",obj({points:{...list(nat,16),maxItems:16}}),
  obj({seeds:seed,matches:{...list(obj({heats:{...list(four,4),maxItems:4},final:four,
    times:{...list(obj({participant:id,lap_count:nat,total_time:duration}),12),maxItems:12}}),3),maxItems:3},race_off:ids(2)},["seeds","matches"]),
  obj({qualified:ids(),race_off:ids(0),open:nat}));
// Stage calculations for selection, heat orders and multi-event formats.
const participant=id,position=pos,lap_count=nat,total_time=time;
const rankedPerson=obj({participant,position});
const standings=list(rankedPerson,1);
const byPoints=list(obj({participant,position,points:nat}),1);
const finish=obj({participant,lap_count,total_time});
const timing=obj({lap_count,total_time});
const countOrder=ids(0);
profile("qualifying-cut",any(
    obj({mode:one("flight"),laps:pos,compare_runs:pos}),
    obj({mode:one("average"),laps:pos,compare_extra:bool})),
  obj({places:pos,pilots:list(obj({id,runs:list(obj({id,laps:list(time)}))}),1)}),
  obj({standings,qualified:countOrder,pending:countOrder,open:nat}));
profile("heat-order",obj({distance:pos,unfinished:one("time","progress"),tie:one("shared","qualifying","cut")}),
  obj({entries:list(any(finish,obj({participant,lap_count,gate:nat,progress:pos},["participant","lap_count","gate"]),
    obj({participant,lap_count:{const:0}}),obj({participant,dq:text})),1),qualifying:order,places:pos},["entries"]),
  obj({standings}));
profile("final-series",obj({wins:pos,tie:one("last","qualifying-mark","shared")}),
  obj({legs:list(obj({id,order}),1),qualifying:list(obj({participant,mark:time}),1)},["legs"]),
  obj({standings:byPoints}));
const roundResult=any(obj({position,timing},["position"]),obj({penalty:nat,reason:text}),{type:"null"});
profile("round-points",obj({count_by_rounds:list(nat,1),first:one(0,1),
    tie:one("fastest-counted","in-score-order"),second_score:bool,sit_out:bool}),
  obj({rounds:order,pilots:list(obj({id,results:list(roundResult,1),counted:order},["id","results"]),1)}),
  any(obj({standings:byPoints,pending:ids(0)}),obj({status:one("void")})));
profile("group-points",obj({points:list(nat,1),dnf:nat,dns:nat,dq:nat,
    direction:one("high","low"),tie:one("wins-time","qualifying","shared")}),
  obj({heats:list(obj({id,entries:list(any(obj({participant,position,total_time},["participant","position"]),
    obj({participant,status:one("dnf","dns","dq")})),1)}),1),qualifying:order},["heats"]),
  obj({standings:byPoints}));
const member=obj({id,crossings:list(time)});
profile("race-clock",any(obj({mode:one("laps","elapsed","overtime"),duration:time}),
    obj({mode:one("target"),laps:pos})),
  obj({groups:list(obj({id,members:list(member,1)}),1)}),
  obj({standings:list(obj({participant,position,lap_count}),1),pending:ids(0)}));
profile("team-average",obj({laps:pos}),
  obj({teams:list(obj({id,members:list(obj({id,mark:any(time,{type:"null"}),laps:pos}),1)}),1)}),
  obj({standings:list(rankedPerson),incomplete:ids(0)}));
const bonus=obj({divisor:time,cap:nat});
profile("cup-awards",obj({base_cap:pos,bonus:list(bonus),min_origins:pos}),
  obj({entries:list(obj({ref:person,origin:id,position}),1)}),
  any(obj({awards:list(obj({ref:person,points:nat}),1)}),obj({status:one("ineligible")})));
profile("cup-standings",obj({best:pos,tie_places:nat}),
  obj({events:list(obj({id,group:id,size:pos,awards:list(obj({ref:person,points:nat}),1)},["id","group","awards"]),1)}),
  obj({standings:list(obj({ref:person,position,points:nat}),1)}));
const slot=any(obj({seed:pos}),obj({heat:id,position}));
profile("draw",obj({heats:list(obj({id,slots:list(slot,2)}),1)}),
  obj({seeds:ids(2),results:list(obj({id,order:ids(2)}))}),
  obj({ready:list(obj({id,field:ids(2)})),complete:bool}));
profile("team-places",obj({best:pos}),
  obj({teams:list(obj({id,members:list(rankedPerson,1)}),1)}),obj({standings:byPoints}));
profile("category-final",obj({min_origins:pos,places:pos,max_overlap:nat}),
  obj({overall:order,finalists:order,eligible:list(obj({participant,origin:id})),final:order},
    ["overall","finalists","eligible"]),
  obj({status:one("insufficient-origins","overall","ready","complete"),order:countOrder}));
profile("timed-run",obj({start:one("first-lap","holeshot","staggered"),duration:time,
    finish:one("hard-stop","finish-lap"),grace:duration},["start","duration","finish"]),
  obj({crossings:list(time,1)}),obj({lap_count,elapsed:duration,laps:list(time)}));
// Only the inline form includes the profile name alongside the parameters.
const repeat={profile:{const:"repeated-heats-v1"},rank:ids(1,one("wins","position-sum","last"))};
defs.repeatedHeats=any(
  {...obj({...repeat,until:obj({wins:pos}),max_heats:pos,opening_win:bool},["until","rank"]),
    if:{required:["opening_win"],properties:{opening_win:{const:true}}},
    then:{properties:{until:{properties:{wins:{minimum:2}}}}}},
  {...obj({...repeat,count:pos,best:pos},["count","rank"]),
    if:{required:["best"]},then:{properties:{rank:{contains:{const:"position-sum"}}}}});
defs.openingEligibility=any(obj({participant,reason:text}),{type:"null"});
profile("repeated-heats",{...ref("repeatedHeats"),not:{required:["profile"]}},
  obj({legs:list(obj({id,order:ids(2)}),1),eligible:ref("openingEligibility")},["legs"]),
  any(obj({status:one("complete"),counted:ids(),uncounted:ids(0),standings:list(rankedPerson,2)}),
      obj({status:one("pending"),counted:ids(),uncounted:{const:[]},standings:{const:[]}})));
const schema={
  $schema:"https://json-schema.org/draft/2020-12/schema",
  $id:"https://robertgentel.github.io/open-race-record/schema/"+latest+"/competition.schema.json",
  $comment:"Generated by tools/build-profiles.js",
  type:"object",required:["profile","parameters","tests"],
  properties:{profile:one(...Object.keys(profiles))},
  $defs:defs,
  allOf:Object.entries(profiles).map(([name,{parameters,input,expected}])=>({
    if:{properties:{profile:{const:name}}},
    then:{properties:{parameters,tests:{type:"array",items:{properties:{input,expected}}}}}
  }))
};
const data=JSON.stringify(schema,null,2)+"\n";
if(process.argv.includes("--check")){
  if(fs.readFileSync(file,"utf8")!==data) throw Error("Run node tools/build-profiles.js");
} else fs.writeFileSync(file,data);
