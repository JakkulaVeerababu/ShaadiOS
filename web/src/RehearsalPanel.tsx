import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, FlaskConical, Play, ShieldCheck, X } from "lucide-react";
import { groupName, groupsOf } from "./logic";
import { MovementReplay } from "./MovementReplay";
import { canProtect, optionsFor, outcome, scenarios, severity, simulate, tablesFor, testRemedy,
  type Failure, type Options, type Result, type Risk, type Scenario } from "./rehearsal";
import type { EventView, Proposal, Remedy } from "./types";

type Mode="scenario"|"resilience";
type Props={ev:EventView;initial:Mode|"scale";protect:string|null;proposal:Proposal|null;stale:boolean;onClose:()=>void};
type Baseline={status:Proposal["status"];moves?:number};
type Trial=Omit<Result,"plan">;
const risks:Failure[]=["heater","closure","wheelchair"];
const isPlan=(p:Proposal)=>p.status==="OPTIMAL" || p.status==="FEASIBLE";

export default function RehearsalPanel({ev,initial,protect,proposal,stale,onClose}:Props) {
  const dialog=useRef<HTMLDialogElement>(null);
  const resultArea=useRef<HTMLDivElement>(null);
  const running=useRef<Worker|null>(null);
  const timer=useRef(0);
  const [mode,setMode]=useState<Mode>(initial==="scale"?"scenario":initial);
  const [o,set]=useState<Options>(()=>initial==="scale" ? {...optionsFor(ev,"scale"),size:1000} :
    optionsFor(ev,protect?"promise":ev.counts.pending?"arrival":"heater",protect));
  const [failure,setFailure]=useState<Failure>("heater");
  const [rows,setRows]=useState<Risk[]>([]);
  const [baseline,setBaseline]=useState<Baseline|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [result,setResult]=useState<Result|null>(null);
  const [prior,setPrior]=useState<Result|null>(()=>proposal && isPlan(proposal) ?
    {title:"Open proposal",detail:"Your original seating rules, before this simulation.",ev,plan:proposal}:null);
  const [pin,setPin]=useState(!!prior);
  const total=tablesFor(ev,failure).length;
  function clear(){
    running.current?.terminate(); running.current=null;
    clearTimeout(timer.current);
  }
  function stop(message=""){
    clear();setBusy(false);setError(message);
  }
  useEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    return ()=>{clear();el.close();};
  },[]);
  useEffect(()=>{if(stale)stop("The chart changed or is offline. Close this window and reload the planner.");},[stale]);

  function run(trial?:Trial){
    if(stale || busy)return;
    setError("");
    if(!trial){setRows([]);setBaseline(null);}
    const worker=new Worker(new URL("./rehearsal.worker.ts",import.meta.url),{type:"module"});
    running.current=worker; setBusy(true);
    function resetTimer(){
      clearTimeout(timer.current);
      timer.current=window.setTimeout(()=>stop("The worker took too long. No conclusion was reached. Try again."),45000);
    }
    resetTimer();
    worker.onerror=()=>stop("The solver could not load. Check your connection and retry.");
    worker.onmessage=({data})=>{
      if(worker!==running.current)return;
      resetTimer();
      if(data.error)return stop(data.error);
      if(data.baseline)setBaseline({status:data.baseline,moves:data.baselineMoves});
      if(data.row)setRows(old=>[...old,data.row]);
      if(trial && data.plan){
        if(!pin && result)setPrior(result);
        setResult({...trial,plan:data.plan});
        stop();
        requestAnimationFrame(()=>resultArea.current?.focus());
      }else if(data.complete)stop();
    };
    worker.postMessage(trial?{ev:trial.ev}:{ev,failure});
  }
  function calculate(opts:Options){
    try{run(simulate(ev,opts));}catch(e){stop((e as Error).message);}
  }
  function alternative(r:Remedy){
    if(!result)return;
    try{
      run({title:"If the party agrees",detail:r.question+" This test assumes permission for this copy only.",
        ev:testRemedy(result.ev,r)});
    }catch(e){stop((e as Error).message);}
  }
  function switchTo(next:Mode){
    if(busy || stale)return;
    setMode(next);setError("");
  }
  function changeOptions(next:Options) {
    if(result && !pin) setPrior(result);
    setResult(null);
    set(next);
    setError("");
  }
  function inspect(id:string){
    const options={...optionsFor(ev,failure),table:id};
    changeOptions(options);switchTo("scenario");calculate(options);
  }
  const blocked=busy||stale;
  return <dialog className="rehearsal" ref={dialog} aria-labelledby="lab-title"
      onCancel={e=>{if(e.target===e.currentTarget){e.preventDefault();onClose();}}}>
    <header>
      <div><span>Rehearsal · Revision {ev.revision}</span>
        <h2 id="lab-title">What if plans change?</h2></div>
      <button type="button" className="icon-btn" aria-label="Close rehearsal" onClick={onClose}><X/></button>
    </header>
    <div className="lab-switch">
      <button type="button" disabled={busy} aria-pressed={mode==="scenario"} onClick={()=>switchTo("scenario")}><FlaskConical/>Crisis simulator</button>
      <button type="button" disabled={busy} aria-pressed={mode==="resilience"} onClick={()=>switchTo("resilience")}><ShieldCheck/>Resilience check</button>
    </div>
    <div className="lab-scroll">
      <p className="lab-note">Only a copy changes here. These trials run on this device and never update the guest list, approvals or usher sheet.</p>
      {error && <p className="lab-error" role="alert">{error}</p>}
      <div className="lab-grid">
        <div className="lab-input">
          <fieldset disabled={blocked}>
            {mode==="scenario" ? <ScenarioControls ev={ev} o={o} change={changeOptions}/> :
              <><label>Test each table for
                <select value={failure} onChange={e=>{setFailure(e.target.value as Failure);setRows([]);setBaseline(null);setError("");}}>
                  {risks.map(r=><option key={r} value={r}>{scenarios[r]}</option>)}
                </select>
              </label>
              <p>Check the current plan, then remove one resource at a time. Every trial starts from the same guest list.</p>
              <p>{total} eligible {total===1?"table":"tables"} · up to 1.2 seconds of search per table.</p></>}
          </fieldset>
          {busy ? <button className="btn btn-secondary" onClick={()=>stop("Stopped. Incomplete trials are not counted.")}>Stop calculation</button> :
            <button className="btn btn-primary" disabled={stale || (mode==="resilience" && !total)} onClick={()=>mode==="scenario"?calculate(o):run()}>
              <Play size={15} fill="currentColor"/>{mode==="scenario"?"Run simulation":"Check "+total+(total===1?" table":" tables")}</button>}
          <small>OR-Tools CP-SAT · Local simulation</small>
        </div>
        <div className="lab-output" tabIndex={-1} ref={resultArea} aria-live="polite" aria-busy={busy}>
          {mode==="scenario" ?
            busy ? <div className="lab-empty"><span className="spinner"/>Calculating a seating plan…</div> :
            result ? <ResultView {...{result,prior,pin,setPin,blocked,alternative}} onPin={()=>{setPrior(result);setPin(true);}}/> :
            o.kind==="scale" ? <div className="lab-empty"><FlaskConical size={36}/><h3>{o.size.toLocaleString("en-IN")} guests · {o.size/10} tables</h3>
              <p>Eight guests arrive together. One needs a heated table with wheelchair access. Can the party stay together while keeping other moves to a minimum?</p>
              <div className="lab-numbers"><span><b>{o.size-8}</b> Seated</span><span><b>8</b> Waiting</span><span><b>0</b> Locked</span></div>
            </div> :
            <div className="lab-empty"><FlaskConical size={36}/><h3>{o.kind==="promise"?"Test this promise":"Rehearse a change"}</h3>
              <p>{o.kind==="promise"?"Keep this party at their current table and compare the result with the open proposal.":
                "Try a disruption to see who would move, which promises hold and where extra space would help."}</p>
              <div className="lab-numbers"><span><b>{ev.counts.assigned}</b> Seated</span><span><b>{ev.counts.places-ev.counts.assigned}</b> Spare places</span><span><b>{ev.counts.locked}</b> Locked</span></div>
            </div> :
            <RiskView {...{rows,baseline,total,busy,blocked,inspect}}/>}
        </div>
      </div>
    </div>
  </dialog>;
}

