import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, ChevronLeft, ChevronRight, Pause, Play, RotateCcw, Route, X } from "lucide-react";
import { centre, entrance, seatsFor } from "./VenueMap";
import { aisleRoute, chartAt, movementSteps } from "./movementSteps";
import { groupName } from "./logic";
import { repeatedNames } from "./arrivals";
import type { EventView, Move, Proposal, Table } from "./types";
import "./movement-replay.css";

const STEP_MS = 3600;
const motionSetting = "(prefers-reduced-motion: reduce)";

export function MovementReplay({ev, proposal}: {ev: EventView; proposal: Proposal}) {
  const [open, setOpen] = useState(false);
  const steps = useMemo(() => movementSteps(proposal.moves ?? []), [proposal.moves]);
  if (!steps.length || ev.revision !== proposal.baseRevision || ev.eventId !== proposal.eventId) return null;
  return (
    <>
      <button type="button" className="replay-launch" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <span className="replay-icon"><Play size={15} fill="currentColor" aria-hidden /></span>
        <span>Preview moves <small>{steps.length} {steps.length === 1 ? "step" : "steps"} · Compare seating</small></span>
        <ChevronRight size={17} aria-hidden />
      </button>
      {open && <Preview ev={ev} steps={steps} close={() => setOpen(false)} />}
    </>
  );
}

