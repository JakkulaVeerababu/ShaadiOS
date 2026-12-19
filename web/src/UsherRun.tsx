import { useState } from "react";
import { api } from "./api";
import type { Handoff, StepStatus } from "./types";
import { USHER_TEXT, type Lang } from "./usherText";
import "./usherRun.css";

interface Props {
  sheet: Handoff;
  lang: Lang;
  writable: boolean;
  accept: (sheet: Handoff) => void;
}

export function UsherRun({sheet, lang, writable, accept}: Props) {
  const t = USHER_TEXT[lang] ?? USHER_TEXT.en;
  const [saving, setSaving] = useState<{order:number; status:StepStatus} | null>(null);
  const [failed, setFailed] = useState(false);
  // Older local APIs don't support shared progress. Keep that checklist device-local.
  const legacy = sheet.progressVersion == null || sheet.revision == null;
  const oldKey = "shaadios-usher-" + sheet.eventId + "-" + sheet.approvedRevision;
  const [ticks, setTicks] = useState<Record<number,boolean>>(() => {
    try { return legacy ? JSON.parse(localStorage.getItem(oldKey) || "{}") || {} : {}; }
    catch { return {}; }
  });
  const steps = sheet.instructions.map(step => ({
    ...step, status: legacy ? (ticks[step.order] ? "done" : "pending") : step.status ?? "pending",
  }));
  const completed = steps.filter(s => s.status === "done").length;
  const current = steps.find(s => s.status !== "done");
  const lastDone = [...steps].reverse().find(s => s.status === "done");

  async function update(order: number, status: StepStatus) {
    if (saving || failed || !writable) return;
    setSaving({order, status});
    try {
      if (sheet.progressVersion == null || sheet.revision == null) {
        const next = {...ticks, [order]: status === "done"};
        localStorage.setItem(oldKey, JSON.stringify(next));
        setTicks(next);
      } else {
        accept(await api.updateHandoff({
          baseRevision: sheet.revision, progressVersion: sheet.progressVersion, order, status,
        }));
      }
    } catch {
      // Never leave a tick on screen when a competing update or connection failure blocked it.
      setFailed(true);
    } finally {
      setSaving(null);
    }
  }

  if (failed) return <div className="banner bad" role="alert">
    {t.refresh}
    <button type="button" className="btn btn-secondary btn-sm" onClick={() => location.reload()}>{t.retry}</button>
  </div>;
  return <>
    {sheet.revised && <p className="directions-alert" role="status">{t.revised}</p>}
    {steps.length === 0 ? <p className="empty-state">{sheet.approvedRevision ? t.unchanged : t.empty}</p> : <>
      <div className="run-progress" aria-live="polite">
        <div className="run-bar"><span style={{ width: (100 * completed / steps.length) + "%" }} /></div>
        <span>{t.progress(completed, steps.length)} · {current ? t.order : t.allDone}</span>
      </div>
      <ol className="run-sheet">
        {steps.map(i => {
          const done = i.status === "done";
          const claimed = i.status === "acknowledged";
          const active = current === i;
          const canTick = writable && !i.settled && (active || i === lastDone);
          const savingHere = saving?.order === i.order;
          return (
            <li key={i.order} className={done ? "done" : claimed ? "claimed" : ""}>
              <span className="run-num" aria-hidden="true">{done ? "✓" : i.order}</span>
              <div className="run-body">
                <div className="route big">
                  <span className="pill">{i.from ?? t.entry}</span>
                  <span className="route-arrow" aria-hidden="true">⟶</span>
                  <span className="pill to">{i.to}</span>
                  <span className="run-count">{t.guests(i.labels.length)}</span>
                </div>
                <p>{i.labels.join(", ")}</p>
                {i.coordinated && <small className="warn-text">{t.coordinate}</small>}
                <div className="usher-state">{savingHere ? t.saving : done ? t.done : claimed ? t.acknowledged : t.pending}</div>
              </div>
              {writable && <div className="usher-actions no-print">
                {!legacy && active && <button type="button" className="btn btn-secondary btn-sm"
                  disabled={!!saving} onClick={() => update(i.order, claimed ? "pending" : "acknowledged")}>
                  {claimed ? t.release : t.acknowledge}
                </button>}
                <label className="run-check no-print">
                  <input type="checkbox" aria-label={t.stepDone(i.order,i.from,i.to)}
                    disabled={!canTick || !!saving}
                    checked={savingHere ? saving.status === "done" : done}
                    onChange={() => update(i.order, done ? "pending" : "done")} />
                  <span>{t.done}</span>
                </label>
              </div>}
            </li>
          );
        })}
      </ol>
    </>}
  </>;
}