function ScenarioControls({ev,o,change}:{ev:EventView;o:Options;change:(next:Options)=>void}){
  const update=(patch:Partial<Options>)=>change({...o,...patch});
  const tables=tablesFor(ev,o.kind);
  const groups=useMemo(()=>[...groupsOf(ev.guests)],[ev]);
  const parties=groups.filter(([,gs])=>o.kind==="promise"?canProtect(gs):gs.some(g=>!g.confirmed));
  const tableOptions=tables.map(t=><option key={t.id} value={t.id}>{t.id} · {t.capacity} places</option>);
  const people=ev.guests.filter(g=>g.confirmed).map(g=><option key={g.id} value={g.id}>{g.label} · {g.id}</option>);
  return <>
    <label>Scenario
      <select value={o.kind} onChange={e=>change(optionsFor(ev,e.target.value as Scenario))}>
        {(Object.keys(scenarios) as Scenario[]).map(k=><option key={k} value={k} disabled={k==="arrival"&&!ev.counts.pending}>{scenarios[k]}</option>)}
      </select>
    </label>
    {["heater","closure","wheelchair","capacity","twoHeaters"].includes(o.kind) &&
      <label>Table<select value={o.table} onChange={e=>update({table:e.target.value})}>
        {tableOptions.length?tableOptions:<option value="">None available</option>}</select></label>}
    {o.kind==="twoHeaters" && <label>Second table<select value={o.other} onChange={e=>update({other:e.target.value})}>{tableOptions}</select></label>}
    {(o.kind==="arrival"||o.kind==="promise") && <label>Party
      <select value={o.party} onChange={e=>update({party:e.target.value})}>
        {!parties.length && <option value="">None available</option>}
        {parties.map(([id,gs])=><option key={id} value={id}>{groupName(id,ev.groupNames)} · {gs.length}{gs[0].table?" · "+gs[0].table:""}</option>)}
      </select></label>}
    {o.kind==="walkin" && <p>Add one guest needing both warmth and a wheelchair place.</p>}
    {o.kind==="wheelchair" && <p>Test losing every wheelchair position at this table while keeping its chair capacity.</p>}
    {o.kind==="open" && <p>Release every promise on a copy to see how a less constrained seating chart would work.</p>}
    {o.kind==="scale" && <><label>Generated wedding
      <select value={o.size} onChange={e=>update({size:Number(e.target.value) as Options["size"]})}>
        {[400,500,1000].map(n=><option key={n} value={n}>{n.toLocaleString("en-IN")} guests</option>)}
      </select></label><p>Fictional families, eight late guests and no locked places. The solver has five seconds to search.</p></>}
    {o.kind==="separate" && <>
      <label>First guest<select value={o.first} onChange={e=>update({first:e.target.value})}>{people}</select></label>
      <label>Second guest<select value={o.second} onChange={e=>update({second:e.target.value})}>{people}</select></label>
    </>}
    {(o.kind==="capacity"||o.kind==="cancellation") && <label>{o.kind==="capacity"?"Places lost":"Guests cancelling in whole parties"}
      <input type="number" min="1" value={o.count||""} onChange={e=>update({count:Number(e.target.value)})}/></label>}
    {ev.counts.pending>0 && !["arrival","scale"].includes(o.kind) &&
      <label className="lab-check"><input type="checkbox" checked={o.includePending} onChange={e=>update({includePending:e.target.checked})}/>
        Include all {ev.counts.pending} pending guests</label>}
  </>;
}

