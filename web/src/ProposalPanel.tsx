import { CountUp } from "./Flourish";
import { moveSentence, statusTone } from "./logic";
import type { Counts, Proposal, Remedy } from "./types";

interface Props {
  proposal: Proposal;
  before: Counts;
  busy: boolean;
  onApprove: () => void;
  onDiscard: () => void;
  onReviewRules: () => void;
  onRetry: () => void;
  onRemedy: (r: Remedy) => void;
}

const ICON = { ok: "✓", warn: "!", bad: "✕" } as const;

export function ProposalPanel({ proposal: p, before, busy, onApprove, onDiscard, onReviewRules, onRetry, onRemedy }: Props) {
  const tone = statusTone(p.status);
  const canApprove = !!p.proposalId && (p.status === "OPTIMAL" || p.status === "FEASIBLE");
  const c = p.counts;
  const keepPct = c ? Math.round((c.unchanged / Math.max(1, c.previouslyAssigned)) * 1000) / 10 : 0;

  return (
    <section className={`card decision tone-${tone}`} aria-labelledby="proposal-title">
      <div className="decision-head">
        <span className="kicker">Proposal · from revision {p.baseRevision} · not approved yet</span>
        <div className={`status-line ${tone}`}>
          <span className="status-icon" aria-hidden="true">{ICON[tone]}</span>
          <span>{p.message}</span>
        </div>
        {c ? (
          <h2 id="proposal-title" className="headline">
            <span className="big-num"><CountUp value={c.moved} start={0} ms={800} /></span>
            <span>
              existing guest{c.moved === 1 ? "" : "s"} move
              <small>{c.unchanged} of {c.previouslyAssigned} keep their table{p.provenMinimum ? " · proven fewest" : ""}</small>
            </span>
          </h2>
        ) : (
          <h2 id="proposal-title" className="headline plain">
            {p.status === "INFEASIBLE" ? "The approved chart stays as it is" : "No plan to approve"}
          </h2>
        )}
      </div>

      {c && (
        <>
          <div className="keep-bar" role="img" aria-label={`${keepPct}% of seated guests keep their table`}>
            <span style={{ width: `${keepPct}%` }} />
          </div>
          <dl className="facts">
            <div><dt>First assignments</dt><dd>{c.firstAssignments}<small>count as zero moves</small></dd></div>
            <div><dt>Assigned</dt><dd>{before.assigned} → {c.assignedAfter}</dd></div>
            <div><dt>Waiting</dt><dd>{before.waiting} → {c.waitingAfter}</dd></div>
            <div><dt>Warmth wishes unmet</dt><dd>{p.unmetPreferences ?? 0}<small>optional, reported separately</small></dd></div>
          </dl>
        </>
      )}

      {p.moves && p.moves.length > 0 && (
        <div className="timeline-wrap">
          <h3 className="section-title">Usher instructions, in order</h3>
          <ol className="timeline">
            {p.moves.map((m) => (
              <li key={m.order} className={m.firstAssignment ? "arrival" : ""}>
                <span className="step-dot" aria-hidden="true">{m.order}</span>
                <div className="step-body">
                  <div className="route">
                    <span className="pill">{m.from ?? "Entry"}</span>
                    <span className="route-arrow" aria-hidden="true">⟶</span>
                    <span className="pill to">{m.to}</span>
                    <span className="count">{m.count} {m.count === 1 ? "guest" : "guests"}</span>
                  </div>
                  <p>{moveSentence(m)}</p>
                  <small>{m.reason}</small>
                  {m.coordinated && <small className="warn-text">No free place for this swap: coordinate it in person.</small>}
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}

      {p.status === "INFEASIBLE" && p.explanation && (
        <div className="explain">
          <p className="muted">
            {before.waiting > 0
              ? `${before.waiting} guest${before.waiting === 1 ? " is" : "s are"} still waiting. Nothing has been changed.`
              : "Nothing has been changed; everyone keeps their approved seat for now."}
          </p>
          <h3 className="section-title">Why no plan works</h3>
          <ul className="reasons">
            {p.explanation.reasons.map((r, i) => <li key={i}>{r.message}</li>)}
          </ul>
          {p.explanation.remedies.map((r) => (
            <div key={r.kind + r.groupId} className="remedy">
              <span className="kicker">Tested option</span>
              <p className="remedy-q">{r.question}</p>
              <div className="compare" aria-label="Comparison">
                <div><span>As the rules stand</span><strong>No plan</strong></div>
                <div className="better"><span>If they agree</span><strong>{r.movesIfApplied} move{r.movesIfApplied === 1 ? "" : "s"}</strong></div>
              </div>
              <p className="muted">{r.outcome}</p>
              <button type="button" className="btn btn-secondary" onClick={() => onRemedy(r)} disabled={busy}>
                {r.kind === "splitGroup" ? "They agreed — split into pairs…" : "They agreed — release the promise…"}
              </button>
            </div>
          ))}
        </div>
      )}

      {p.status === "UNKNOWN" && <p className="muted">The time limit ran out before an answer. This is not proof that no plan exists.</p>}
      {p.status === "MODEL_INVALID" && (
        <p>The calculation failed its own checks. Reference <code>{p.diagnosticRef}</code> was recorded for the team.</p>
      )}

      <div className="decision-actions">
        {canApprove && (
          <button type="button" className="btn btn-primary btn-lg" onClick={onApprove} disabled={busy}>
            {busy ? <span className="spinner" aria-hidden="true" /> : null}
            {busy ? "Saving…" : "Approve plan"}
          </button>
        )}
        {p.status === "UNKNOWN" && (
          <button type="button" className="btn btn-primary btn-lg" onClick={onRetry} disabled={busy}>Try again</button>
        )}
        <button type="button" className="btn btn-secondary" onClick={onDiscard} disabled={busy}>Discard</button>
        <button type="button" className="btn btn-quiet" onClick={onReviewRules}>Review rules</button>
      </div>
    </section>
  );
}
