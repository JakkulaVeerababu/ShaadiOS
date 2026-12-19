import { useEffect, useState } from "react";
import { Armchair, BookOpenCheck, CalendarCheck2, Clock3, Download, LockKeyhole, Search, Users } from "lucide-react";
import type { EventView, Proposal } from "./types";
import { CountUp } from "./Flourish";

export function Overview({ ev }: { ev: EventView }) {
  const c = ev.counts;
  const stats = [
    {label:"Confirmed", value:c.confirmed, detail:"of " + (c.confirmed+c.pending) + " invited", Icon: Users},
    {label:"Seated", value:c.assigned, detail:"of " + c.places + " places", Icon: Armchair},
    {label:"Waiting", value:c.waiting, detail:c.waiting ? "need a table" : "all assigned", Icon: Clock3, style:c.waiting ? "attn" : "calm"},
    {label:"Locked", value:c.locked, detail:"promised places", Icon: LockKeyhole},
    {label:"Current revision", value:ev.revision, detail: ev.approvedRevision === ev.revision ? "approved" :
      ev.approvedRevision ? "last approved · "+ev.approvedRevision : "awaiting approval", Icon: BookOpenCheck, style:"rev"},
  ];
  return <section className="stats" aria-label="Wedding overview">
    {stats.map(({label,value,detail,Icon,style}) => <div key={label} className={"stat " + (style || "")}>
      <Icon aria-hidden size={19} strokeWidth={1.8} />
      <span className="stat-label">{label}</span>
      <div><span className="stat-num"><CountUp value={value}/></span> <span className="stat-sub">{detail}</span></div>
    </div>)}
  </section>;
}

// Shared spreadsheet escaping for both lists. Neither includes private seating constraints.
function sheet(rows: string[][]) {
  const cell = (x: string) => '"' + (/^\s*[=+@-]/.test(x) ? "'" : "") + x.replaceAll('"', '""') + '"';
  return "\uFEFF" + rows.map(row => row.map(cell).join(",")).join("\r\n") + "\r\n";
}
export function waitingCsv(ev: EventView) {
  return sheet([["Guest ID","Guest"], ...ev.guests.filter(g=>g.confirmed && !g.table).map(g=>[g.id,g.label])]);
}
export function chartCsv(ev: EventView) {
  const rows = ev.guests.filter(g => g.confirmed && g.table)
    .sort((a,b) => a.table!.localeCompare(b.table!, "en", {numeric:true}) || a.id.localeCompare(b.id))
    .map(g => [g.table!,g.id,g.label]);
  return sheet([["Table","Guest ID","Guest"], ...rows]);
}

export function ExportChart({ev, disabled}: {ev:EventView;disabled:boolean}) {
  const {waiting, assigned, confirmed}=ev.counts;
  const approved=ev.revision===ev.approvedRevision;
  const status=waiting ? "partial-"+assigned+"-of-"+confirmed : approved ? "approved" : "unapproved";
  function save(list=false) {
    const a = document.createElement("a");
    const href = URL.createObjectURL(new Blob([list ? waitingCsv(ev) : chartCsv(ev)], {type:"text/csv;charset=utf-8"}));
    a.href = href;
    a.download = (list ? "waiting-"+waiting : "seating-"+status) + "-" + ev.eventId + "-r" + ev.revision + ".csv";
    a.click();
    setTimeout(()=>URL.revokeObjectURL(href), 3000);
  }
  return <div className="chart-downloads">
    {!!waiting && <button type="button" className="btn btn-secondary export" disabled={disabled} onClick={()=>save(true)}>
      <Download size={15} aria-hidden/>Waiting list · {waiting}</button>}
    <button type="button" className="btn btn-secondary export" onClick={()=>save()}
      title="Only saved table assignments. Excludes previews, private rules and pending guests."
      disabled={disabled || !assigned || !!ev.attention?.length}>
      <Download size={15} aria-hidden/>{waiting ? "Partial chart · "+assigned+"/"+confirmed : approved ? "Export chart" : "Export unapproved chart"}
    </button>
  </div>;
}

