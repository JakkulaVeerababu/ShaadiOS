import type { Guest, Move } from "./types";

// The planner marks interdependent moves as coordinated. There is no safe
// intermediate seating order for a swap, so expose the whole batch as one stop.
export function movementSteps(moves: Move[]): Move[][] {
  const steps: Move[][] = [];
  for (const move of [...moves].sort((a, b) => a.order - b.order)) {
    const last = steps.at(-1);
    if (move.coordinated && last?.[0].coordinated) last.push(move);
    else steps.push([move]);
  }
  return steps;
}

export function chartAt(guests: Guest[], steps: Move[][], completed: number) {
  const placed = new Map<string, string>();
  for (const step of steps.slice(0, completed))
    for (const move of step)
      for (const id of move.guestIds) placed.set(id, move.to);
  const tables = new Map<string, { seated: number; reserved: number; arrived: number; wheel: number }>();
  let waiting = 0, seated = 0, transferred = 0, first = 0;
  for (const guest of guests) {
    if (!guest.confirmed) continue;
    const id = placed.get(guest.id) ?? guest.table;
    if (!id) { waiting++; continue; }
    const table = tables.get(id) ?? { seated: 0, reserved: 0, arrived: 0, wheel: 0 };
    table.seated++;
    seated++;
    if (guest.locked) table.reserved++;
    if (guest.needsWheelchair) table.wheel++;
    if (id !== guest.table) {
      table.arrived++;
      if (guest.table) transferred++;
      else first++;
    }
    tables.set(id, table);
  }
  return { tables, waiting, seated, transferred, first };
}

interface Point {cx: number; cy: number}

// Table centres are 116 units apart. Travel along the midpoints of the
// aisles rather than drawing the party through intervening tables.
export function aisleRoute(a: Point, b: Point, fromDoor: boolean) {
  const x = Math.sign(b.cx - a.cx), y = Math.sign(b.cy - a.cy);
  if (!y) {
    const top = a.cy - x * 58;
    return `M${a.cx + x * 15} ${a.cy - x * (fromDoor ? 25 : 39)}
      Q${a.cx + 26 * x} ${top} ${a.cx + 43 * x} ${top}
      H${b.cx - 43 * x} Q${b.cx - 26 * x} ${top} ${b.cx - 15 * x} ${b.cy - x * 42}`;
  }
  if (!x) {
    const side = a.cx + y * 58;
    return `M${a.cx + 39 * y} ${a.cy + 15 * y}
      Q${side} ${a.cy + 26 * y} ${side} ${a.cy + 43 * y}
      V${b.cy - 43 * y} Q${side} ${b.cy - 26 * y} ${b.cx + y * 42} ${b.cy - y * 15}`;
  }
  const side = a.cx + x * (fromDoor ? 48 : 58), top = b.cy - y * 58;
  return `M${a.cx + x * (fromDoor ? 21 : 41)} ${a.cy}
    Q${side} ${a.cy} ${side} ${a.cy + 17 * y}
    V${top - 16 * y} Q${side} ${top} ${side + 16 * x} ${top}
    H${b.cx - 16 * x} Q${b.cx} ${top} ${b.cx} ${b.cy - 44 * y}`;
}