function Preview({ev, steps, close}: {ev: EventView; steps: Move[][]; close: () => void}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [position, setPosition] = useState(0);
  const [reset, setReset] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [allTables, setAllTables] = useState(false);
  const [reduced, setReduced] = useState(() => window.matchMedia?.(motionSetting).matches ?? false);
  const titleId = useId();
  const current = steps[position];
  const chart = useMemo(() => chartAt(ev.guests, steps, position), [ev.guests, steps, position]);
  const upcoming = useMemo(() => current && chartAt(ev.guests, steps, position + 1), [ev.guests, steps, position, current]);
  const duplicates = useMemo(() => repeatedNames(ev.guests), [ev.guests]);
  const plan = useMemo(() => steps.flat(), [steps]);

  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  useEffect(() => {
    const preference = window.matchMedia?.(motionSetting);
    const update = () => setReduced(!!preference?.matches);
    const pause = () => { if (document.hidden) setPlaying(false); };
    preference?.addEventListener("change", update);
    document.addEventListener("visibilitychange", pause);
    return () => {
      preference?.removeEventListener("change", update);
      document.removeEventListener("visibilitychange", pause);
    };
  }, []);

  const seek = (step: number) => {
    setPlaying(false);
    if (step === position) setReset(value => value + 1);
    setPosition(step);
  };
  const advance = () => {
    setPosition(position + 1);
    if (position + 1 === steps.length) setPlaying(false);
  };
  const toggle = () => {
    if (!current) setPosition(0);
    setPlaying(!playing);
  };
  const playText = playing ? "Pause" : current ? "Play" : "Replay";
  const stage = position === 0 ? "Before" : !current ? "After" : `After step ${position}`;

  return (
    <dialog ref={dialog} className="replay-modal" aria-labelledby={titleId}
      onKeyDown={e => e.stopPropagation()}
      onCancel={e => { e.preventDefault(); e.stopPropagation(); close(); }}
      onClick={e => { if (e.currentTarget === e.target) close(); }}>
      <div className="replay-body">
        <header>
          <div><span className="kicker">Proposal preview · Revision {ev.revision}</span>
            <h2 id={titleId}>Rehearse the moves</h2></div>
          <button type="button" className="replay-close" aria-label="Close preview" onClick={close}><X size={20} /></button>
        </header>
        <div className="replay-work">
          <div className="replay-stage">
            <div className="replay-stats">
              <strong>{chart.seated} seated</strong>
              <span>{chart.waiting} waiting</span>
              <button type="button" aria-pressed={allTables} onClick={() => setAllTables(v => !v)}>
                {allTables ? "Focus routes" : "Full hall"}
              </button>
            </div>
            <RouteMap key={position + "-" + reset} tables={ev.tables} plan={plan} active={current}
              chart={chart} allTables={allTables} reduced={reduced} playing={playing} onFinish={advance} />
            <div className="replay-legend">
              <span>Seated</span><span>Promised</span><span>Arrived</span><span>Free</span>
            </div>
          </div>
          <div className="replay-controls">
            <div className="replay-slider">
              <button type="button" onClick={() => seek(0)}>Before</button>
              <input type="range" min={0} max={steps.length} step={1} value={position}
                aria-label="Compare seating before and after each step"
                aria-valuetext={`${stage}, ${chart.seated} seated and ${chart.waiting} waiting`}
                onChange={e => seek(e.currentTarget.valueAsNumber)} />
              <button type="button" onClick={() => seek(steps.length)}>After</button>
            </div>
            <div className="replay-buttons">
              <button type="button" aria-label="Restart preview" title="Restart" onClick={() => seek(0)}>
                <RotateCcw size={17} />
              </button>
              <button type="button" aria-label="Previous step" title="Previous step" disabled={!position} onClick={() => seek(position - 1)}>
                <ChevronLeft size={19} />
              </button>
              <button type="button" className="replay-toggle" onClick={toggle}>
                {playing ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}{playText}
              </button>
              <button type="button" aria-label="Next step" title="Next step" disabled={!current} onClick={() => seek(position + 1)}>
                <ChevronRight size={19} />
              </button>
              <span aria-label={`${position} of ${steps.length} steps complete`}>{position}/{steps.length} done</span>
            </div>
            {reduced && <small>Reduced motion · Static steps</small>}
          </div>
          <div className="replay-note" aria-live="polite" aria-atomic="true">
            {current ? <>
              <span className="kicker">{playing ? "Playing" : "Preview"} · Step {position + 1} of {steps.length}</span>
              {current[0].coordinated && <p className="replay-alert">Coordinated change. Meet the organiser and move these parties together.</p>}
              <div className="replay-parties" key={position} role="region" aria-label="Parties in this step" tabIndex={0}>
                {current.map(move => <section key={move.order}>
                  <h3>{groupName(move.groupId, ev.groupNames)}</h3>
                  <div className="replay-trip">
                    <b>{move.from ?? "Entry"}</b><ArrowRight size={16} aria-label="to" /><b>{move.to}</b>
                    <small>{move.count} {move.count === 1 ? "guest" : "guests"}</small>
                  </div>
                  <p>{move.reason}</p>
                  <p className="replay-people">{move.labels.map((name, i) =>
                    duplicates.count(name) > 1 ? name + " (" + move.guestIds[i] + ")" : name).join(" · ")}</p>
                </section>)}
              </div>
              <div className="replay-changes">
                <strong>After this step</strong>
                {Array.from(new Set(current.flatMap(move => [move.from, move.to]))).map(id =>
                  <span key={id === null ? "-" : "+" + id}>
                    {id ?? "Waiting"}
                    <b>{id === null ? chart.waiting : chart.tables.get(id)?.seated ?? 0}
                      {" → "}{id === null ? upcoming.waiting : upcoming.tables.get(id)?.seated ?? 0}</b>
                  </span>)}
              </div>
            </> : <>
              <span className="kicker">After all {steps.length} {steps.length === 1 ? "step" : "steps"}</span>
              <h3>{chart.seated} guests seated</h3>
              <dl>{[[chart.transferred, "Change tables"], [chart.first, "First assignments"],
                [chart.seated - chart.transferred - chart.first, "Keep their tables"]].map(([n, label]) =>
                <div key={label}><dt>{label}</dt><dd>{n}</dd></div>)}</dl>
              <button type="button" className="btn btn-secondary" onClick={close}>Return to proposal</button>
            </>}
          </div>
        </div>
        <footer><Route size={16} aria-hidden /> This is a preview of proposed changes. Use the approved usher sheet for live directions.</footer>
      </div>
    </dialog>
  );
}

type MapProps = {
  tables: Table[]; plan: Move[]; active?: Move[]; chart: ReturnType<typeof chartAt>;
  allTables: boolean; playing: boolean; reduced: boolean; onFinish: () => void;
};

