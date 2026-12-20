import { CountUp } from "./Flourish";
import { moveSentence, statusTone } from "./logic";
import type { Counts, Evidence, Proposal, Remedy } from "./types";

interface Props {
  proposal: Proposal;
  previous: Pick<Proposal, "baseRevision" | "counts" | "unmetPreferences"> | null;
  before: Counts;
  currentApproved?: boolean;
  protectable?: Set<string>;
  onProtect?: (groupId:string)=>void;
  busy: boolean;
  approving: boolean;
  onApprove: () => void;
  onDiscard: () => void;
  onReviewRules: () => void;
  onRetry: () => void;
  onRemedy: (r: Remedy) => void;
}

const ICON = { ok: "✓", warn: "!", bad: "✕" } as const;

export function ProposalPanel({ proposal: p, previous, before, currentApproved, protectable, onProtect, busy, approving, onApprove, onDiscard, onReviewRules, onRetry, onRemedy }: Props) {
  const tone = statusTone(p.status);
  const unchanged=currentApproved && p.moveCount===0 && p.counts?.firstAssignments===0;
  const canApprove = !unchanged && !!p.proposalId && (p.status === "OPTIMAL" || p.status === "FEASIBLE");
  const c = p.counts;
  const keepPct = c ? Math.round((c.unchanged / Math.max(1, c.previouslyAssigned)) * 1000) / 10 : 0;

  return (
    <section className={`card decision tone-${tone}`} tabIndex={-1} aria-labelledby="proposal-title">
      <div className="decision-head">
        <span className="kicker">{unchanged ? "Already approved" : p.evidence?.workers===0 ? "Manual proposal" : "Proposal"} · from revision {p.baseRevision}{!unchanged && " · not approved yet"}</span>
        <div className={`status-line ${tone}`}>
          <span className="status-icon" aria-hidden="true">{ICON[tone]}</span>
          <span>{p.message}</span>
        </div>
        {c && !c.previouslyAssigned ? (
          <h2 id="proposal-title" className="headline">
            <span className="big-num"><CountUp value={c.firstAssignments} start={0} /></span>
            <span>first assignment{c.firstAssignments === 1 ? "" : "s"}<small>Review each party’s table before approving.</small></span>
          </h2>
        ) : c ? (
          <h2 id="proposal-title" className="headline">
            <span className="big-num"><CountUp value={c.moved} start={0} ms={800} /></span>
            <span>
              {c.moved === 1 ? "existing guest moves" : "existing guests move"}
              <small>{c.unchanged} of {c.previouslyAssigned} keep their table{p.provenMinimum ? " · proven fewest" : ""}</small>
            </span>
          </h2>
        ) : (
          <h2 id="proposal-title" className="headline plain">
            {p.status === "INFEASIBLE" ? "The current chart stays as it is" : "No plan to approve"}
          </h2>
        )}
      </div>

      {c && (
        <>
          {c.previouslyAssigned > 0 && <div className="keep-bar" role="img" aria-label={`${keepPct}% of seated guests keep their table`}>
            <span style={{ width: `${keepPct}%` }} />
          </div>}
          <dl className="facts">
            <div><dt>First assignments</dt><dd>{c.firstAssignments}<small>count as zero moves</small></dd></div>
            <div><dt>Assigned</dt><dd>{before.assigned} → {c.assignedAfter}</dd></div>
            <div><dt>Waiting</dt><dd>{before.waiting} → {c.waitingAfter}</dd></div>
            <div><dt>Warmth wishes unmet</dt><dd>{p.unmetPreferences ?? 0}<small>optional, reported separately</small></dd></div>
          </dl>
        </>
      )}

      {previous?.counts && c && previous.baseRevision !== p.baseRevision && (
        <details className="plan-comparison">
          <summary>Compare with revision {previous.baseRevision}</summary>
          <table>
            <caption className="sr-only">Proposals from two versions of the guest list and seating rules</caption>
            <thead><tr><th scope="col">Proposal</th><th scope="col">Rev {previous.baseRevision}</th><th scope="col">Rev {p.baseRevision}</th></tr></thead>
            <tbody>
              <tr><th scope="row">Existing guests moved</th><td>{previous.counts.moved}</td><td>{c.moved}</td></tr>
              <tr><th scope="row">First assignments</th><td>{previous.counts.firstAssignments}</td><td>{c.firstAssignments}</td></tr>
              <tr><th scope="row">Total seated</th><td>{previous.counts.assignedAfter}</td><td>{c.assignedAfter}</td></tr>
              <tr><th scope="row">Warmth wishes unmet</th><td>{previous.unmetPreferences ?? "—"}</td><td>{p.unmetPreferences ?? "—"}</td></tr>
            </tbody>
          </table>
          <p>The earlier proposal used different inputs. Only the current revision can be approved.</p>
        </details>
      )}
      {p.evidence && c && <EvidencePanel e={p.evidence} moved={c.moved} proven={!!p.provenMinimum} />}

      {p.moves && p.moves.length > 0 && (
        <div className="timeline-wrap">
          <h3 className="section-title">Usher instructions, in order</h3>
          <ol className="timeline" tabIndex={p.moves.length > 4 ? 0 : undefined}>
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
                  {m.from && onProtect && protectable?.has(m.groupId) && <button type="button" disabled={busy} className="linkish test-lock"
                    onClick={()=>onProtect(m.groupId)}>What if they stay at {m.from}?</button>}
                  {m.coordinated && <small className="warn-text">Coordinate this change in person before directing the party.</small>}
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
              : "Everyone keeps their current seat for now."}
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
                {r.kind === "splitGroup" ? (r.parts?.every(part=>part.length===2) ? "They agreed — split into pairs…" : "They agreed — review split…") : "They agreed — release the promise…"}
              </button>
            </div>
          ))}
        </div>
      )}

      {p.status === "UNKNOWN" && <p className="muted">The time limit ran out before an answer. This is not proof that no plan exists.</p>}
      {p.status === "MODEL_INVALID" && (
        <p>The calculation failed its own checks. Reference <code>{p.diagnosticRef}</code> was recorded for the team.</p>
      )}

      {unchanged && <p className="muted">These seats already match the approved plan. The existing usher instructions and progress are unchanged.</p>}
      <div className="decision-actions">
        {canApprove && (
          <button type="button" className="btn btn-primary btn-lg" onClick={onApprove} disabled={busy}>
            {approving ? <span className="spinner" aria-hidden="true" /> : null}
            {approving ? "Saving…" : "Approve plan"}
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

function EvidencePanel({ e, moved, proven }: { e: Evidence; moved: number; proven: boolean }) {
  const passed = e.checks.filter((c) => c.ok).length;
  return (
    <details className="evidence">
      <summary>
        <span className="ev-seal" aria-hidden="true">✓</span>
        <span>
          <strong>How we know this is right</strong>
          <small>
            {passed} of {e.checks.length} independent checks passed
            {proven && e.lowerBound !== null ? ` · no plan can move fewer than ${e.lowerBound}` : ""} · {e.seconds.toFixed(2)} s
          </small>
        </span>
      </summary>
      <div className="ev-body">
        {e.workers===0 ? <p className="ev-proof">You chose the destination. This checks all confirmed guests at their proposed tables. Use Find a plan to minimise moves.</p> :
        <ol className="ev-funnel" aria-label="How the search was narrowed">
          <li><strong>{e.groups}</strong><span>parties at {e.tables} tables</span></li>
          <li><strong>{e.lockedGroups}</strong><span>keep a promised table, fixed in place</span></li>
          <li><strong>{e.ruledOut}</strong><span>table options ruled out by seating rules or movement limits</span></li>
          <li className="hot"><strong>{e.decisions}</strong><span>real choices left for {e.movableGroups} parties ({e.movableGuests} people)</span></li>
        </ol>}
        {proven && e.lowerBound !== null && (
          <p className="ev-proof">
            CP-SAT proved that every valid plan moves at least <strong>{e.lowerBound}</strong> seated guests.
            This plan moves <strong>{moved}</strong>, so none can disturb fewer.
          </p>
        )}
        <h4 className="section-title">Checked again by separate code before you see it</h4>
        <ul className="ev-checks">
          {e.checks.map((c) => (
            <li key={c.rule} className={c.ok ? "ok" : "bad"}>
              <span aria-hidden="true">{c.ok ? "✓" : "✕"}</span>
              <span>{c.label}</span>
              <small>{c.checked}</small>
            </li>
          ))}
        </ul>
        <p className="ev-foot">{e.workers===0 ? "Manual seating change" : "OR-Tools CP-SAT · "+e.constraints+" constraints · "+e.workers+" search "+(e.workers===1?"worker":"workers")} · checked again on approval</p>
      </div>
    </details>
  );
}
