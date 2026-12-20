import type { KeyboardEvent } from "react";
import { WARMTH_LABEL } from "./logic";
import type { Move, Table } from "./types";

const CELL = 116;
const PAD_X = 78;
const PAD_Y = 34;
const R = 27;
const SEAT_R = 4.6;
const SEAT_RING = R + 11;
const FLAME = "M0,-4.5 C2.8,-1.5 3.6,0.6 3.6,2 C3.6,4.2 1.9,5.4 0,5.4 C-1.9,5.4 -3.6,4.2 -3.6,2 C-3.6,0.4 -2.4,-0.6 -1.6,-1.6 C-1.4,0 -0.6,0.8 0.2,0.8 C0.2,-1 -0.6,-2.6 0,-4.5 Z";

export type HallLayer = "seating" | "warmth" | "access" | "space";

interface Props {
  presentation?: boolean;
  layer?: HallLayer;
  tables: Table[];
  approved: Record<string, number>;
  proposed: Record<string, number> | null;
  wheelchairUse: Record<string, number>;
  leaving: Record<string, number>;
  arriving: Record<string, number>;
  changed: Set<string>;
  moves: Move[];
  selected: string | null;
  onSelect: (id: string) => void;
  highlightOnlyChanged: boolean;
  alerts?: Set<string>;
}

export const entrance = { cx: 30, cy: PAD_Y + CELL / 2 };

export function centre(t: Table) {
  return { cx: PAD_X + t.x * CELL + CELL / 2, cy: PAD_Y + t.y * CELL + CELL / 2 };
}

type Seat = "taken" | "arriving" | "empty" | "wheel-empty" | "over";

export function seatsFor(t: Table, stay: number, arriving: number, wheelchairUse: number): Seat[] {
  const out: Seat[] = [];
  const total = Math.max(t.capacity, stay + arriving);
  for (let i = 0; i < total; i++) {
    if (i >= t.capacity) out.push("over");
    else if (i < stay) out.push("taken");
    else if (i < stay + arriving) out.push("arriving");
    else out.push("empty");
  }
  // Accessible positions are included in usable capacity. Reserve actual vacancies first.
  let available = t.wheelchairSpaces - wheelchairUse;
  for (let i = out.length - 1; i >= 0 && available > 0; i--) {
    if (out[i] === "empty") { out[i] = "wheel-empty"; available--; }
  }
  return out;
}

