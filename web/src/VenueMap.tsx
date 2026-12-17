import type { KeyboardEvent } from "react";
import { WARMTH_LABEL } from "./logic";
import type { Move, Table } from "./types";

const CELL = 116;
const PAD_X = 78;
const PAD_Y = 34;
const R = 27;
const SEAT_R = 5.2;
const SEAT_RING = R + 12;

interface Props {
  tables: Table[];
  approved: Record<string, number>;
  proposed: Record<string, number> | null;
  leaving: Record<string, number>;
  arriving: Record<string, number>;
  changed: Set<string>;
  moves: Move[];
  selected: string | null;
  onSelect: (id: string) => void;
  highlightOnlyChanged: boolean;
  alerts?: Set<string>;
}

function centre(t: Table) {
  return { cx: PAD_X + t.x * CELL + CELL / 2, cy: PAD_Y + t.y * CELL + CELL / 2 };
}

type Seat = "taken" | "arriving" | "empty" | "wheel-empty" | "over";

function seatsFor(t: Table, stay: number, arriving: number): Seat[] {
  const out: Seat[] = [];
  const total = Math.max(t.capacity, stay + arriving);
  for (let i = 0; i < total; i++) {
    if (i >= t.capacity) out.push("over");
    else if (i < stay) out.push("taken");
    else if (i < stay + arriving) out.push("arriving");
    else out.push("empty");
  }
  // Wheelchair places sit at the bottom of the ring; mark the empty ones.
  for (let w = 0; w < t.wheelchairSpaces; w++) {
    const idx = Math.floor(t.capacity / 2) + w;
    if (out[idx] === "empty") out[idx] = "wheel-empty";
  }
  return out;
}

