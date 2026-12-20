import { useEffect, useMemo, useRef, useState } from "react";

const reduced = () =>
  typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A number that eases from its previous value (or `start`) to the new one. */
export function CountUp({ value, ms = 650, start }: { value: number; ms?: number; start?: number }) {
  const [shown, setShown] = useState(start ?? value);
  const from = useRef(start ?? value);
  useEffect(() => {
    // `from` follows what is on screen, so an interrupted animation resumes smoothly.
    const start = from.current;
    if (start === value || reduced()) {
      from.current = value;
      setShown(value);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      const e = 1 - Math.pow(1 - k, 3);
      const v = Math.round(start + (value - start) * e);
      from.current = v;
      setShown(v);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return <>{shown}</>;
}

const PETALS = ["#f2a516", "#e8890c", "#f6c445", "#d9601a", "#fbd77a"];

/** Marigold petals for a saved approval. Decorative; skipped for reduced motion. */
export function Celebration({ onDone }: { onDone: () => void }) {
  const petals = useMemo(
    () =>
      Array.from({ length: 46 }, (_, i) => ({
        left: Math.random() * 100,
        delay: Math.random() * 0.6,
        dur: 2.3 + Math.random() * 1.4,
        size: 9 + Math.random() * 10,
        drift: (Math.random() - 0.5) * 160,
        spin: (Math.random() - 0.5) * 720,
        color: PETALS[i % PETALS.length],
      })),
    [],
  );
  useEffect(() => {
    if (reduced()) {
      onDone();
      return;
    }
    const t = setTimeout(onDone, 4200);
    return () => clearTimeout(t);
  }, [onDone]);
  if (reduced()) return null;
  return (
    <div className="celebration" aria-hidden="true">
      {petals.map((p, i) => (
        <span
          key={i}
          className="petal"
          style={{
            left: `${p.left}%`,
            width: p.size,
            height: p.size * 0.62,
            background: `radial-gradient(circle at 35% 35%, #fff4cf 0, ${p.color} 55%)`,
            animationDelay: `${p.delay}s`,
            animationDuration: `${p.dur}s`,
            ["--drift" as string]: `${p.drift}px`,
            ["--spin" as string]: `${p.spin}deg`,
          }}
        />
      ))}
    </div>
  );
}

/** Keyboard shortcuts sheet. */
export function Shortcuts({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => (e.key === "Escape" || e.key === "?") && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  const rows: [string, string][] = [
    ["/", "Search guests"],
    ["Ctrl K", "Find a guest, table or tool in the planner"],
    ["F", "Find a plan or recalculate"],
    ["P", "Planner view"],
    ["U", "Usher view"],
    ["Esc", "Close a table, group or dialog"],
    ["?", "Show or hide these shortcuts"],
  ];
  return (
    <div className="modal-backdrop" role="presentation" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal shortcuts" role="dialog" aria-modal="true" aria-labelledby="kbd-title">
        <span className="kicker">Faster at the venue</span>
        <h2 id="kbd-title">Keyboard shortcuts</h2>
        <dl>
          {rows.map(([k, d]) => (
            <div key={k}><dt><kbd>{k}</kbd></dt><dd>{d}</dd></div>
          ))}
        </dl>
        <p className="muted small">Approving is never a single key: it always needs a deliberate click.</p>
        <div className="row-actions end">
          <button type="button" className="btn btn-secondary" onClick={onClose} autoFocus>Close</button>
        </div>
      </div>
    </div>
  );
}
