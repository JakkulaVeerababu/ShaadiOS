import { applyEdit, recount } from "./browserDomain";
import { canProtect, groupName, groupsOf } from "./logic";
export { canProtect } from "./logic";
import type { Command, EventView, Guest, Proposal, Remedy, Table } from "./types";

export type Failure = "heater" | "wheelchair" | "closure";
export type Scenario = "arrival" | "promise" | "separate" | "cancellation" | "walkin" |
  "capacity" | "twoHeaters" | "open" | "scale" | Failure;
export type Options = {
  kind:Scenario; table:string; other:string; party:string; first:string; second:string;
  count:number; size:400|500|1000; includePending:boolean;
};
export const scenarios:Record<Scenario,string>={
  arrival:"Late RSVPs", heater:"Heater failure", twoHeaters:"Two heaters fail", closure:"Table closed",
  capacity:"Fewer seats", wheelchair:"Wheelchair space lost", walkin:"Accessible walk-in",
  cancellation:"Cancellations", separate:"Guests must sit apart", promise:"Protect a table",
  open:"Replan without promises", scale:"Larger wedding"
};

export function tablesFor(ev:EventView,kind:Scenario){
  return ev.tables.filter(t=>t.capacity>0 &&
    (!(kind==="heater" || kind==="twoHeaters") || t.warmth==="warm") &&
    (kind!=="wheelchair" || t.wheelchairSpaces>0));
}

// Record the last party in each reachable total. Iterating backwards ensures each
// party is included at most once, even for a wedding with 1,000 individual RSVPs.
function cancellationChoices(guests:Guest[],limit:number){
  const steps=new Map<number,{id:string;previous:number}>();
  let smallest=Infinity;
  for(const [id,gs] of groupsOf(guests)){
    if(gs.some(g=>!g.table || !g.confirmed))continue;
    smallest=Math.min(smallest,gs.length);
    for(let n=limit;n>=gs.length;n--){
      const previous=n-gs.length;
      if(!steps.has(n) && (!previous || steps.has(previous)))steps.set(n,{id,previous});
    }
    if(steps.has(limit))break;
  }
  return {steps,defaultCount:steps.size ? Math.max(...steps.keys()) : Number.isFinite(smallest) ? smallest : 1};
}

export function optionsFor(ev:EventView,kind:Scenario,protect?:string|null):Options{
  const tables=tablesFor(ev,kind);
  const groups=[...groupsOf(ev.guests)];
  const party=groups.find(([,gs])=>kind==="promise"?canProtect(gs):gs.some(g=>!g.confirmed));
  const eligible=ev.guests.filter(g=>g.confirmed);
  const first=eligible.find(g=>!g.locked)??eligible[0];
  const available=(g:Guest)=>g.groupId!==first.groupId &&
    !(g.locked && first.locked && g.table===first.table) &&
    !ev.separatePairs?.some(pair=>pair.includes(first.id) && pair.includes(g.id));
  const second=eligible.find(g=>g.table===first.table && available(g))??eligible.find(available);
  return {kind,table:tables[0]?.id??"",other:tables[1]?.id??"",party:protect??party?.[0]??"",
    first:first?.id??"",second:second?.id??"",count:kind==="cancellation"?cancellationChoices(ev.guests,12).defaultCount:1,size:500,
    includePending:!protect && (kind==="open" || kind==="promise" || kind==="cancellation")};
}

// The first three tables have eight vacancies spread across them. The remaining
// tables repeat several party-size patterns, independently of the live wedding.
export function generatedWedding(size:400|500|1000):EventView{
  const tables:Table[]=[], guests:Guest[]=[];
  const add=(table:string|null,groupId:string,count:number,needsWarmth=false,needsWheelchair=false)=>{
    for(let j=0;j<count;j++){
      const id="G"+String(guests.length+1).padStart(4,"0");
      guests.push({id,label:"Guest "+id,groupId,confirmed:true,table,locked:false,
        needsWarmth:needsWarmth && j===0,needsWheelchair:needsWheelchair && j===0,prefersWarmth:false});
    }
  };
  const patterns=[[4,3,2,1],[5,5],[4,4,2],[6,4],[3,3,2,2]];
  for(let i=0;i<size/10;i++){
    const id="T"+String(i+1).padStart(3,"0");
    const warmth=i%10<2?"warm":i%3?"sheltered":"draughty";
    tables.push({id,x:i%10,y:Math.floor(i/10),capacity:10,warmth,wheelchairSpaces:i%8===0?1:0});
    if(!i){add(id,"GRANDPARENTS",2,true);add(id,"COUSINS",4);}
    else if(i===1){add(id,"HOSTS",6);add(id,"FRIENDS",2);}
    else if(i===2)add(id,"NEIGHBOURS",8);
    else patterns[i%patterns.length].forEach((n,j)=>add(id,id+"-"+j,n,j===0 && warmth==="warm",j===0 && i%8===0));
  }
  add(null,"ARRIVALS",8,true,true);
  return recount({eventId:"sample-"+size,name:"Generated reception",tables,guests,revision:1,
    approvedRevision:null,lastApprovalId:null,separatePairs:[["G0001","G0007"],["G0015","G0023"]],
    separationCount:2,waitingIds:[],counts:{confirmed:0,assigned:0,locked:0,places:0,pending:0,waiting:0}});
}

export function failureCommand(kind:Failure,t:Table):Command{
  if(kind==="heater")return {type:"updateTable",tableId:t.id,warmth:"sheltered"};
  if(kind==="wheelchair")return {type:"updateTable",tableId:t.id,wheelchairSpaces:0};
  return {type:"updateTable",tableId:t.id,capacity:0,wheelchairSpaces:0};
}

