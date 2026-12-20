import { useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Minimize2 } from "lucide-react";
import { VenueMap } from "./VenueMap";
import { WARMTH_LABEL } from "./logic";
import "./hallView.css";

type Venue = Omit<ComponentProps<typeof VenueMap>, "selected" | "onSelect" | "highlightOnlyChanged">;
type Props = {
  venue: Venue;
  revision: number;
  approved: boolean;
  paused: boolean;
  initial: string | null;
  layers: ReactNode;
  compare: ReactNode;
  onClose: () => void;
};

// Only table counts and anonymous paths are presented. Do not pass the guest directory.
export function HallView({venue, revision, approved, paused, initial, layers, compare, onClose}:Props) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [selected,setSelected]=useState(initial);
  useLayoutEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  const tables=[...venue.tables].sort((a,b)=>a.y-b.y || a.x-b.x);
  const index=tables.findIndex(t=>t.id===selected);
  const table=tables[index];
  const advance=(delta:number)=>{
    if (!tables.length) return;
    const next=index<0 ? (delta===1?0:tables.length-1) : (index+delta+tables.length)%tables.length;
    setSelected(tables[next].id);
  };
  const occupancy=venue.proposed??venue.approved;
  const seats=table ? occupancy[table.id]??0 : 0;
  const free=table ? Math.max(0,table.capacity-seats) : 0;
  const wheel=table ? Math.min(free, Math.max(0,table.wheelchairSpaces-(venue.wheelchairUse[table.id]??0))) : 0;
  const total=tables.reduce((n,t)=>n+(occupancy[t.id]??0),0);
  const chart=venue.proposed ? "Proposal preview" : approved ? "Approved chart" : "Unapproved chart";
  return <dialog ref={dialog} className="hall-screen" aria-label="Hall view"
    onCancel={e=>{e.preventDefault();onClose();}}
    onKeyDown={e=>{
      if(paused || e.altKey || e.ctrlKey || e.metaKey) return;
      if(e.key==="ArrowRight" || e.key==="ArrowLeft") {
        e.preventDefault();
        advance(e.key==="ArrowRight"?1:-1);
      }
    }}>
    <div className="projection">
      <div className="projection-top">
        <img src={import.meta.env.BASE_URL+"lotus.svg"} width="38" height="38" alt=""/>
        <div><strong>ShaadiOS</strong><span>{paused?"Display paused":chart} · Rev {revision}</span></div>
        <button type="button" onClick={onClose} aria-label="Exit hall view"><Minimize2 size={17} aria-hidden/>Exit</button>
      </div>
      {paused ? <p className="projection-pause" role="alert">The chart needs an update. Exit hall view to check the latest revision.</p> : <>
        <div className="projection-controls">{layers}{compare}</div>
        <div className="projection-floor">
          <VenueMap {...venue} presentation selected={selected} onSelect={setSelected} highlightOnlyChanged={false}/>
        </div>
        <div className="projection-info">
          <button type="button" aria-label="Previous table" onClick={()=>advance(-1)}><ChevronLeft/></button>
          <div role="status">
            {table ? <>
              <strong>{table.id}</strong>
              <span>{WARMTH_LABEL[table.warmth]}</span>
              <span>{seats} of {table.capacity} seated</span>
              <span>{free} free</span>
              <span>{wheel} wheelchair {wheel===1?"place":"places"} free</span>
              {venue.alerts?.has(table.id) && !venue.proposed && <span>Needs attention</span>}
            </> : <>
              <strong>{total} seated</strong><span>Choose a table or use the arrow keys to inspect it.</span>
            </>}
          </div>
          <button type="button" aria-label="Next table" onClick={()=>advance(1)}><ChevronRight/></button>
        </div>
      </>}
    </div>
  </dialog>;
}
