import { CpModel, CpSat, weightedSum, type BoolVar } from "cp-sat-wasm";
import { groupsOf, groupName, pairParts } from "./logic";
import { verify, buildMoves } from "./browserChecks";
import { applyEdit } from "./browserDomain";
import { localRepair, movementBound } from "./repairBounds";
import type { EventView, Proposal, Reason, Remedy } from "./types";

const messages={
  OPTIMAL:"Fewest possible changes found.",
  FEASIBLE:"Valid plan found. Fewer moves may be possible.",
  INFEASIBLE:"No plan meets all current requirements.",
  UNKNOWN:"Search ended without an answer.",
  MODEL_INVALID:"Calculation unavailable."
};

export async function solve(ev: EventView, budget=5):Promise<Proposal> {
  const started=performance.now();
  let hint: Proposal | undefined;
  if (budget >= 3 && ev.counts.assigned && ev.tables.length * groupsOf(ev.guests).size > 3500) {
    const near = localRepair(ev);
    if (near) {
      const attempt = await search(near, 0.6, performance.now());
      if (attempt.assignments && verify(ev, attempt.assignments).every(c=>c.ok)) hint=attempt;
    }
  }
  return search(ev, budget, started, hint);
}

// One integer weight larger than all warmth wishes makes the objective lexicographic.
async function search(ev: EventView, budget:number, started:number, hint?:Proposal):Promise<Proposal> {
  const elapsed=()=> (performance.now()-started)/1000;
  const base = (status:Proposal["status"]):Proposal=>({
    eventId:ev.eventId,baseRevision:ev.revision,proposalId:null,status,message:messages[status],seconds:elapsed(),
  });
  const people=ev.guests.filter(g=>g.confirmed);
  const groups=groupsOf(people);
  const withinBudget = hint ? movementBound(ev, groups, hint.moveCount!) : null;
  const map = new Map(people.map(g=>[g.id,g.groupId]));
  const free = new Map(ev.tables.map(t=>[t.id, {places:t.capacity, wheelchair:t.wheelchairSpaces}]));
  const fixed=new Map<string,string>();
  const apart = new Map<string,Set<string>>();
  for (const [a,b] of ev.separatePairs??[]){
    const x=map.get(a), y=map.get(b);
    if(!x || !y) continue;
    if (x===y) return base("INFEASIBLE");
    if(!apart.has(x)) apart.set(x,new Set());
    if(!apart.has(y)) apart.set(y,new Set());
    apart.get(x)!.add(y); apart.get(y)!.add(x);
  }
  for (const [id,party] of groups){
    const locks=party.filter(g=>g.locked);
    if(!locks.length) continue;
    const t=ev.tables.find(t=>t.id===locks[0].table);
    if(!t || locks.some(g=>g.table!==t.id) || (t.warmth!=="warm" && party.some(g=>g.needsWarmth)) ||
      [...apart.get(id)??[]].some(other=>fixed.get(other)===t.id)) return base("INFEASIBLE");
    fixed.set(id,t.id);
    const f=free.get(t.id)!;
    f.places-=party.length; f.wheelchair-=party.filter(g=>g.needsWheelchair).length;
    if(f.places<0 || f.wheelchair<0) return base("INFEASIBLE");
  }
  const model=new CpModel();
  const vars:BoolVar[]=[], costs:number[]=[];
  const entries = new Map<string,Map<string,BoolVar>>();
  const resources=new Map(ev.tables.map(t=>[t.id, {vars:[] as BoolVar[],chairs:[] as number[],wheel:[] as number[]}]));
  let movableGuests=0, constraints=0;
  for(const [id,party] of groups){
    if(fixed.has(id)) continue;
    movableGuests+=party.length;
    const wheel=party.filter(g=>g.needsWheelchair).length;
    const preferences=party.filter(g=>g.prefersWarmth&&!g.needsWarmth).length;
    const neighbors=[...apart.get(id)??[]];
    const choices=new Map<string,BoolVar>();
    for(const t of ev.tables){
      const f=free.get(t.id)!;
      if(party.length>f.places || wheel>f.wheelchair || neighbors.some(n=>fixed.get(n)===t.id) ||
        (t.warmth!=="warm" && party.some(g=>g.needsWarmth))) continue;
      if (withinBudget && !withinBudget(party,t)) continue;
      const x=model.newBoolVar();
      if(hint) model.addHint(x,hint.assignments![party[0].id]===t.id);
      choices.set(t.id,x);
      for(const n of neighbors){
        const previous=entries.get(n)?.get(t.id);
        if(previous){model.addAtMostOne([x,previous]);constraints++;}
      }
      vars.push(x);
      const moves=party.filter(g=>g.table && g.table!==t.id).length;
      costs.push(moves*(people.length+1)+(t.warmth!=="warm"?preferences:0));
      const r=resources.get(t.id)!;
      r.vars.push(x); r.chairs.push(party.length); r.wheel.push(wheel);
    }
    if (!choices.size) return base("INFEASIBLE");
    model.addExactlyOne(choices.values()); constraints++;
    entries.set(id,choices);
  }
  for(const [tid,r] of resources){
    if(!r.vars.length) continue;
    const f=free.get(tid)!;
    model.addLinearConstraint(weightedSum(r.vars,r.chairs),0,f.places);constraints++;
    if(r.wheel.some(Boolean)){
      model.addLinearConstraint(weightedSum(r.vars,r.wheel),0,f.wheelchair);constraints++;
    }
  }
  const chosen=new Map(fixed);
  let optimal=true;
  if(vars.length){
    model.minimize(weightedSum(vars,costs));
    const res=await CpSat.solve(model,{executor:"direct",numWorkers:1,maxTimeInSeconds:Math.max(.05,budget-elapsed()),randomSeed:7});
    // The WASM package returns enum names or numbers depending on the decoder.
    const status=res.statusName();
    if(status==="INFEASIBLE") return hint ? {...base("MODEL_INVALID"),diagnosticRef:"bounds-check"} : base("INFEASIBLE");
    if(status==="MODEL_INVALID") return base("MODEL_INVALID");
    if(!res.hasSolution && !hint) return base("UNKNOWN");
    optimal=res.hasSolution && status==="OPTIMAL";
    for(const [id,row] of entries) {
      if (!res.hasSolution) chosen.set(id,hint!.assignments![groups.get(id)![0].id]);
      else for(const [tid,x] of row) if(res.booleanValue(x)) chosen.set(id,tid);
    }
  }
  const assignments=Object.fromEntries(people.map(g=>[g.id,chosen.get(g.groupId)!]));
  const checks=verify(ev,assignments);
  if(!checks.every(c=>c.ok))return {...base("MODEL_INVALID"),diagnosticRef:"browser-check"};
  const moves=buildMoves(ev,assignments);
  const moved=people.filter(g=>g.table && g.table!==assignments[g.id]).length;
  if(moves.filter(m=>!m.firstAssignment).reduce((n,m)=>n+m.count,0)!==moved)
    return {...base("MODEL_INVALID"),diagnosticRef:"browser-check"};
  const firstAssignments=people.filter(g=>!g.table).length;
  const warm=new Set(ev.tables.filter(t=>t.warmth==="warm").map(t=>t.id));
  return {...base(optimal?"OPTIMAL":"FEASIBLE"),proposalId:"P-"+crypto.randomUUID(),assignments,
    provenMinimum:optimal,moveCount:moved,moves,
    changedTables:[...new Set(moves.flatMap(m=>m.from?[m.from,m.to]:[m.to]))],
    counts:{confirmed:people.length,previouslyAssigned:ev.counts.assigned, moved,
      unchanged:ev.counts.assigned-moved,firstAssignments,assignedAfter:people.length,waitingAfter:0},
    unmetPreferences:people.filter(g=>g.prefersWarmth && !warm.has(assignments[g.id])).length,
    evidence:{groups:groups.size,lockedGroups:fixed.size,movableGroups:entries.size,movableGuests,
      tables:ev.tables.length,decisions:vars.length,ruledOut:entries.size*ev.tables.length-vars.length,
      constraints,lowerBound:optimal?moved:null,workers:1,seconds:elapsed(),checks}};
}