function ResultView({result,prior,pin,setPin,onPin,alternative,blocked}:{
  result:Result;prior:Result|null;pin:boolean;setPin:(v:boolean)=>void;onPin:()=>void;alternative:(r:Remedy)=>void;blocked:boolean;
}){
  const {plan:p,ev}=result;
  const compare=prior && prior!==result;
  return <>
    <div className={"lab-verdict "+(isPlan(p)?"valid":"blocked")}>
      <span>{result.title} · {outcome(p.status)}</span>
      <h3>{isPlan(p)?p.moveCount+" existing "+(p.moveCount===1?"guest moves":"guests move"):p.message}</h3>
      <p>{result.detail}</p>
    </div>
    {p.evidence && <p className="lab-proof"><ShieldCheck size={18}/>{p.evidence.checks.filter(c=>c.ok).length} of {p.evidence.checks.length} checks passed · {p.evidence.decisions.toLocaleString("en-IN")} table choices · {p.seconds.toFixed(2)} s</p>}
    {p.status==="UNKNOWN" && <p>Search ended before a valid plan or proof was found. Feasibility is still unknown.</p>}
    {p.explanation && <>
      <ul>{p.explanation.reasons.map((r,i)=><li key={i}>{r.message}</li>)}</ul>
      {p.explanation.remedies.map(r=><button key={r.groupId+r.kind} type="button" className="btn btn-secondary lab-remedy" disabled={blocked} onClick={()=>alternative(r)}>
        {r.question} Test with consent <ChevronRight size={16}/></button>)}
    </>}
    <div className="lab-compare">
      <table><caption>{compare?"Compare different assumptions":"Trial outcome"}</caption>
        <thead><tr><th scope="col">Measure</th>{compare && <th scope="col">{prior.title}</th>}<th scope="col">{result.title}</th></tr></thead>
        <tbody>{([
          ["Result",(r:Result)=>outcome(r.plan.status)],
          ["Confirmed",(r:Result)=>r.ev.counts.confirmed],
          ["Locked",(r:Result)=>r.ev.counts.locked],
          ["Existing guests moved",(r:Result)=>r.plan.counts?.moved],
          ["Keep their table",(r:Result)=>r.plan.counts?.unchanged],
          ["First assignments",(r:Result)=>r.plan.counts?.firstAssignments],
          ["Total seated",(r:Result)=>r.plan.counts?.assignedAfter],
          ["Unmet warmth wishes",(r:Result)=>r.plan.unmetPreferences],
        ] as const).map(([label,value])=><tr key={label}><th scope="row">{label}</th>
          {compare && <td>{value(prior)??"—"}</td>}<td>{value(result)??"—"}</td></tr>)}</tbody>
      </table>
    </div>
    {compare && <p className="lab-note">Earlier trial · {prior.detail}</p>}
    {p.moves?.length ? <MovementReplay ev={ev} proposal={p}/> : null}
    <button className="linkish" type="button" onClick={()=>pin?setPin(false):onPin()}>{pin?"Unpin comparison":"Pin this result for comparison"}</button>
  </>;
}

