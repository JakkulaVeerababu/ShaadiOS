import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftRight, ArrowRight, CircleAlert, DoorOpen, Eye, Search, ShieldCheck, X } from "lucide-react";
import type { EventView, Table } from "./types";
import type { ManualMove } from "./api";
import { WARMTH_LABEL } from "./logic";
import { manualProblem } from "./manualPlan";
import { seatOptions, type Party } from "./seatChangeModel";
import "./seatChange.css";

interface Props {
  ev: EventView;
  initialTable: string|null;
  initialGroup: string|null;
  busy: boolean;
  stale: boolean;
  error: string;
  onClose: () => void;
  onPreview: (manual: ManualMove) => void;
}

const guests = (n: number) => n + (n === 1 ? " guest" : " guests");

function partyLabel(p: Party) {
  return [p.name, p.members[0].id, p.unavailable || p.from || "Waiting", guests(p.size)].join(" · ");
}

function TableShift({table, before, leaving, entering}:{
  table: Table; before: number; leaving: number; entering: number
}) {
  const remaining = before - leaving;
  const after = remaining + entering;
  const overflow = after > table.capacity;
  return <div className="sc-place">
    <strong>{table.id}</strong>
    <svg className="sc-disk" viewBox="-64 -64 128 128" aria-hidden="true">
      <circle r="42" fill="#fff8e9" />
      <circle r="37" stroke="#ddbb7e" fill="none"/>
      {Array.from({length: table.capacity}, (_, i) =>
        <circle key={i} cx="0" cy="-53" transform={"rotate("+i*360/table.capacity+")"}
          r={table.capacity>23 ? 3.8 : table.capacity>16 ? 5.5 : 7}
          fill={i < remaining ? "#f3e7cb" : i < after ? "#edb14d" : "transparent"}
          stroke={i < after ? "none" : "#94b9ad"} strokeWidth="1.5"/>)}
      <text x="0" y="0" fontSize="24" textAnchor="middle" fill={overflow?"#922f23":"#103b35"}>{after}</text>
      <text x="0" y="17" fontSize="12" textAnchor="middle" fill="#53554a">of {table.capacity}</text>
    </svg>
    <div className={overflow ? "sc-over" : ""}>{before} <ArrowRight aria-label="to" size={14}/> {after} seated</div>
  </div>;
}

function PartyRoute({party, to}:{party: Party; to:string}) {
  return <div className="sc-route">
    <span><strong>{party.name}</strong> · {guests(party.size)}</span>
    <span>{party.from ?? "Entry"} <ArrowRight size={15} aria-label="to"/> {to}</span>
  </div>;
}

