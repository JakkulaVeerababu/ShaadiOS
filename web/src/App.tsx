import { useCallback, useEffect, useMemo, useState } from "react";
import { api, ApiError } from "./api";
import { GuestPanel, SplitDialog } from "./GuestPanel";
import { groupName, groupsOf, journey, occupancy, pairParts, proposedOccupancy, tableDeltas, WARMTH_LABEL } from "./logic";
import { ProposalPanel } from "./ProposalPanel";
import type { Command, EventView, Handoff, Proposal, Remedy } from "./types";
import { VenueMap } from "./VenueMap";

type Notice = { tone: "ok" | "warn" | "bad"; text: string } | null;

function useNarrow() {
  const q = "(max-width: 900px)";
  const [narrow, setNarrow] = useState(() => typeof matchMedia !== "undefined" && matchMedia(q).matches);
  useEffect(() => {
    const m = matchMedia(q);
    const on = () => setNarrow(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return narrow;
}

export default function App() {
  const [ev, setEv] = useState<EventView | null>(null);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [busy, setBusy] = useState<false | "solving" | "saving">(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [stale, setStale] = useState<number | null>(null);
  const [offline, setOffline] = useState(false);
  const [selectedTable, setSelectedTable] = useState<string | null>(null);
  const [selectedGroup, setSelectedGroup] = useState<string | null>(null);
  const [split, setSplit] = useState<{ groupId: string; parts: string[][] } | null>(null);
  const [view, setView] = useState<"plan" | "usher">(location.hash === "#usher" ? "usher" : "plan");
  const [handoff, setHandoff] = useState<Handoff | null>(null);
  const [onlyChanged, setOnlyChanged] = useState(true);
  const [announce, setAnnounce] = useState("");
  const narrow = useNarrow();
  const [mapOpen, setMapOpen] = useState(true);

  const say = (n: Notice) => {
    setNotice(n);
    if (n) setAnnounce(n.text);
  };

  useEffect(() => {
    if (notice?.tone !== "ok") return;
    const t = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(t);
  }, [notice]);

  // On a narrow phone, lead with the move list and let the organiser expand the map.
  useEffect(() => {
    setMapOpen(!(narrow && proposal));
  }, [narrow, proposal]);

  const refresh = useCallback(async () => {
    try {
      const e = await api.getEvent();
      setEv(e);
      setOffline(false);
      setStale(null);
      return e;
    } catch (err) {
      if (err instanceof ApiError && err.status === 0) setOffline(true);
      else say({ tone: "bad", text: (err as Error).message });
      return null;
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    const onHash = () => setView(location.hash === "#usher" ? "usher" : "plan");
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    if (view === "usher") api.handoff().then(setHandoff).catch((e) => say({ tone: "bad", text: e.message }));
  }, [view, ev?.revision]);

  const handleError = (err: unknown) => {
    if (err instanceof ApiError && err.status === 409) {
      const current = (err.details as { currentRevision?: number } | undefined)?.currentRevision ?? null;
      setStale(current);
      setAnnounce(err.message);
    } else if (err instanceof ApiError && err.status === 0) {
      setOffline(true);
      say({ tone: "bad", text: "The planning service is unreachable. The last loaded chart is shown and may be outdated." });
    } else if (err instanceof ApiError) {
      const details = Array.isArray(err.details)
        ? " " + (err.details as { message?: string; fix?: string; msg?: string }[])
            .map((d) => [d.message ?? d.msg, d.fix].filter(Boolean).join(" "))
            .join(" ")
        : "";
      say({ tone: "bad", text: err.message + details });
    } else {
      say({ tone: "bad", text: String(err) });
    }
  };

  const runCommand = async (c: Command) => {
    if (!ev) return;
    setBusy("saving");
    try {
      const next = await api.command(ev.revision, c);
      setEv(next);
      setProposal(null);
      const verb = { confirmGroup: "Confirmed", lockGroup: "Locked", unlockGroup: "Unlocked", splitGroup: "Split" }[c.type];
      say({ tone: "ok", text: `${verb} ${groupName(c.groupId, ev.groupNames)}. Saved as revision ${next.revision}.` });
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  };

  const findPlan = async () => {
    if (!ev || busy) return;
    setBusy("solving");
    say(null);
    setAnnounce("Calculating a plan…");
    try {
      const p = await api.propose(ev.revision);
      setProposal(p);
      setAnnounce(`${p.message}${p.moveCount !== undefined ? ` ${p.moveCount} existing guests would move.` : ""}`);
      const remedy = p.explanation?.remedies[0];
      if (remedy) setSelectedGroup(remedy.groupId);
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  };

  const approve = async () => {
    if (!ev || !proposal?.proposalId || busy) return;
    setBusy("saving");
    try {
      const next = await api.approve(ev.revision, proposal.proposalId);
      setEv(next);
      setProposal(null);
      say({
        tone: "ok",
        text: next.alreadyApplied
          ? `This plan was already approved as revision ${next.revision}.`
          : `Approved and saved as revision ${next.revision}. ${next.counts.assigned} guests seated, ${next.counts.waiting} waiting.`,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 0) {
        // The response may have been lost after the save: check before retrying.
        const latest = await refresh();
        if (latest?.lastApprovalId === proposal.proposalId) {
          setProposal(null);
          say({ tone: "ok", text: `Saved as revision ${latest.revision}.` });
          return;
        }
      }
      handleError(err);
    } finally {
      setBusy(false);
    }
  };

  const approvedOcc = useMemo(() => (ev ? occupancy(ev.guests, ev.tables) : {}), [ev]);
  const proposedOcc = useMemo(() => (ev && proposal?.assignments ? proposedOccupancy(ev, proposal) : null), [ev, proposal]);
  const deltas = useMemo(() => tableDeltas(proposal?.moves ?? []), [proposal]);
  const changed = useMemo(() => new Set(proposal?.changedTables ?? []), [proposal]);
  const labels = useMemo(() => Object.fromEntries((ev?.guests ?? []).map((g) => [g.id, g.label])), [ev]);
  const hasPending = useMemo(() => !!ev && [...groupsOf(ev.guests).values()].some((gs) => gs.some((g) => !g.confirmed)), [ev]);

  if (!ev) {
    return (
      <main className="splash">
        <div className="monogram big" aria-hidden="true">S</div>
        <h1>ShaadiOS</h1>
        <p role="status" className="muted">
          {offline
            ? "Cannot reach the local planning service. Start it with: python -m shaadios.devserver"
            : "Opening the seating chart…"}
        </p>
      </main>
    );
  }

  const steps = journey(ev, proposal, hasPending);
  const roster = selectedTable ? ev.guests.filter((g) => g.table === selectedTable && g.confirmed) : [];
  const arriving = selectedTable && proposal?.assignments
    ? ev.guests.filter((g) => proposal.assignments![g.id] === selectedTable && g.table !== selectedTable)
    : [];
  const tableInfo = ev.tables.find((t) => t.id === selectedTable);

  return (
    <div className="app">
      <a href="#main" className="skip">Skip to planning</a>
      <header className="masthead">
        <div className="brand">
          <div className="monogram" aria-hidden="true">S</div>
          <div>
            <h1>ShaadiOS</h1>
            <p>{ev.name}</p>
          </div>
        </div>
        <ol className="journey" aria-label="Progress">
          {steps.map((s, i) => (
            <li key={s.label} className={s.state} aria-current={s.state === "current" ? "step" : undefined}>
              <span className="j-dot" aria-hidden="true">{s.state === "done" ? "✓" : i + 1}</span>
              <span className="j-label">{s.label}</span>
            </li>
          ))}
        </ol>
        <nav className="seg" aria-label="Views">
          <a href="#plan" aria-current={view === "plan" ? "page" : undefined}>Planner</a>
          <a href="#usher" aria-current={view === "usher" ? "page" : undefined}>Usher</a>
        </nav>
      </header>

      <section className="stats" aria-label="Wedding overview">
        <div className="stat rev">
          <span className="stat-label">Approved revision</span>
          <span className="stat-num">{ev.revision}</span>
          <span className="stat-sub">last saved chart</span>
        </div>
        <div className="stat"><span className="stat-label">Confirmed</span><span className="stat-num">{ev.counts.confirmed}</span><span className="stat-sub">of {ev.counts.confirmed + ev.counts.pending} invited</span></div>
        <div className="stat"><span className="stat-label">Seated</span><span className="stat-num">{ev.counts.assigned}</span><span className="stat-sub">of {ev.counts.places} places</span></div>
        <div className={`stat ${ev.counts.waiting ? "attn" : "calm"}`}>
          <span className="stat-label">Waiting</span>
          <span className="stat-num">{ev.counts.waiting}</span>
          <span className="stat-sub">{ev.counts.waiting ? "need a table" : "everyone placed"}</span>
        </div>
        <div className="stat"><span className="stat-label">Locked</span><span className="stat-num">{ev.counts.locked}</span><span className="stat-sub">promised places</span></div>
      </section>

      <div className="sr-only" aria-live="assertive" role="status">{announce}</div>

      {offline && (
        <div className="banner bad" role="alert">
          <strong>Offline.</strong> Showing the last loaded chart (revision {ev.revision}); it may be outdated.
          <button type="button" className="btn btn-secondary btn-sm" onClick={refresh}>Retry</button>
        </div>
      )}
      {stale !== null && (
        <div className="banner warn" role="alert">
          <span className="banner-icon" aria-hidden="true">↻</span>
          <span>
            <strong>Another organiser saved a change.</strong> Revision {stale} is now current; you were looking at revision {ev.revision}. Nothing of yours was saved.
          </span>
          <button type="button" className="btn btn-primary btn-sm" onClick={async () => { setProposal(null); await refresh(); say(null); }}>
            Load revision {stale}
          </button>
        </div>
      )}
      {notice && notice.tone !== "ok" && stale === null && <div className={`banner ${notice.tone}`} role="alert">{notice.text}</div>}
      {notice?.tone === "ok" && (
        <div className="toast" role="status">
          <span className="toast-icon" aria-hidden="true">✓</span>{notice.text}
          <button type="button" className="icon-btn" aria-label="Dismiss" onClick={() => setNotice(null)}>✕</button>
        </div>
      )}

      {view === "usher" ? (
        <main id="main" className="usher">
          <section className="card usher-card">
            <div className="card-head">
              <div>
                <span className="kicker">Approved instructions only · revision {handoff?.approvedRevision ?? "—"}</span>
                <h2 className="display">Where to take each party</h2>
              </div>
              <button type="button" className="btn btn-secondary no-print" onClick={() => window.print()}>Print sheet</button>
            </div>
            {!handoff || handoff.instructions.length === 0 ? (
              <p className="empty-state">No approved changes yet. Proposals never appear here until an organiser approves them.</p>
            ) : (
              <ol className="timeline large">
                {handoff.instructions.map((i) => (
                  <li key={i.order}>
                    <span className="step-dot" aria-hidden="true">{i.order}</span>
                    <div className="step-body">
                      <div className="route">
                        <span className="pill">{i.from ?? "Entry"}</span>
                        <span className="route-arrow" aria-hidden="true">⟶</span>
                        <span className="pill to">{i.to}</span>
                      </div>
                      <p>{i.labels.join(", ")}</p>
                      {i.coordinated && <small className="warn-text">Coordinate this swap in person.</small>}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </main>
      ) : (
        <main id="main" className={`layout ${proposal ? "has-proposal" : ""}`}>
          <div className="col-main">
            <section className="card hall">
              <div className="hall-head">
                <div>
                  <span className="kicker">{proposal?.assignments ? "Preview — the approved chart is unchanged" : "Approved chart"}</span>
                  <h2 className="display">The reception hall</h2>
                </div>
                <div className="hall-actions">
                  {proposal?.assignments && (
                    <label className="switch">
                      <input type="checkbox" checked={onlyChanged} onChange={(e) => setOnlyChanged(e.target.checked)} />
                      <span className="switch-track" aria-hidden="true" />
                      Only changed tables
                    </label>
                  )}
                  <button type="button" className="btn btn-primary btn-lg" onClick={findPlan} disabled={!!busy} aria-busy={busy === "solving"}>
                    {busy === "solving" && <span className="spinner" aria-hidden="true" />}
                    {busy === "solving" ? "Finding a plan…" : proposal ? "Recalculate" : "Find a plan"}
                  </button>
                </div>
              </div>
              <p className="hall-hint">
                {ev.counts.waiting > 0
                  ? `${ev.counts.waiting} confirmed guest${ev.counts.waiting === 1 ? " is" : "s are"} waiting for a table. Find the smallest change that seats everyone.`
                  : hasPending
                    ? "Confirm the pending RSVP to begin."
                    : "Everyone confirmed has a table."}
              </p>

              <details className="map-wrap" open={mapOpen} onToggle={(e) => setMapOpen((e.target as HTMLDetailsElement).open)}>
                <summary>{mapOpen ? "Hide floor plan" : "Show floor plan"}</summary>
                <VenueMap
                  tables={ev.tables}
                  approved={approvedOcc}
                  proposed={proposedOcc}
                  leaving={deltas.leaving}
                  arriving={deltas.arriving}
                  changed={changed}
                  moves={proposal?.moves ?? []}
                  selected={selectedTable}
                  onSelect={setSelectedTable}
                  highlightOnlyChanged={onlyChanged}
                />
              </details>
              <ul className="legend" aria-label="Legend">
                <li><span className="lg seat-taken" />Seated</li>
                <li><span className="lg seat-empty" />Free</li>
                <li><span className="lg seat-wheel" />Free wheelchair place</li>
                <li><span className="lg seat-arriving" />Arriving in proposal</li>
                <li><span className="lg warm" />Warm (near heaters)</li>
                <li><span className="lg sheltered" />Sheltered</li>
                <li><span className="lg draughty" />Draughty</li>
              </ul>
            </section>

            {tableInfo && (
              <section className="card roster" aria-labelledby="roster-title">
                <div className="card-head">
                  <div>
                    <span className="kicker">{WARMTH_LABEL[tableInfo.warmth]} · {tableInfo.wheelchairSpaces} wheelchair place{tableInfo.wheelchairSpaces === 1 ? "" : "s"}</span>
                    <h2 id="roster-title" className="display">Table {tableInfo.id}</h2>
                  </div>
                  <button type="button" className="icon-btn" onClick={() => setSelectedTable(null)} aria-label="Close table">✕</button>
                </div>
                <p className="muted small">{roster.length} of {tableInfo.capacity} places used in the approved chart.</p>
                <ul className="members">
                  {roster.map((g) => {
                    const leaving = proposal?.assignments && proposal.assignments[g.id] !== g.table;
                    return (
                      <li key={g.id} className={leaving ? "leaving" : ""}>
                        <button type="button" className="member-name linkish" onClick={() => setSelectedGroup(g.groupId)}>
                          {g.label}<small>{groupName(g.groupId, ev.groupNames)}</small>
                        </button>
                        <span className="tags">
                          {g.locked && <span className="badge lock">Locked</span>}
                          {leaving && <span className="badge move">→ {proposal!.assignments![g.id]}</span>}
                        </span>
                      </li>
                    );
                  })}
                  {arriving.map((g) => (
                    <li key={g.id} className="arriving">
                      <span className="member-name">{g.label}<small>{groupName(g.groupId, ev.groupNames)}</small></span>
                      <span className="tags"><span className="badge arrive">arriving from {g.table ?? "entry"}</span></span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <details className="card table-list">
              <summary>All {ev.tables.length} tables as a list</summary>
              <table>
                <caption className="sr-only">Tables with warmth, wheelchair places and occupancy</caption>
                <thead>
                  <tr><th scope="col">Table</th><th scope="col">Warmth</th><th scope="col">Wheelchair</th><th scope="col">Seated</th><th scope="col">Proposed</th></tr>
                </thead>
                <tbody>
                  {ev.tables.map((t) => (
                    <tr key={t.id} className={changed.has(t.id) ? "changed" : ""}>
                      <th scope="row"><button type="button" className="linkish" onClick={() => setSelectedTable(t.id)}>{t.id}</button></th>
                      <td>{WARMTH_LABEL[t.warmth]}</td>
                      <td>{t.wheelchairSpaces}</td>
                      <td>{approvedOcc[t.id]}/{t.capacity}</td>
                      <td>{proposedOcc ? `${proposedOcc[t.id]}/${t.capacity}` : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </div>

          <aside className="col-side">
            {proposal ? (
              <ProposalPanel
                proposal={proposal}
                before={ev.counts}
                busy={!!busy}
                onApprove={approve}
                onDiscard={() => { setProposal(null); say({ tone: "ok", text: "Proposal discarded. The approved chart is unchanged." }); }}
                onReviewRules={() => { const el = document.getElementById("rules"); el?.scrollIntoView({ behavior: "smooth" }); el?.focus(); }}
                onRetry={findPlan}
                onRemedy={(r: Remedy) => setSplit({ groupId: r.groupId, parts: r.parts })}
              />
            ) : (
              <section className="card intro">
                <span className="kicker">How it works</span>
                <h2 className="display">Repair the plan, keep the promises</h2>
                <ol className="howto">
                  <li><strong>Confirm</strong> the late family as one party.</li>
                  <li><strong>Find a plan</strong> — the solver moves as few seated guests as possible.</li>
                  <li><strong>Review</strong> each move and why it is needed.</li>
                  <li><strong>Approve</strong> — the usher sees only saved changes.</li>
                </ol>
              </section>
            )}
            <GuestPanel
              guests={ev.guests}
              selectedGroup={selectedGroup}
              onSelectGroup={setSelectedGroup}
              onCommand={runCommand}
              onSplit={(gid) => setSplit({ groupId: gid, parts: pairParts(ev.guests.filter((g) => g.groupId === gid).map((g) => g.id)) })}
              busy={!!busy}
              names={ev.groupNames}
            />
          </aside>
        </main>
      )}

      {split && (
        <SplitDialog
          groupId={split.groupId}
          names={ev?.groupNames}
          parts={split.parts}
          labels={labels}
          onCancel={() => setSplit(null)}
          onConfirm={async () => {
            const s = split;
            setSplit(null);
            await runCommand({ type: "splitGroup", groupId: s.groupId, parts: s.parts, consentConfirmed: true });
          }}
        />
      )}
      <footer className="foot">
        <span>Fictional demo wedding · local build · storage: {ev?.storage ?? "unknown"}</span>
        <span>The organiser makes the final decision.</span>
      </footer>
    </div>
  );
}