export function TableGuide({ev, current, future, changed, onPick}: {
 ev:EventView; current:Record<string,number>; future:Record<string,number>|null;
 changed:Set<string>;onPick:(id:string)=>void;
}) {
  const [filter,setFilter] = useState("all");
  const [query,setQuery] = useState("");
  const rows = ev.tables.filter(t=>t.id.toLowerCase().includes(query.trim().toLowerCase()) &&
    (filter==="all" || (filter==="free" && current[t.id] < t.capacity) || t.warmth===filter ||
     (filter==="access" && t.wheelchairSpaces>0) || (filter==="changes" && changed.has(t.id))));
  return <details className="card table-list" id="tables">
    <summary>All {ev.tables.length} tables as a list</summary>
    <div className="browse-tables">
      <label className="search"><Search size={16} className="search-icon" aria-hidden/>
        <input type="search" value={query} onChange={e=>setQuery(e.target.value)} aria-label="Search table ID" placeholder="Search table ID"/></label>
      <select aria-label="Filter tables" value={filter} onChange={e=>setFilter(e.target.value)}>
        <option value="all">All tables</option><option value="free">Space available</option>
        <option value="access">Wheelchair places</option><option value="warm">Warm</option>
        <option value="sheltered">Sheltered</option><option value="draughty">Draughty</option>
        <option value="changes">Proposed changes</option>
      </select>
    </div>
    <div className="listing"><table>
      <caption className="sr-only">Capacity and table facilities</caption>
      <thead><tr><th>Table</th><th>Warmth</th><th>Wheelchair places</th><th>Seated</th><th>Proposed</th></tr></thead>
      <tbody>{rows.map(t=><tr key={t.id} className={changed.has(t.id)?"changed":""}>
        <th scope="row"><button className="linkish" onClick={()=>onPick(t.id)}>{t.id}</button></th>
        <td style={{textTransform:"capitalize"}}>{t.warmth}</td><td>{t.wheelchairSpaces}</td>
        <td>{current[t.id]}/{t.capacity}</td><td>{future ? future[t.id]+"/"+t.capacity : "—"}</td>
      </tr>)}</tbody>
    </table></div>
    {!rows.length && <p className="empty-state">No tables match this filter.</p>}
  </details>;
}

export function NextStep({ev}: {ev:EventView}) {
  const {pending,waiting,assigned} = ev.counts;
  const needsRepair = !!ev.attention?.length;
  const [headline,detail] = needsRepair ? ["Review the seating rules", "Some assignments need attention. Check the flagged tables, then find a new plan."]
    : waiting ? [waiting + (waiting === 1 ? " guest needs" : " guests need") + " a place", assigned ?
    "Find a plan to see who would move. Your chart stays unchanged until you approve." :
    "Find a plan to assign the first tables. Review each group before approving."]
    : pending ? ["Check the pending RSVP", "Open a party below to confirm attendance, then find a plan."]
    : ["Review the current chart", "Find a plan and approve the seating to open check-in and usher directions."];
  return <section className="next-step"><CalendarCheck2 size={24} aria-hidden/>
    <div><h2>{headline}</h2><p>{detail}</p></div></section>;
}

// Keep keyboard focus inside the active confirmation.
export function useDialogFocus(open: boolean) {
  useEffect(() => {
    if (!open) return;
    const el = document.querySelector<HTMLElement>('[role="dialog"]');
    if (!el) return;
    const focus = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const buttons = el.querySelectorAll<HTMLElement>("button:not([disabled]), input:not([disabled]), select");
      const first=buttons[0], last=buttons[buttons.length-1];
      if (e.shiftKey && document.activeElement===first) {e.preventDefault();last?.focus();}
      else if (!e.shiftKey && document.activeElement===last) {e.preventDefault();first?.focus();}
    };
    document.addEventListener("keydown", focus);
    return () => document.removeEventListener("keydown", focus);
  },[open]);
}

export function wheelchairUse(ev:EventView, proposal:Proposal|null) {
 const result:Record<string,number>=Object.create(null);
 for (const g of ev.guests) {
   const table = proposal?.assignments?.[g.id] ?? g.table;
   if (g.confirmed && g.needsWheelchair && table) result[table] = (result[table] ?? 0)+1;
 }
 return result;
}
