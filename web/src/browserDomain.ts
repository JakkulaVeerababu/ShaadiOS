import type {Command, EventView, HistoryEntry} from "./types";
import {groupName, groupsOf} from "./logic";
import {attention} from "./browserChecks";

export function recount(ev: EventView) {
  const present = ev.guests.filter(g => g.confirmed);
  ev.waitingIds = present.filter(g => !g.table).map(g => g.id);
  ev.counts = {confirmed:present.length, assigned:present.length-ev.waitingIds.length,
    pending:ev.guests.length-present.length, waiting:ev.waitingIds.length,
    locked:present.filter(g => g.locked).length, places:ev.tables.reduce((n,t) => n+t.capacity,0)};
  ev.separationCount = ev.separatePairs?.length ?? 0;
  ev.storage = "This browser · OR-Tools WebAssembly";
  ev.attention = attention(ev);
  return ev;
}

export function logEdit(ev: EventView, kind:HistoryEntry["kind"], text:string) {
  ev.revision++;
  ev.history = [{kind, text, revision:ev.revision, at:new Date().toISOString()}, ...ev.history ?? []].slice(0,40);
  return recount(ev);
}

function ensure(ok:unknown, message:string): asserts ok {
  if (!ok) throw new Error(message);
}

// The public demo persists only in this browser. Mutate a private copy and save after validation.
export function applyEdit(input:EventView, cmd:Command) {
  const ev = structuredClone(input);
  const people = ev.guests;
  const byGroup = groupsOf(people);
  if (cmd.type === "updateTable") {
    const table = ev.tables.find(t=> t.id === cmd.tableId);
    ensure(table,"Choose a table.");
    const {capacity=table.capacity, wheelchairSpaces=table.wheelchairSpaces, warmth=table.warmth}=cmd;
    ensure(Number.isInteger(capacity) && capacity>=0 && capacity<=30 && Number.isInteger(wheelchairSpaces)
      && wheelchairSpaces>=0 && wheelchairSpaces<=capacity, "Check usable and wheelchair places.");
    Object.assign(table,{capacity,wheelchairSpaces,warmth});
    return logEdit(ev,"venue","Venue change at "+table.id+".");
  }
  if (cmd.type === "updateGuest") {
    const g=people.find(p=>p.id===cmd.guestId);
    ensure(g,"Guest not found.");
    const {label=g.label, needsWheelchair=g.needsWheelchair, needsWarmth=g.needsWarmth, prefersWarmth=g.prefersWarmth}=cmd;
    ensure(label.trim() && label.length<=120,"Enter a name up to 120 characters.");
    Object.assign(g,{label:label.trim(), needsWarmth, needsWheelchair, prefersWarmth:!needsWarmth && prefersWarmth});
    return logEdit(ev,"guest","Updated guest details in "+groupName(g.groupId, ev.groupNames)+".");
  }
  if (cmd.type==="addGuest") {
    ensure(people.length < 1000,"The browser planner supports up to 1,000 guests.");
    ensure(cmd.label.trim() && cmd.label.length<=120, "Enter a guest name.");
    const id="G"+crypto.randomUUID().replaceAll("-","").slice(0,16);
    const groupId=cmd.groupId || "party-"+id;
    if (cmd.groupId) {
      const members = byGroup.get(cmd.groupId);
      ensure(members,"Party no longer exists.");
      ensure(!members.some(g => g.locked), "This party has a promised table. Agree on a change and " +
        "unlock it, or add the walk-in as a separate party.");
    } else {
      ensure(cmd.newGroupName?.trim(),"Enter a party name.");
      ev.groupNames={...ev.groupNames,[groupId]:cmd.newGroupName!.trim()};
    }
    people.push({id,label:cmd.label.trim(),groupId,confirmed:true,table:null,locked:false,
      needsWheelchair:!!cmd.needsWheelchair,needsWarmth:!!cmd.needsWarmth,prefersWarmth:!cmd.needsWarmth && !!cmd.prefersWarmth});
    return logEdit(ev,"addGuest","Added a guest to "+groupName(groupId,ev.groupNames)+"; waiting for a table.");
  }
  if (cmd.type==="addSeparation" || cmd.type==="removeSeparation") {
    const [a,b] = cmd.guestIds.map(id=>people.find(g=>g.id===id));
    ensure(a && b && a.groupId!==b.groupId,"Choose guests from two different parties.");
    const pairs=ev.separatePairs ??= [];
    const i=pairs.findIndex(p=>p.includes(a.id) && p.includes(b.id));
    if(cmd.type==="addSeparation"){
      ensure(i<0,"These guests already sit apart.");
      ensure(!(a.locked && b.locked && a.table===b.table),"Release one promise before separating these guests.");
      pairs.push([a.id,b.id]);
    }else{
      ensure(i>=0,"This rule no longer exists."); pairs.splice(i,1);
    }
    return logEdit(ev,"separation",cmd.type==="addSeparation"?"Added a sit-apart rule.":"Removed a sit-apart rule.");
  }
  const members=byGroup.get(cmd.groupId);
  ensure(members,"Party no longer exists.");
  const title=groupName(cmd.groupId,ev.groupNames);
  const n=members.length;
  if(cmd.type==="confirmGroup"){
    for(const g of members) g.confirmed=true;
    return logEdit(ev,"confirm","Confirmed "+title+" ("+n+(n===1?" person":" people")+"); waiting for a table.");
  }
  if(cmd.type==="cancelGroup"){
    for(const g of members){g.confirmed=false;g.locked=false;g.table=null;}
    return logEdit(ev,"cancel","Cancelled "+title+".");
  }
  if(cmd.type==="lockGroup" || cmd.type==="unlockGroup"){
    const lock=cmd.type==="lockGroup";
    if(lock) ensure(members.every(g=>g.confirmed && g.table && g.table===members[0].table),"Seat the whole party at one table first.");
    for(const g of members)g.locked=lock;
    return logEdit(ev,lock?"lock":"unlock",lock?"Locked "+title+" at "+members[0].table+".":"Released the promise to "+title+".");
  }
  ensure(cmd.consentConfirmed && !members.some(g=>g.locked),"A split requires consent and no locked guests.");
  const ids=cmd.parts.flat();
  ensure(cmd.parts.length>=2 && cmd.parts.every(p=>p.length) && ids.length===members.length &&
    members.every(g=>ids.includes(g.id)), "The split must include everyone exactly once.");
  let index=0;
  for(const part of cmd.parts){
    let gid:string;
    do {gid=cmd.groupId.slice(0,57)+"-"+(++index);} while(byGroup.has(gid) || Object.hasOwn(ev.groupNames??{},gid));
    for(const g of members) if(part.includes(g.id)) g.groupId=gid;
    ev.groupNames={...ev.groupNames,[gid]:title+", part "+index};
  }
  return logEdit(ev,"split","Split "+title+" into "+cmd.parts.map(p=>p.length).join(" + ")+", with consent.");
}
