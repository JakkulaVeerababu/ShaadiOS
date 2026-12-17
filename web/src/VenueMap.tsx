import type { KeyboardEvent } from "react";
import { WARMTH_ICON, WARMTH_LABEL } from "./logic";
import type { Move, Table } from "./types";

const CELL = 112;
const PAD = 70;
const R = 38;

interface Props {
  tables: Table[];
  approved: Record<string, number>;
  proposed: Record<string, number> | null;
  changed: Set<string>;
  moves: Move[];
  selected: string | null;
  onSelect: (id: string) => void;
  highlightOnlyChanged: boolean;
}

function centre(t: Table) {
  return { cx: PAD + t.x * CELL + CELL / 2, cy: 30 + t.y * CELL + CELL / 2 };
}

export function VenueMap({ tables, approved, proposed, changed, moves, selected, onSelect, highlightOnlyChanged }: Props) {
  const cols = Math.max(...tables.map((t) => t.x)) + 1;
  const rows = Math.max(...tables.map((t) => t.y)) + 1;
  const width = PAD + cols * CELL + 10;
  const height = 30 + rows * CELL + 10;
  const byId = new Map(tables.map((t) => [t.id, t]));
  const entrance = { cx: 26, cy: 30 + CELL / 2 };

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
      aria-label="Venue map. Each table is a button; the table list below offers the same information."
    >
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" className="arrow-head" />
        </marker>
      </defs>
      <g aria-hidden="true">
        <rect x={4} y={30 + CELL / 2 - 28} width={44} height={56} rx={8} className="entrance" />
        <text x={26} y={30 + CELL / 2 + 4} textAnchor="middle" className="entrance-label">Entry</text>
        <text x={PAD} y={18} className="heater-label">♨ Heaters along the top row</text>
      </g>
      {tables.map((t) => {
        const { cx, cy } = centre(t);
        const before = approved[t.id] ?? 0;
        const after = proposed?.[t.id] ?? before;
        const isChanged = changed.has(t.id);
        const dim = highlightOnlyChanged && proposed && !isChanged;
        const full = after >= t.capacity;
        const label =
          `${t.id}, ${WARMTH_LABEL[t.warmth]}, ${t.wheelchairSpaces} wheelchair place${t.wheelchairSpaces === 1 ? "" : "s"}, ` +
          `${before} of ${t.capacity} seated` +
          (proposed && after !== before ? `, proposed ${after}` : "") +
          (isChanged ? ", changes in proposal" : "");
        return (
          <g
            key={t.id}
            role="button"
            tabIndex={0}
            aria-pressed={selected === t.id}
            aria-label={label}
            className={`tbl ${t.warmth} ${isChanged ? "changed" : ""} ${dim ? "dim" : ""} ${selected === t.id ? "sel" : ""}`}
            onClick={() => onSelect(t.id)}
            onKeyDown={key(t.id)}
          >
            <circle cx={cx} cy={cy} r={R} className="tbl-shape" />
            <text x={cx} y={cy - 12} textAnchor="middle" className="tbl-id">{t.id}</text>
            <text x={cx} y={cy + 6} textAnchor="middle" className={`tbl-occ ${full ? "full" : ""}`}>
              {proposed && after !== before ? `${before}→${after}` : `${before}/${t.capacity}`}
            </text>
            <text x={cx} y={cy + 22} textAnchor="middle" className="tbl-meta">
              {WARMTH_ICON[t.warmth]}
              {t.wheelchairSpaces > 0 ? ` ♿${t.wheelchairSpaces}` : ""}
            </text>
          </g>
        );
      })}
      <g aria-hidden="true">
        {moves.map((m) => {
          const to = byId.get(m.to);
          if (!to) return null;
          const a = m.from ? centre(byId.get(m.from)!) : entrance;
          const b = centre(to);
          const dx = b.cx - a.cx;
          const dy = b.cy - a.cy;
          const len = Math.hypot(dx, dy) || 1;
          const sx = a.cx + (dx / len) * (m.from ? R + 2 : 22);
          const sy = a.cy + (dy / len) * (m.from ? R + 2 : 0);
          const ex = b.cx - (dx / len) * (R + 4);
          const ey = b.cy - (dy / len) * (R + 4);
          const bend = m.from ? 26 : 0;
          const mx = (sx + ex) / 2 - (dy / len) * bend;
          const my = (sy + ey) / 2 + (dx / len) * bend;
          return (
            <g key={`${m.order}`} className={`move ${m.firstAssignment ? "arrival" : ""}`}>
              <path d={`M${sx},${sy} Q${mx},${my} ${ex},${ey}`} markerEnd="url(#arrow)" />
              <circle cx={(sx + 2 * mx + ex) / 4} cy={(sy + 2 * my + ey) / 4} r={11} className="move-badge" />
              <text x={(sx + 2 * mx + ex) / 4} y={(sy + 2 * my + ey) / 4 + 4} textAnchor="middle" className="move-num">
                {m.order}
              </text>
            </g>
          );
        })}
      </g>
    </svg>
  );
}
