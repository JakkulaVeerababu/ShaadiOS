import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftRight, ArrowUpRight, Armchair, FlaskConical, ScanLine, Search, ShieldCheck, Users, X, type LucideIcon } from "lucide-react";
import { groupName, WARMTH_LABEL } from "./logic";
import type { EventView } from "./types";
import type { PlannerTool } from "./App";

type Target = {kind:"table"|"group";id:string} | {kind:"tool";id:PlannerTool};
type Hit = {icon:LucideIcon; title:string; detail:string; search:string; target:Target};
const tidy = (s:string)=>s.normalize("NFKC").toLowerCase().trim();
const actions: Hit[] = [
  {title:"Move or swap", detail:"Preview a manual seating change",icon:ArrowLeftRight,search:"manual seating swap",target:{kind:"tool",id:"manual"}},
  {title:"Crisis simulator",detail:"Compare seating changes on a copy",icon:FlaskConical,search:"what if test",target:{kind:"tool",id:"scenario"}},
  {title:"Resilience check",detail:"Test each table for a loss of space or heating",icon:ShieldCheck,search:"heater wheelchair failure",target:{kind:"tool",id:"resilience"}},
  {title:"Arrival desk",detail:"Scan an invitation or find a seat pass",icon:ScanLine,search:"qr check-in print ticket",target:{kind:"tool",id:"arrival"}},
  {title:"1,000 guests",detail:"Try a larger wedding",icon:Users,search:"1000 scale",target:{kind:"tool",id:"scale"}},
];

export function FastFind({ev,onPick,onClose,tools}:{ev:EventView;onPick:(item:Target)=>void;onClose:()=>void;tools:boolean}) {
  const ref=useRef<HTMLDialogElement>(null);
  const [query,setQuery]=useState("");
  const [cursor,setCursor]=useState(0);
  useEffect(()=>{
    const el=ref.current!;
    el.showModal();
    el.querySelector("input")?.focus();
    return ()=>el.close();
  },[]);
  const matches=useMemo(()=>{
    const q=tidy(query);
    const list:Hit[]=tools ? [...actions] : [];
    for(const t of ev.tables) {
      list.push({title:"Table "+t.id,detail:WARMTH_LABEL[t.warmth]+" · "+t.capacity+" places",search:t.id,
        icon:Armchair,target:{kind:"table",id:t.id}});
    }
    for(const g of ev.guests) {
      const name=groupName(g.groupId,ev.groupNames);
      list.push({title:g.label,detail:[g.id,name,g.table || (g.confirmed?"Waiting":"RSVP pending")].join(" · "),
        search:g.id+" "+g.groupId+" "+name,icon:Users,target:{kind:"group",id:g.groupId}});
    }
    if(!q)return list.slice(0,tools?actions.length:8);
    const terms=q.split(/\s+/);
    const rank=(item:Hit)=>tidy(item.search).split(" ")[0]===q||tidy(item.title)===q ? 0 : tidy(item.title).startsWith(q)?1:2;
    return list.filter(item=>{
      const text=tidy(item.title+" "+item.search);
      return terms.every(term=>text.includes(term));
    }).sort((a,b)=>rank(a)-rank(b)).slice(0,30);
  },[ev,tools,query]);
  const active=Math.min(cursor,matches.length-1);
  useEffect(()=>{ref.current?.querySelector('[aria-selected=true]')?.scrollIntoView({block:"nearest"});},[active,query]);
  return <dialog className="quick-find" ref={ref} aria-label="Quick search" onCancel={e=>{e.preventDefault();onClose()}}
    onClick={e=>{if(e.target===e.currentTarget)onClose()}}>
    <header><Search size={21}/><input role="combobox" aria-controls="search-picks" aria-expanded="true"
      aria-autocomplete="list" autoComplete="off" aria-activedescendant={active>=0?"pick-"+active:undefined}
      placeholder="Guest, table or tool" aria-label="Search this wedding" value={query}
      onChange={e=>{setQuery(e.target.value);setCursor(0)}}
      onKeyDown={e=>{
        if(e.nativeEvent.isComposing || !matches.length)return;
        if(e.key==="ArrowDown"||e.key==="ArrowUp"){
          e.preventDefault();
          setCursor((active+(e.key==="ArrowDown"?1:-1)+matches.length)%matches.length);
        } else if(e.key==="Enter"){
          e.preventDefault();onPick(matches[active].target);
        }
      }}/>
      <button aria-label="Close search" className="icon-btn" onClick={onClose}><X size={18}/></button></header>
    <div className="find-picks" id="search-picks" role="listbox" aria-label="Wedding results">
      {matches.map(({title,icon:Icon,detail,target},i)=><button key={i} id={"pick-"+i} type="button"
        role="option" tabIndex={-1} aria-selected={active===i} onClick={()=>onPick(target)}>
        <Icon size={19}/><span>{title}<small>{detail}</small></span><ArrowUpRight size={16}/>
      </button>)}
    </div>
    {!matches.length && <p className="find-none" role="status">No matches. Try a name, guest ID or table number.</p>}
    <footer>↑ ↓ to browse · Enter to open · Esc to close</footer>
  </dialog>;
}