function RiskView({rows,baseline,total,busy,blocked,inspect}:{rows:Risk[];baseline:Baseline|null;total:number;busy:boolean;blocked:boolean;inspect:(id:string)=>void}){
  const impossible=rows.filter(r=>r.status==="INFEASIBLE").length;
  const valid=rows.filter(r=>r.moves!=null).length;
  if(!baseline&&!busy)return <div className="lab-empty"><ShieldCheck size={40}/><h3>Where is the backup?</h3>
    <p>{total?"See which tables need a backup and how many guests would need to move.":"This chart has no applicable tables. Choose a different test."}</p></div>;
  return <>
    <div className="lab-progress"><strong>{rows.length} of {total} tables checked</strong>
      <progress value={rows.length} max={total||1}/>
      {baseline && <p>Without failure · {outcome(baseline.status)}{baseline.moves!=null?" · "+baseline.moves+" moves":""}</p>}
    </div>
    <div className="lab-numbers"><span><b>{impossible}</b>No plan</span><span><b>{valid}</b>Recovered</span><span><b>{rows.length-valid-impossible}</b>Unresolved</span></div>
    <p className="lab-note">Affected counts guests directly losing a required resource. Moves include all changes to the original seats. Select a table for a longer search and possible alternatives.</p>
    <div className="lab-risks">{[...rows].sort((a,b)=>severity(b)-severity(a)).map(r=>
      <button type="button" key={r.id} onClick={()=>inspect(r.id)} disabled={blocked}>
        <b>{r.id}</b><span>{r.affected} affected</span>
        <span className={r.status==="INFEASIBLE"?"risk-bad":""}>{r.moves!=null?r.moves+" moves · ":""}{outcome(r.status)}</span><ChevronRight size={16}/>
      </button>)}</div>
  </>;
}
