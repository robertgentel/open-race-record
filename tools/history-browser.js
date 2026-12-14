// Offline reader. Share the package's bounded ZIP reader and hash checks.
// Like the JSON viewer, this does not include the full schema validator.
function showHistory(out,bundle,viewer) {
  const {history,record}=bundle;
  const revisions=history.revisions;
  const panel=document.createElement("section");
  panel.className="orr orr-history";
  const label=document.createElement("label");
  label.textContent="Revision ";
  const select=document.createElement("select");
  label.append(select);
  for (let i=revisions.length;i>=0;i--) {
    const r=revisions[i-1];
    const text=r ? i+" · "+r.action+" · "+r.by+" · "+r.at : "Original record";
    select.add(new Option(text+(i===revisions.length?" (current)":""),String(i)));
  }
  const detail=document.createElement("p"), body=document.createElement("div");
  panel.append(label,detail);
  out.replaceChildren(panel,body);
  // readHistory verified the chain at import. Apply only the changes
  // needed for this view and never mutate the imported snapshot.
  function snapshot(n) {
    const doc=structuredClone(record);
    for (let i=revisions.length-1;i>=n;i--) reverse(doc,revisions[i].changes);
    return doc;
  }
  async function render() {
    const n=Number(select.value);
    const r=revisions[n-1];
    const current=n===revisions.length ? record : snapshot(n);
    detail.textContent=r ? r.reason : "Before the first recorded edit";
    if (r?.target?.participant) {
      const {participant,session,heat,index,to}=r.target;
      const pilot=current.participants?.find(p=>p.id===participant);
      const lapList=doc=>doc.sessions?.find(s=>s.id===session)?.heats?.find(h=>h.id===heat)
        ?.entries?.find(e=>e.participant===participant)?.laps;
      const prior=structuredClone(current);
      reverse(prior,r.changes);
      const describe=(doc,count)=>lapList(doc)?.slice(index,index+count)
        .map(v=>v?.valid===false ? v.time+" (invalid)" : v?.time ?? v).join(" + ") || "—";
      const from=describe(prior,r.action==="insert"?0:r.action==="merge"?2:1);
      const dest=to ? "to "+to : describe(current,r.action==="split"?2:1);
      detail.textContent+=[session,heat,pilot?.callsign || pilot?.name || participant,"Lap "+(index+1),from+" → "+dest].map(s=>" · "+s).join("");
    }
    if (r?.undo) detail.textContent+=" · Undoes revision "+(1+revisions.findIndex(v=>v.id===r.undo));
    if (r?.source) detail.textContent+=" · "+r.source;
    const active=r?.target?.session;
    body.innerHTML=viewer.renderHTML(current,{openSession:active});
    viewer.enhance(body);
  }
  select.onchange=()=>render().catch(e=>{ body.replaceChildren(); detail.textContent=e.message; });
  return render();
}