export function simulate(source:EventView,o:Options){
  let ev=structuredClone(source);
  const title=scenarios[o.kind];
  const edit=(cmd:Command)=>{ev=applyEdit(ev,cmd);};
  const t=tablesFor(ev,o.kind).find(t=>t.id===o.table);
  const pending=ev.guests.filter(g=>!g.confirmed).length;
  let detail="";
  if(o.includePending && o.kind!=="scale"){
    ev.guests.forEach(g=>{g.confirmed=true;});
    recount(ev);
  }
  switch(o.kind){
    case "scale":
      ev=generatedWedding(o.size);
      detail=o.size+" fictional guests, eight late arrivals, no locked tables.";
      break;
    case "open":
      ev.guests.forEach(g=>{g.locked=false;});
      detail="Every party can move. All other seating requirements still apply.";
      break;
    case "walkin":
      edit({type:"addGuest",label:"Walk-in guest",newGroupName:"At the entrance",needsWheelchair:true,needsWarmth:true});
      detail="One extra guest needs warmth and a wheelchair place.";
      break;
    case "promise": case "arrival": {
      const gs=ev.guests.filter(g=>g.groupId===o.party);
      if(o.kind==="promise"){
        if(!canProtect(gs)) throw Error("Choose an unlocked party seated together.");
        edit({type:"lockGroup",groupId:o.party});
        detail=groupName(o.party,ev.groupNames)+" stay at "+gs[0].table+".";
      }else{
        const n=gs.filter(g=>!g.confirmed).length;
        if(!n)throw Error("There are no more pending guests in this party.");
        edit({type:"confirmGroup",groupId:o.party});
        detail=groupName(o.party,ev.groupNames)+" · "+n+" additional "+(n===1?"guest":"guests")+".";
      }
      break;
    }
    case "separate":
      if(!ev.guests.some(g=>g.id===o.first && g.confirmed)||!ev.guests.some(g=>g.id===o.second && g.confirmed))
        throw Error("Choose two confirmed guests from different parties.");
      edit({type:"addSeparation",guestIds:[o.first,o.second]});
      detail=ev.guests.filter(g=>g.id===o.first || g.id===o.second).map(g=>g.label+" ("+g.id+")").join(" and ")+" must sit apart.";
      break;
    case "cancellation": {
      if(!Number.isInteger(o.count)||o.count<1||o.count>source.counts.assigned)throw Error("Choose a valid number of seated guests.");
      const {steps}=cancellationChoices(source.guests,o.count);
      if(!steps.has(o.count))throw Error("No combination of whole seated parties matches that count. Try a different number.");
      const ids:string[]=[];
      for(let n=o.count;n>0;){
        const step=steps.get(n)!;
        ids.push(step.id);
        n=step.previous;
      }
      ids.reverse();
      const removed=new Set(ids);
      ev.guests.forEach(g=>{if(removed.has(g.groupId)){g.table=null;g.confirmed=false;g.locked=false;}});
      detail=o.count+(o.count===1?" cancellation":" cancellations")+" across "+ids.length+(ids.length===1?" party":" parties")+" · "+
        ids.slice(0,4).map(id=>groupName(id,source.groupNames)).join(", ")+(ids.length>4?" and others.":".");
      break;
    }
    default:
      if(!t)throw Error("No matching table is available in this chart.");
      if(o.kind==="capacity"){
        if(!Number.isInteger(o.count)||o.count<1||o.count>t.capacity)throw Error("Check the number of places to remove.");
        const capacity=t.capacity-o.count;
        edit({type:"updateTable",tableId:t.id,capacity,wheelchairSpaces:Math.min(capacity,t.wheelchairSpaces)});
        detail=t.id+" · "+t.capacity+" → "+capacity+" usable places.";
      }else if(o.kind==="twoHeaters"){
        const other=tablesFor(ev,"heater").find(x=>x.id===o.other && x.id!==t.id);
        if(!other)throw Error("Select two different heated tables.");
        edit(failureCommand("heater",t));edit(failureCommand("heater",other));
        detail=t.id+" and "+other.id+" lose their heaters.";
      }else{
        edit(failureCommand(o.kind,t));detail=title+" at "+t.id+".";
      }
  }
  if(o.includePending && pending && o.kind!=="scale")detail+=" Includes all "+pending+" pending RSVPs.";
  return {title,detail,ev:recount(ev)};
}

export function testRemedy(ev:EventView,r:Remedy){
  if(r.kind==="splitGroup" && r.parts)
    return applyEdit(ev,{type:"splitGroup",groupId:r.groupId,parts:r.parts,consentConfirmed:true});
  if(r.kind==="unlockGroups")
    return (r.groupIds??[r.groupId]).reduce((e,groupId)=>applyEdit(e,{type:"unlockGroup",groupId}),ev);
  throw Error("This alternative is unavailable.");
}

export type Result = {title:string;detail:string;ev:EventView;plan:Proposal};
export type Risk = {id:string; affected:number; status:Proposal["status"]; moves?:number; first?:number};
export function affectedAt(ev:EventView,t:Table,kind:Failure){
  return ev.guests.filter(g=>g.confirmed && g.table===t.id &&
    (kind==="closure" || (kind==="heater" ? g.needsWarmth : g.needsWheelchair))).length;
}
export function severity(r:Risk){
  return (r.status==="INFEASIBLE"?3e6:r.moves==null?2e6:0)+r.affected*1001+(r.moves??0);
}
export function outcome(status:Proposal["status"]){
  return {OPTIMAL:"Proven minimum",FEASIBLE:"Valid plan",UNKNOWN:"Time limit",INFEASIBLE:"No valid plan",MODEL_INVALID:"Check failed"}[status];
}
