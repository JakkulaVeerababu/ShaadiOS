import { useEffect, useState } from "react";
import type { HistoryEntry } from "./types";

const ICON: Record<HistoryEntry["kind"], string> = {
  seed: "◆", confirm: "+", lock: "🔒", unlock: "↺", split: "⑂", cancel: "−", venue: "!", approve: "✓",
  guest: "✎", addGuest: "+", separation: "↔",
};

export function ago(iso: string, now: number): string {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return new Date(iso).toLocaleDateString();
}

export function Activity({ history, current }: { history: HistoryEntry[]; current: number }) {
  const [now, setNow] = useState(Date.now());
  const [all, setAll] = useState(false);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  if (!history.length) return null;
  const shown = all ? history : history.slice(0, 5);
  return (
    <section className="card activity" aria-labelledby="activity-title">
      <div className="card-head">
        <h2 id="activity-title" className="display">Activity</h2>
        <span className="muted small">Every saved revision</span>
      </div>
      <ol className="act-list">
        {shown.map((h) => (
          <li key={`${h.revision}-${h.kind}`} className={`act ${h.kind} ${h.revision === current ? "now" : ""}`}>
            <span className="act-icon" aria-hidden="true">{ICON[h.kind] ?? "•"}</span>
            <div>
              <p>{h.text}</p>
              <small>
                <span className="rev-chip">rev {h.revision}</span> · <time dateTime={h.at}>{ago(h.at, now)}</time>
              </small>
            </div>
          </li>
        ))}
      </ol>
      {history.length > 5 && (
        <button type="button" className="btn btn-quiet small" onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show all ${history.length}`}
        </button>
      )}
    </section>
  );
}