export function VenueMap(p: Props) {
  const { tables, approved, proposed, leaving, arriving, changed, moves, selected, onSelect, highlightOnlyChanged } = p;
  const alerts = p.alerts ?? new Set<string>();
  const cols = Math.max(...tables.map((t) => t.x)) + 1;
  const rows = Math.max(...tables.map((t) => t.y)) + 1;
  const width = PAD_X + cols * CELL + 16;
  const floorBottom = PAD_Y + rows * CELL;
  const height = floorBottom + 78;
  const floor = { x: PAD_X - 8, y: PAD_Y - 16, w: cols * CELL + 16, h: rows * CELL + 22 };
  const stageW = Math.min(3 * CELL, floor.w - 40);
  const stage = { x: floor.x + (floor.w - stageW) / 2, y: floorBottom + 22, w: stageW, h: 40 };
  const lights = Array.from({ length: Math.floor(floor.w / 22) }, (_, i) => floor.x + 11 + i * 22);
  const byId = new Map(tables.map((t) => [t.id, t]));
  const entrance = { cx: 30, cy: PAD_Y + CELL / 2 };

  const key = (id: string) => (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelect(id);
    }
  };

  return (
    <svg
      className="venue"
      viewBox={`0 0 ${width} ${height}`}
      role="group"
      aria-label="Floor plan. Each table is a button; the table list offers the same information."
    >
      <defs>
        <radialGradient id="halo" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#f5b54a" stopOpacity="0.42" />
          <stop offset="60%" stopColor="#f5b54a" stopOpacity="0.12" />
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
        <pattern id="floorTile" width="22" height="22" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="22" height="22" fill="none" />
          <rect x="10" y="10" width="2" height="2" fill="#c9a96a" opacity="0.22" />
        </pattern>
        <linearGradient id="floorWash" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fffaf0" />
          <stop offset="100%" stopColor="#f7eedc" />
        </linearGradient>
        <linearGradient id="stageGrad" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#8c5a06" />
          <stop offset="50%" stopColor="#d4961c" />
          <stop offset="100%" stopColor="#8c5a06" />
        </linearGradient>
        <radialGradient id="bulb" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#fff3c4" />
          <stop offset="55%" stopColor="#f5c04a" />
          <stop offset="100%" stopColor="#f5c04a" stopOpacity="0" />
        </radialGradient>
        <marker id="arrow" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" className="arrow-head" />
        </marker>
      </defs>

      <g aria-hidden="true" className="hall-decor">
        <rect x={floor.x} y={floor.y} width={floor.w} height={floor.h} rx={26} fill="url(#floorWash)" className="floor" />
        <rect x={floor.x} y={floor.y} width={floor.w} height={floor.h} rx={26} fill="url(#floorTile)" />
        <path d={`M${floor.x + 8},${floor.y + 2} ${lights.map((x, i) => `Q${x - 11},${floor.y + (i % 2 ? 9 : 12)} ${x},${floor.y + 4}`).join(" ")}`} className="light-string" />
        {lights.map((x, i) => (
          <circle key={`l${i}`} cx={x} cy={floor.y + 5} r={4.2} fill="url(#bulb)" className="bulb" style={{ animationDelay: `${(i % 7) * 0.45}s` }} />
        ))}
        <rect x={stage.x} y={stage.y} width={stage.w} height={stage.h} rx={20} fill="url(#stageGrad)" className="stage" />
        <rect x={stage.x + 5} y={stage.y + 5} width={stage.w - 10} height={stage.h - 10} rx={15} className="stage-inner" />
        <text x={stage.x + stage.w / 2} y={stage.y + 25} textAnchor="middle" className="stage-label">STAGE · MANDAP</text>
      </g>

      <g aria-hidden="true">
        <rect x={8} y={entrance.cy - 30} width={44} height={60} rx={22} className="entrance" />
        <text x={entrance.cx} y={entrance.cy - 3} textAnchor="middle" className="entrance-label">ENTRY</text>
        <text x={entrance.cx} y={entrance.cy + 11} textAnchor="middle" className="entrance-glyph">↦</text>
        {tables.filter((t) => t.warmth === "warm").map((t) => {
          const { cx, cy } = centre(t);
          return (
            <g key={`h-${t.id}`}>
              <circle cx={cx} cy={cy} r={58} fill="url(#halo)" className="halo" />
              <g className="heater" transform={`translate(${cx - 50}, ${cy - 50})`}>
                <rect x={-8} y={-8} width={16} height={16} rx={5} />
                <path d="M0,-4.5 C2.8,-1.5 3.6,0.6 3.6,2 C3.6,4.2 1.9,5.4 0,5.4 C-1.9,5.4 -3.6,4.2 -3.6,2 C-3.6,0.4 -2.4,-0.6 -1.6,-1.6 C-1.4,0 -0.6,0.8 0.2,0.8 C0.2,-1 -0.6,-2.6 0,-4.5 Z" />
              </g>
            </g>
          );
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
        const dim = !!(highlightOnlyChanged && proposed && !isChanged);
        const seats = seatsFor(t, proposed ? before - out : before, proposed ? inn : 0);
        const fill = t.warmth === "warm" ? "url(#tableWarm)" : t.warmth === "sheltered" ? "url(#tableSheltered)" : "url(#tableDraughty)";
        const label =
          `${t.id}, ${WARMTH_LABEL[t.warmth]}, ${t.wheelchairSpaces} wheelchair place${t.wheelchairSpaces === 1 ? "" : "s"}, ` +
          `${before} of ${t.capacity} seated` + (isAlert ? ", needs attention" : "") +
          (proposed && after !== before ? `, proposed ${after}: ${out} leave, ${inn} arrive` : "");
        return (
          <g
            key={t.id}
            role="button"
            tabIndex={0}
            aria-pressed={selected === t.id}
            aria-label={label}
            className={`tbl ${t.warmth} ${isChanged ? "changed" : ""} ${isAlert ? "alert" : ""} ${t.capacity === 0 ? "closed" : ""} ${dim ? "dim" : ""} ${selected === t.id ? "sel" : ""}`}
            onClick={() => onSelect(t.id)}
            onKeyDown={key(t.id)}
          >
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
                  r={SEAT_R}
                  className={`seat ${s}`}
                />
              );
            })}
            <circle cx={cx} cy={cy} r={R} fill={fill} className="tbl-shape" filter="url(#lift)" />
            <text x={cx} y={cy - 3} textAnchor="middle" className="tbl-id">{t.id}</text>
            <text x={cx} y={cy + 12} textAnchor="middle" className="tbl-occ">
              {proposed && after !== before ? `${before}→${after}` : `${before}/${t.capacity}`}
            </text>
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
        {moves.map((m) => {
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
            my = Math.min(a.cy, b.cy) - (70 + 0.26 * Math.abs(b.cx - a.cx));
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