export function VenueMap(p: Props) {
  const { tables, approved, proposed, leaving, arriving, changed, moves, selected, onSelect, highlightOnlyChanged } = p;
  const alerts = p.alerts ?? new Set<string>();
  const layer=p.layer??"seating";
  const cols = Math.max(...tables.map((t) => t.x)) + 1;
  const rows = Math.max(...tables.map((t) => t.y)) + 1;
  const width = PAD_X + cols * CELL + 16;
  const floorBottom = PAD_Y + rows * CELL;
  const height = floorBottom + 78;
  const floor = { x: PAD_X - 8, y: PAD_Y - 16, w: cols * CELL + 16, h: rows * CELL + 22 };
  const stageW = Math.min(3 * CELL, floor.w - 40);
  const stage = { x: floor.x + (floor.w - stageW) / 2, y: floorBottom + 22, w: stageW, h: 40 };
  const byId = new Map(tables.map((t) => [t.id, t]));

  const key = (id: string) => (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelect(id);
    }
  };

  return (
    <svg
      className={"venue layer-"+layer}
      viewBox={`0 0 ${width} ${height}`}
      role="group"
      aria-label="Floor plan. Each table is a button; the table list offers the same information."
    >
      <defs>
        <radialGradient id="halo" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#f5b54a" stopOpacity="0.26" />
          <stop offset="60%" stopColor="#f5b54a" stopOpacity="0.08" />
          <stop offset="100%" stopColor="#f5b54a" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="tableWarm" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff6e6" />
          <stop offset="100%" stopColor="#f7e2bd" />
        </linearGradient>
        <linearGradient id="tableSheltered" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fffdf8" />
          <stop offset="100%" stopColor="#efe8db" />
        </linearGradient>
        <linearGradient id="tableDraughty" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fbfbf7" />
          <stop offset="100%" stopColor="#e4e5dc" />
        </linearGradient>
        <filter id="lift" x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="2" stdDeviation="2.2" floodColor="#5a4320" floodOpacity="0.16" />
        </filter>
        <linearGradient id="floorWash" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fffaf0" />
          <stop offset="100%" stopColor="#f7eedc" />
        </linearGradient>
        <linearGradient id="stageGrad" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#8c5a06" />
          <stop offset="50%" stopColor="#d4961c" />
          <stop offset="100%" stopColor="#8c5a06" />
        </linearGradient>
        <marker id="arrow" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" className="arrow-head" />
        </marker>
      </defs>

      <g aria-hidden="true" className="hall-decor">
        <rect x={floor.x} y={floor.y} width={floor.w} height={floor.h} rx={22} fill="url(#floorWash)" className="floor" />
        <rect x={floor.x+5} y={floor.y+5} width={floor.w-10} height={floor.h-10} rx={18} className="hall-inlay" />
        {Array.from({length:Math.max(0,rows-1)},(_,row)=>Array.from({length:Math.max(0,cols-1)},(_,col)=>
          <path key={row+"-"+col} className="aisle-star" transform={`translate(${PAD_X+(col+1)*CELL},${PAD_Y+(row+1)*CELL})`} d="M0 -4 Q0 0 4 0 Q0 0 0 4 Q0 0 -4 0 Q0 0 0 -4Z"/>))}
        <rect x={floor.x + 0.5} y={floor.y + 0.5} width={floor.w - 1} height={floor.h - 1} rx={25} className="floor-inner" />
        <rect x={stage.x} y={stage.y} width={stage.w} height={stage.h} rx={20} fill="url(#stageGrad)" className="stage" />
        <rect x={stage.x + 5} y={stage.y + 5} width={stage.w - 10} height={stage.h - 10} rx={15} className="stage-inner" />
        <text x={stage.x + stage.w / 2} y={stage.y + 25} textAnchor="middle" className="stage-label">{cols < 2 ? "STAGE" : "STAGE  /  MANDAP"}</text>
      </g>

      <g aria-hidden="true">
        <rect x={8} y={entrance.cy - 30} width={44} height={60} rx={22} className="entrance" />
        <text x={entrance.cx} y={entrance.cy - 3} textAnchor="middle" className="entrance-label">ENTRY</text>
        <text x={entrance.cx} y={entrance.cy + 11} textAnchor="middle" className="entrance-glyph">↦</text>
        {tables.filter((t) => t.warmth === "warm").map((t) => {
          const { cx, cy } = centre(t);
          return <circle key={`h-${t.id}`} cx={cx} cy={cy} r={50} fill="url(#halo)" className="halo" />;
        })}
      </g>

      {tables.map((t) => {
        const { cx, cy } = centre(t);
        const before = approved[t.id] ?? 0;
        const after = proposed?.[t.id] ?? before;
        const out = leaving[t.id] ?? 0;
        const inn = arriving[t.id] ?? 0;
        const isChanged = changed.has(t.id);
        const isAlert = alerts.has(t.id);
        const open = after < t.capacity;
        const available=Math.max(0,t.capacity-after);
        const accessible=Math.min(available, Math.max(0,t.wheelchairSpaces-(p.wheelchairUse[t.id]??0)));
        const focus=layer==="access"?accessible>0:layer==="space"?open:layer==="warmth"?t.warmth==="warm"&&t.capacity>0:false;
        const metric = !t.capacity ? "Closed" :
          layer==="access"? (t.wheelchairSpaces ? accessible+" free" : "—") :
          layer==="space"? (available ? available+" free":"Full") :
          layer==="warmth"? (t.warmth==="warm"?"Warm":t.warmth==="sheltered"?"Sheltered":"Draughty") : null;
        const quiet = !open && !isChanged && !isAlert && selected !== t.id;
        const dim = !!(highlightOnlyChanged && changed.size && proposed && !isChanged && selected !== t.id);
        const seats = seatsFor(t, proposed ? before - out : before, proposed ? inn : 0, p.wheelchairUse[t.id] ?? 0);
        const fill = t.warmth === "warm" ? "url(#tableWarm)" : t.warmth === "sheltered" ? "url(#tableSheltered)" : "url(#tableDraughty)";
        const label =
          `${t.id}, ${WARMTH_LABEL[t.warmth]}, ${t.wheelchairSpaces} wheelchair place${t.wheelchairSpaces === 1 ? "" : "s"}, ` +
          `${before} of ${t.capacity} seated` + (isAlert ? ", needs attention" : "") +
          (proposed && isChanged ? `, proposed ${after}: ${out} leave, ${inn} arrive` : "")+
          (layer==="access" ? ", "+accessible+" free wheelchair places" : layer==="space" ? ", "+available+" free places" : "");
        return (
          <g
            key={t.id}
            role="button"
            tabIndex={0}
            aria-pressed={selected === t.id}
            aria-label={label}
            className={`tbl ${t.warmth} ${focus?"standout":""} ${isChanged ? "changed" : ""} ${isAlert ? "alert" : ""} ${t.capacity === 0 ? "closed" : ""} ${quiet ? "quiet" : "open"} ${dim ? "dim" : ""} ${selected === t.id ? "sel" : ""}`}
            onClick={() => onSelect(t.id)}
            onKeyDown={key(t.id)}
          >
            <title>{t.id} · {WARMTH_LABEL[t.warmth]} · {after}/{t.capacity} seats · {accessible} free wheelchair places</title>
            <circle cx={cx} cy={cy} r={SEAT_RING + 9} className="hit" />
            {isChanged && <circle cx={cx} cy={cy} r={SEAT_RING + 8} className="change-ring" />}
            {isAlert && !isChanged && <circle cx={cx} cy={cy} r={SEAT_RING + 8} className="alert-ring" />}
            {seats.map((s, i) => {
              const a = (-90 + (360 / seats.length) * i) * (Math.PI / 180);
              return (
                <circle
                  key={i}
                  cx={cx + SEAT_RING * Math.cos(a)}
                  cy={cy + SEAT_RING * Math.sin(a)}
                  r={Math.min(SEAT_R, 98 / seats.length)}
                  className={`seat ${s}`}
                />
              );
            })}
            <circle cx={cx} cy={cy} r={R} fill={fill} className="tbl-shape" filter="url(#lift)" />
            {p.presentation && <text className="projected-id" x={cx} y={cy+10} textAnchor="middle"
              aria-hidden textLength={t.id.length>2?66:undefined} lengthAdjust="spacingAndGlyphs">
              {t.id.length>5?t.id.slice(0,4)+"…":t.id}
            </text>}
            {(() => {
              const occ = metric ?? (proposed && after !== before ? `${before}→${after}`
                : open ? `${available} free`
                : isAlert ? `${before}/${t.capacity}` : "");
              const warm = t.warmth === "warm";
              const idY = occ ? cy + (warm ? 5 : -1) : cy + (warm ? 8 : 4.5);
              return (
                <>
                  {warm && <path d={FLAME} transform={`translate(${cx}, ${idY - (occ ? 19 : 20)}) scale(0.82)`} className="tbl-flame" />}
                  <text x={cx} y={idY} textAnchor="middle" className="tbl-id" textLength={t.id.length > 5 ? 44 : undefined} lengthAdjust="spacingAndGlyphs">{t.id.length > 7 ? t.id.slice(0,6) + "…" : t.id}</text>
                  {occ && <text x={cx} y={idY + 12} textAnchor="middle" className={`tbl-occ ${open && !proposed ? "free" : ""}`}>{occ}</text>}
                </>
              );
            })()}
            {isAlert && !proposed && (
              <g className="alert-badge">
                <circle cx={cx + R - 2} cy={cy - R + 2} r={9} />
                <text x={cx + R - 2} y={cy - R + 6} textAnchor="middle">!</text>
              </g>
            )}
            {proposed && (out > 0 || inn > 0) && (
              <g className="delta">
                <rect x={cx - (out && inn ? 23 : 13)} y={cy + SEAT_RING + 9} width={out && inn ? 46 : 26} height={17} rx={8.5} />
                <text x={cx} y={cy + SEAT_RING + 21} textAnchor="middle">
                  {[out ? `−${out}` : "", inn ? `+${inn}` : ""].filter(Boolean).join(" ")}
                </text>
              </g>
            )}
          </g>
        );
      })}

      <g aria-hidden="true" className="moves-layer">
        {(moves.length > 10 ? moves.filter(m => selected && (m.to === selected || m.from === selected)).slice(0, 6) : moves).map((m) => {
          const to = byId.get(m.to);
          if (!to) return null;
          const a = m.from ? centre(byId.get(m.from)!) : entrance;
          const b = centre(to);
          // Arc over neighbouring tables (or below, from the entry) so the path and badge stay clear of seats.
          const sameRow = Math.abs(b.cy - a.cy) < 10;
          let mx: number, my: number;
          if (!m.from) {
            mx = (a.cx + b.cx) / 2;
            my = b.cy + 88;
          } else if (sameRow) {
            mx = (a.cx + b.cx) / 2;
            my = Math.min(a.cy, b.cy) - Math.min(112, 70 + 0.26 * Math.abs(b.cx - a.cx));
          } else {
            const dx0 = b.cx - a.cx, dy0 = b.cy - a.cy, l0 = Math.hypot(dx0, dy0) || 1;
            mx = (a.cx + b.cx) / 2 - (dy0 / l0) * 46;
            my = (a.cy + b.cy) / 2 + (dx0 / l0) * 46;
          }
          const toward = (from: { cx: number; cy: number }, r: number) => {
            const vx = mx - from.cx, vy = my - from.cy, l = Math.hypot(vx, vy) || 1;
            return { x: from.cx + (vx / l) * r, y: from.cy + (vy / l) * r };
          };
          const s0 = m.from ? toward(a, SEAT_RING + 9) : { x: a.cx + 14, y: a.cy + 26 };
          const e0 = toward(b, SEAT_RING + 11);
          const sx = s0.x, sy = s0.y, ex = e0.x, ey = e0.y;
          const bx = (sx + 2 * mx + ex) / 4;
          const by = (sy + 2 * my + ey) / 4;
          return (
            <g key={m.order} className={`move ${m.firstAssignment ? "arrival" : ""}`} style={{ animationDelay: `${m.order * 120}ms` }}>
              <path d={`M${sx},${sy} Q${mx},${my} ${ex},${ey}`} className="move-under" />
              <path d={`M${sx},${sy} Q${mx},${my} ${ex},${ey}`} markerEnd="url(#arrow)" className="move-line" />
              <circle cx={bx} cy={by} r={11.5} className="move-badge" />
              <text x={bx} y={by + 4} textAnchor="middle" className="move-num">{m.order}</text>
            </g>
          );
        })}
      </g>
    </svg>
  );
}