function RouteMap({tables, plan, active, chart, allTables, playing, reduced, onFinish}: MapProps) {
  const root = useRef<SVGSVGElement>(null);
  const elapsed = useRef(0);
  const marker = useId();
  const coords = new Map(tables.map(t => [t.id, centre(t)]));
  const routes = (active ?? []).map(m => ({
    move: m, d: aisleRoute(m.from ? coords.get(m.from)! : entrance, coords.get(m.to)!, !m.from),
  }));
  const participants = new Set((active ?? []).flatMap(m => [m.from, m.to]));
  const touched = new Set(plan.flatMap(m => [m.from, m.to]));
  const focus = !allTables && active && touched.size > 7 ? participants : touched;
  const include = (t: Table) => allTables || focus.has(t.id);
  const points = tables.filter(include).map(centre);
  if (allTables || focus.has(null)) points.push(entrance);
  const minX = Math.min(...points.map(p => p.cx)) - 77;
  const minY = Math.min(...points.map(p => p.cy)) - 82;
  const width = Math.max(...points.map(p => p.cx)) + 77 - minX;
  const height = Math.max(...points.map(p => p.cy)) + 82 - minY;

  // Animate only the moving party markers. Never interpolate occupancies
  // between valid steps. Pause/resume keeps the actual distance travelled.
  useLayoutEffect(() => {
    if (!playing || !active || !root.current) return;
    const paths = [...root.current.querySelectorAll<SVGPathElement>(".replay-route")];
    const badges = [...root.current.querySelectorAll<SVGGElement>(".replay-party")];
    const lengths = paths.map(path => path.getTotalLength?.() ?? 0);
    const started = performance.now() - elapsed.current;
    let frame: number;
    const tick = (now: number) => {
      elapsed.current = now - started;
      const t = Math.min(1, Math.max(0, (elapsed.current / STEP_MS - 0.08) / 0.78));
      const progress = t * t * (3 - 2 * t);
      if (!reduced) paths.forEach((path, i) => {
        if (!lengths[i]) return;
        const point = path.getPointAtLength(lengths[i] * progress);
        badges[i].setAttribute("transform", `translate(${point.x} ${point.y})`);
        badges[i].setAttribute("opacity", String(Math.min(1, t * 10, (1 - t) * 10)));
      });
      if (elapsed.current >= STEP_MS) onFinish();
      else frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [active, onFinish, playing, reduced]);

  return (
    <svg className="replay-map" viewBox={`${minX} ${minY} ${width} ${height}`}
      role="img" aria-label={`${allTables ? "Hall" : "Route"} preview, ` +
        tables.filter(include).map(t => `${t.id} seats ${chart.tables.get(t.id)?.seated ?? 0} of ${t.capacity}`).join(", ")} ref={root}>
      <defs>
        <marker id={marker} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto">
          <path d="M0,0 L10,5 L0,10 Z" fill="#ffd682" />
        </marker>
      </defs>
      {(allTables || focus.has(null)) && <g transform={`translate(${entrance.cx} ${entrance.cy})`}>
        <rect x={-23} y={-20} width={46} height={40} rx={12} fill="#143c34" stroke="#a0bcae" />
        <text y={4}>Entry</text>
      </g>}
      {tables.map(t => {
        const {cx, cy} = coords.get(t.id)!;
        if (cx < minX || cx > minX + width || cy < minY || cy > minY + height) return null;
        const data = chart.tables.get(t.id);
        const {seated = 0, arrived = 0, reserved = 0, wheel = 0} = data ?? {};
        const seats = seatsFor(t, seated - arrived, arrived, wheel);
        const selected = participants.has(t.id);
        return <g key={t.id} transform={`translate(${cx} ${cy})`} opacity={selected || !active ? 1 : touched.has(t.id) ? .72 : .35}>
          {selected && <circle r={45} fill="none" stroke="#fff0ba" strokeWidth=".9" strokeDasharray="2 3" />}
          <circle r={28} stroke={t.warmth === "warm" ? "#e3bc74" : "#8eb7a5"} fill={selected ? "#f9eee0" : "#194d42"}/>
          {seats.map((s, i) => {
            const angle = i * 2 * Math.PI / seats.length - Math.PI / 2;
            return <circle key={i} className={`rp-seat ${i < reserved && s !== "over" ? "reserved" : s}`}
              cx={37 * Math.cos(angle)} cy={37 * Math.sin(angle)} r={Math.min(4.5, 95 / seats.length)} />;
          })}
          <text y={-2} className={selected ? "rp-dark" : ""} textLength={t.id.length > 5 ? 43 : undefined}
            lengthAdjust="spacingAndGlyphs">{t.id.length > 7 ? t.id.slice(0,6)+"…" : t.id}</text>
          <text y={13} className={selected ? "rp-dark rp-total" : "rp-total"}>{seated}/{t.capacity}</text>
        </g>;
      })}
      {routes.map(({move, d}) => <path key={move.order} d={d} className="replay-route" fill="none"
        strokeWidth={2.2} strokeDasharray="4 3" stroke="#ffd682" markerEnd={`url(#${marker})`} />)}
      {!reduced && routes.map(({move}) => <g key={move.order} className="replay-party" opacity={0}>
        <rect x={-16} y={-10} width={32} height={20} rx={10} fill="#ffd682" stroke="#143b33" />
        <circle cx={-7} cy={-3} r={2.5} fill="#15392f" />
        <path d="M-11 5 v-1 a4 4 0 0 1 8 0 v1Z" fill="#15392f" />
        <text className="rp-dark rp-total" x={6} y={3.5}>{move.count}</text>
      </g>)}
    </svg>
  );
}
