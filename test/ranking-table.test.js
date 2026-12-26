const {test}=require('node:test')
const assert=require('node:assert/strict')
const {renderRankingTable}=require('open-race-record/viewer')
test('rankings display supplied ties, escape names and reserve flags for archives',()=>{
  const rows=Object.freeze([{rank:2,name:'<A>',rating:2010},{rank:2,name:'B',rating:2010}])
  let flags=0
  const cols=[{k:'rank',label:'#'},{k:'name',label:'Name',flag:()=>{flags++;return '<i></i>'}},
    {k:'rating',label:'Rating',sort:r=>-r.rating}]
  for(const siteKind of [undefined,'club','archive']){
    const html=renderRankingTable(cols,rows,'rank',true,{siteKind})
    assert.equal((html.match(/>2<\/td>/g)||[]).length,2)
    assert.equal((html.match(/>2010<\/td>/g)||[]).length,2)
    assert.match(html,/&lt;A&gt;/)
    assert.doesNotMatch(html,/<A>/)
    assert.equal(flags,siteKind==='archive'?2:0)
    assert.equal(html.includes('<i></i>'),siteKind==='archive')
  }
})