export default function SeatChange({ev, initialTable, initialGroup, busy, stale, error, onClose, onPreview}: Props) {
  const ref=useRef<HTMLDialogElement>(null);
  const options=useMemo(()=>seatOptions(ev),[ev]);
  const [swapping, setSwapping]=useState(false);
  const [query, setQuery]=useState("");
  const [groupId, setParty]=useState(()=>options.firstParty(initialGroup,initialTable)?.id);
  const [tableId, setTable]=useState("");
  const [swapId, setSwap]=useState("");
  const [lastRequest, setLastRequest]=useState<ManualMove|null>(null);
  useEffect(()=>{
    const node=ref.current!;
    node.showModal();
    return ()=>node.close();
  },[]);
  const matches=options.groups.filter(g=>g.search.includes(query.trim().toLowerCase()));
  const available=matches.filter(g=>!g.unavailable);
  const unavailable=matches.filter(g=>g.unavailable);
  const party=matches.find(g=>g.id===groupId) ?? available[0] ?? unavailable[0];
  const source=party?.from ? options.tables.get(party.from) : undefined;
  const destination=party && (options.tables.get(tableId) ?? options.firstTable(party,swapping));
  const choices=party && destination && swapping ? options.partners(party,destination) : [];
  const partner=choices.find(g=>g.id===swapId) ?? choices[0];
  const change=party && destination ? {groupId:party.id, tableId:destination.id,
    ...(swapping && partner ? {swapGroupId:partner.id} : {})} : null;
  const conflict = !party ? ev.guests.length ? "No matching party. Try a guest ID or table number." : "Add guests before moving a party." :
    !destination ? "Open another table in the venue before moving this party." :
    swapping && !source ? "Only seated parties can swap. Choose Move for a first assignment." :
    swapping && !partner ? "Choose a table with a seated party, or switch to Move." :
    manualProblem(ev,change!);
  const requestError = !busy && lastRequest && lastRequest.groupId===change?.groupId &&
    lastRequest.tableId===change.tableId && lastRequest.swapGroupId===change.swapGroupId && error;
  const problem = stale ? "The chart changed or went offline. Close this window and refresh the planner." : conflict || requestError;
  const resetDestination=()=>{setTable("");setSwap("");};
  const disabled=busy || stale;
  const diagram=party && !party.unavailable && destination && (!swapping || partner && !partner.unavailable);
  return <dialog ref={ref} className="seat-change" aria-labelledby="sc-title"
    onCancel={e=>{e.preventDefault();if(!busy)onClose();}}>
    <header>
      <div><span>Seating plan · Revision {ev.revision}</span>
        <h2 id="sc-title">Move or swap</h2>
      </div>
      <button type="button" className="sc-close" aria-label="Close seat change" onClick={onClose} disabled={busy}><X size={19}/></button>
    </header>
    <div className="sc-scroll">
      <div className="sc-grid">
        <fieldset disabled={disabled}>
          <div className="sc-mode" role="group" aria-label="Type of change">
            {[false,true].map(s=><button key={String(s)} type="button" aria-pressed={swapping===s}
              onClick={()=>{setSwapping(s);setSwap("");}}>
              {s ? <ArrowLeftRight size={16}/> : <ArrowRight size={16}/>}
              {s ? "Swap" : "Move"}
            </button>)}
          </div>
          <div className="sc-search"><Search size={16} aria-hidden/>
            <input type="search" placeholder="Guest, party, ID or table" aria-label="Find a guest or party"
              autoComplete="off" value={query} onChange={e=>{setQuery(e.target.value);resetDestination();}}/>
          </div>
          <label>Party to move
            <select value={party?.id ?? ""} onChange={e=>{setParty(e.target.value);resetDestination();}}>
              {!party && <option value="">No matching party</option>}
              {available.map(g=><option value={g.id} key={g.id}>{partyLabel(g)}</option>)}
              {!!unavailable.length && <optgroup label="Requires attention">
                {unavailable.map(g=><option value={g.id} key={g.id}>{partyLabel(g)}</option>)}
              </optgroup>}
            </select>
          </label>
          {party && <p className="sc-people">{party.members.slice(0,3).map(g=>g.label).join(", ")}
            {party.size>3 && " and "+(party.size-3)+" more"}</p>}
          <label>Destination table
            <select value={destination?.id ?? ""} disabled={!party} onChange={e=>{setTable(e.target.value);setSwap("");}}>
              {!destination && <option value="">None available</option>}
              {ev.tables.filter(t=>t.id!==party?.from && t.capacity>0).map(t=>
                <option key={t.id} value={t.id}>{t.id} · {WARMTH_LABEL[t.warmth]} · {Math.max(0,t.capacity-options.counts[t.id])} free</option>)}
            </select>
          </label>
          {swapping && <label>Party to swap with
            <select value={partner?.id ?? ""} disabled={!partner} onChange={e=>setSwap(e.target.value)}>
              {!partner && <option value="">None available</option>}
              {choices.map(g=><option key={g.id} value={g.id}>{partyLabel(g)}</option>)}
            </select>
          </label>}
        </fieldset>
        <section className="sc-outcome" aria-label="Seating comparison">
          {diagram ? <>
            <div className="sc-hall">
              <div className="sc-mini-title">After this change</div>
              <div className="sc-path">
                {source ? <TableShift table={source} before={options.counts[source.id]} entering={partner?.size ?? 0} leaving={party.size}/> :
                  <div className="sc-place"><strong>Entry</strong><DoorOpen size={48} strokeWidth={1.2}/><div>{guests(party.size)}</div></div>}
                {partner ? <ArrowLeftRight size={26} aria-hidden/> : <ArrowRight size={26} aria-hidden/>}
                <TableShift table={destination} before={options.counts[destination.id]} entering={party.size} leaving={partner?.size ?? 0}/>
              </div>
              <div className="sc-key" aria-hidden="true"><span>Staying</span><span>Arriving</span><span>Free</span></div>
            </div>
            <PartyRoute party={party} to={destination.id}/>
            {partner && source && <PartyRoute party={partner} to={source.id}/>}
          </> : <div className="sc-placeholder">
            <ArrowLeftRight size={32} aria-hidden/>
            <h3>Choose a party and table</h3>
            <p>Review the seating change before approving it.</p>
          </div>}
        </section>
      </div>
    </div>
    <footer>
      <div className={"sc-status"+(problem?" sc-warn":"")} role="status">
        {problem ? <CircleAlert size={18} aria-hidden/> : <ShieldCheck size={18} aria-hidden/>}
        {problem || "All confirmed guests fit. Nothing changes until approval."}
      </div>
      <button type="button" className="btn btn-primary" disabled={disabled || !!problem || !change}
        onClick={()=>{if(!disabled && !problem && change){setLastRequest(change);onPreview(change);}}}>
        {busy ? <span className="spinner"/> : <Eye size={17} aria-hidden/>} {busy ? "Checking…" : "Preview change"}
      </button>
    </footer>
  </dialog>;
}