export async function proposeInBrowser(ev:EventView) {
  const p=await solve(ev);
  if(p.status!=="INFEASIBLE")return p;
  const reasons:Reason[]=[], remedies:Remedy[]=[];
  const groups=groupsOf(ev.guests.filter(g=>g.confirmed));
  const name=(id:string)=>groupName(id,ev.groupNames);
  const fixed=new Map<string,string>();
  const free=new Map(ev.tables.map(t=>[t.id,{places:t.capacity,wheel:t.wheelchairSpaces}]));
  for (const [id,party] of groups) {
    const tid=party.find(g=>g.locked)?.table;
    if(!tid) continue;
    fixed.set(id,tid);
    const seats=free.get(tid)!;
    seats.places-=party.length;
    seats.wheel-=party.filter(g=>g.needsWheelchair).length;
  }
  const eligible=(id:string)=>ev.tables.filter(t=>{
    const gs=groups.get(id)!;
    const seats=free.get(t.id)!;
    return seats.places>=gs.length && seats.wheel>=gs.filter(g=>g.needsWheelchair).length &&
      (t.warmth==="warm"||!gs.some(g=>g.needsWarmth)) && !gs.some(g=>g.locked&&g.table!==t.id);
  });
  if(ev.counts.confirmed>ev.counts.places)reasons.push({kind:"capacity",
    message:"There are "+ev.counts.confirmed+" guests for "+ev.counts.places+" places. Open more places or check attendance."});
  const blocked=new Set<string>();
  for (const issue of ev.attention??[]){
    if(!issue.locked) continue;
    for(const id of issue.guestIds){
      const g=ev.guests.find(g=>g.id===id);
      if(g) blocked.add(g.groupId);
    }
    if(!issue.guestIds.length) for(const g of ev.guests)if(g.locked && g.table===issue.table)blocked.add(g.groupId);
    reasons.push({kind:issue.kind,message:issue.message});
  }
  // A split command covers the whole party, including members still awaiting an RSVP.
  // Never test a partial split or silently change someone's attendance.
  const pending=new Set(ev.guests.filter(g=>!g.confirmed).map(g=>g.groupId));
  const candidates=[...groups].filter(([id,gs])=>!pending.has(id) && gs.length>=3 && !gs.some(g=>g.locked));
  const forced=new Map<string,string[]>();
  for(const [gid] of groups){
    if(fixed.has(gid))continue;
    const tables=eligible(gid);
    if(tables.length===0) reasons.push({kind:"noTable",message:pending.has(gid)
      ? "No single table fits all "+groups.get(gid)!.length+" confirmed members of "+name(gid)+". Check available places or resolve the remaining RSVPs before splitting this party."
      : "No single table meets all the requirements for "+name(gid)+"."});
    if(tables.length!==1)continue;
    const id=tables[0].id;
    forced.set(id,[...forced.get(id)??[],gid]);
  }
  for(const [tid,gids] of forced){
    const required=gids.reduce((n,g)=>n+groups.get(g)!.length,0);
    const cap=free.get(tid)!.places;
    if(required>cap)reasons.push({kind:"forced",message:tid+" is the only table for "+gids.map(name).join(", ")+". They need "+required+" places but it has "+cap+" free after promises."});
  }
  if(ev.counts.confirmed<=ev.counts.places){
    const start=performance.now();
    for(const id of [...blocked].slice(0,3)){
      if(performance.now()-start>3000)break;
      const trial=await solve(applyEdit(ev,{type:"unlockGroup",groupId:id}),1);
      if(trial.proposalId)remedies.push({kind:"unlockGroups",groupId:id,groupIds:[id],movesIfApplied:trial.moveCount!,
        question:"Can "+name(id)+" move from "+groups.get(id)?.[0].table+"?",outcome:"A checked plan seats everyone after releasing this promise."});
    }
    candidates.sort((a,b)=>Number(!a[1][0].table)-Number(!b[1][0].table));
    for(const [id,gs] of candidates.slice(0,6)){
      if(remedies.length || performance.now()-start>3000)break;
      const parts=pairParts(gs.map(g=>g.id));
      const trial=await solve(applyEdit(ev,{type:"splitGroup",groupId:id,parts,consentConfirmed:true}),1);
      if(trial.proposalId)remedies.push({kind:"splitGroup",groupId:id,parts,movesIfApplied:trial.moveCount!,
        question:"Can "+name(id)+(gs.length%2 ? " sit in smaller groups?" : " sit in pairs?"),outcome:"A checked plan seats everyone if the party agrees to split."});
    }
  }
  if(!reasons.length)reasons.push({kind:"conflict",message:"No arrangement satisfies all current party sizes, promises and table requirements. Check the groups and available places."});
  return {...p,explanation:{reasons:reasons.slice(0,6),remedies}};
}
