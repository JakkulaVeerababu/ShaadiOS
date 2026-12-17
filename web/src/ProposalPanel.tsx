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
  return (
    <section className="panel proposal" aria-labelledby="proposal-title">
      <p className="eyebrow">Proposal · based on revision {p.baseRevision} · not yet approved</p>
      <h2 id="proposal-title" className={`status ${tone}`}>
        <span className="status-icon" aria-hidden="true">{ICON[tone]}</span> {p.message}
      </h2>

      {p.counts && (
        <dl className="compare">
          <div>
            <dt>Existing guests who move</dt>
            <dd><strong>{p.counts.moved}</strong>{p.provenMinimum ? " (proven fewest)" : ""}</dd>
          </div>
          <div>
            <dt>Keep their table</dt>
            <dd><strong>{p.counts.unchanged}</strong> of {p.counts.previouslyAssigned}</dd>
          </div>
          <div>
            <dt>First assignments</dt>
            <dd><strong>{p.counts.firstAssignments}</strong> (count as zero moves)</dd>
          </div>
          <div>
            <dt>Assigned</dt>
            <dd>{before.assigned} → <strong>{p.counts.assignedAfter}</strong> · waiting {before.waiting} → <strong>{p.counts.waitingAfter}</strong></dd>
          </div>
          {p.unmetPreferences !== undefined && (
            <div>
              <dt>Optional warmth preferences unmet</dt>
              <dd>{p.unmetPreferences}</dd>
            </div>
          )}
        </dl>
      )}

      {p.moves && p.moves.length > 0 && (
        <>
          <h3>Instructions, in order</h3>
          <ol className="moves">
            {p.moves.map((m) => (
              <li key={m.order} className={m.firstAssignment ? "arrival" : ""}>
                <span className="move-route">
                  <span className="pill">{m.from ?? "New"}</span> → <span className="pill to">{m.to}</span>
                </span>
                <span className="move-text">
                  {moveSentence(m)}
                  <small>{m.reason}</small>
                  {m.coordinated && <small className="warn-text">Swap with no free place: coordinate in person.</small>}
                </span>
              </li>
            ))}
          </ol>
        </>
      )}

      {p.status === "INFEASIBLE" && p.explanation && (
        <div className="explain">
          <p>The approved chart is unchanged. {before.waiting} guests are still waiting.</p>
          <ul>
            {p.explanation.reasons.map((r, i) => (
              <li key={i}>{r.message}</li>
            ))}
          </ul>
          {p.explanation.remedies.map((r) => (
            <div key={r.groupId} className="remedy">
              <p><strong>{r.question}</strong></p>
              <p className="muted">{r.outcome}</p>
              <button type="button" className="secondary" onClick={() => onRemedy(r)} disabled={busy}>
                They agreed: split into pairs…
              </button>
            </div>
          ))}
        </div>
      )}

      {p.status === "MODEL_INVALID" && (
        <p>Something went wrong in the calculation. Reference <code>{p.diagnosticRef}</code> has been recorded for the team.</p>
      )}

      <div className="actions">
        {canApprove && (
          <button type="button" className="primary" onClick={onApprove} disabled={busy}>
            {busy ? "Saving…" : "Approve plan"}
          </button>
        )}
        {p.status === "UNKNOWN" && (
          <button type="button" className="primary" onClick={onRetry} disabled={busy}>Try again</button>
        )}
        <button type="button" className="secondary" onClick={onDiscard} disabled={busy}>Discard</button>
        <button type="button" className="ghost" onClick={onReviewRules}>Review rules</button>
      </div>
    </section>
  );
}
