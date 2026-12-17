import { useCallback, useEffect, useMemo, useState } from "react";
import { api, ApiError } from "./api";
import { GuestPanel, SplitDialog } from "./GuestPanel";
import { occupancy, pairParts, proposedOccupancy, WARMTH_ICON, WARMTH_LABEL } from "./logic";
import { ProposalPanel } from "./ProposalPanel";
import type { Command, EventView, Handoff, Proposal, Remedy } from "./types";
import { VenueMap } from "./VenueMap";

type Notice = { tone: "ok" | "warn" | "bad"; text: string } | null;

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

  const say = (n: Notice) => {
    setNotice(n);
    if (n) setAnnounce(n.text);
  };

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
      say({ tone: "warn", text: err.message });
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
      say({ tone: "ok", text: `${verb} ${c.groupId}. Saved as revision ${next.revision}.` });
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
      if (p.status === "INFEASIBLE") {
        const remedy = p.explanation?.remedies[0];
        if (remedy) setSelectedGroup(remedy.groupId);
      }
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
          : `Plan approved and saved as revision ${next.revision}. ${next.counts.assigned} guests assigned, ${next.counts.waiting} waiting.`,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 0) {
        // The response may be lost after the save: check before retrying.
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
  const changed = useMemo(() => new Set(proposal?.changedTables ?? []), [proposal]);
  const labels = useMemo(() => Object.fromEntries((ev?.guests ?? []).map((g) => [g.id, g.label])), [ev]);

  if (!ev) {
    return (
      <main className="loading">
        <h1>ShaadiOS</h1>
        <p role="status">
          {offline
            ? "Cannot reach the local planning service. Start it with: python -m shaadios.devserver (see README)."
            : "Loading the wedding…"}
        </p>
      </main>
    );
  }

  const roster = selectedTable ? ev.guests.filter((g) => g.table === selectedTable && g.confirmed) : [];
  const arriving = selectedTable && proposal?.assignments
    ? ev.guests.filter((g) => proposal.assignments![g.id] === selectedTable && g.table !== selectedTable)
    : [];
  const tableInfo = ev.tables.find((t) => t.id === selectedTable);

  return (
    <>
      <a href="#main" className="skip">Skip to planning</a>
      <header className="top">
        <div className="brand">
          <h1>ShaadiOS</h1>
          <p>{ev.name}</p>
        </div>
        <dl className="counts" aria-label="Wedding overview">
          <div><dt>Approved revision</dt><dd>{ev.revision}</dd></div>
          <div><dt>Confirmed</dt><dd>{ev.counts.confirmed}</dd></div>
          <div><dt>Assigned</dt><dd>{ev.counts.assigned}</dd></div>
          <div className={ev.counts.waiting ? "attn" : ""}><dt>Waiting</dt><dd>{ev.counts.waiting}</dd></div>
          <div><dt>Locked</dt><dd>🔒 {ev.counts.locked}</dd></div>
        </dl>
        <nav className="views" aria-label="Views">
          <a href="#plan" aria-current={view === "plan" ? "page" : undefined}>Plan</a>
          <a href="#usher" aria-current={view === "usher" ? "page" : undefined}>Usher handoff</a>
        </nav>
      </header>

      <div className="sr-only" aria-live="assertive" role="status">{announce}</div>

      {offline && (
        <div className="banner bad" role="alert">
          Offline: showing the last loaded chart (revision {ev.revision}). It may be outdated.
          <button type="button" className="secondary small" onClick={refresh}>Retry</button>
        </div>
      )}
      {stale !== null && (
        <div className="banner warn" role="alert">
          Another organiser saved a change. Revision {stale} is now current; your view was revision {ev.revision}.
          Nothing of yours was saved.
          <button type="button" className="primary small" onClick={async () => { setProposal(null); await refresh(); say(null); }}>
            Load revision {stale}
          </button>
        </div>
      )}
      {notice && stale === null && <div className={`banner ${notice.tone}`}>{notice.text}</div>}

      {view === "usher" ? (
        <main id="main" className="usher">
          <section className="panel">
            <p className="eyebrow">Approved instructions only · revision {handoff?.approvedRevision ?? "—"}</p>
            <h2>Where to take each party</h2>
            {!handoff || handoff.instructions.length === 0 ? (
              <p>No approved changes yet.</p>
            ) : (
              <ol className="moves big">
                {handoff.instructions.map((i) => (
                  <li key={i.order}>
                    <span className="move-route">
                      <span className="pill">{i.from ?? "Entry"}</span> → <span className="pill to">{i.to}</span>
                    </span>
                    <span className="move-text">
                      {i.labels.join(", ")}
                      {i.coordinated && <small className="warn-text">Coordinate this swap in person.</small>}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </main>
      ) : (
        <main id="main" className={`layout ${proposal ? "has-proposal" : ""}`}>
          <div className="col-main">
            <div className="toolbar">
              <button type="button" className="primary big" onClick={findPlan} disabled={!!busy} aria-busy={busy === "solving"}>
                {busy === "solving" ? "Finding a plan…" : "Find a plan"}
              </button>
              <span className="muted">
                {ev.counts.waiting > 0
                  ? `${ev.counts.waiting} confirmed guest${ev.counts.waiting === 1 ? "" : "s"} waiting for a table.`
                  : "Everyone confirmed has a table."}
              </span>
              {proposal?.assignments && (
                <label className="toggle">
                  <input type="checkbox" checked={onlyChanged} onChange={(e) => setOnlyChanged(e.target.checked)} />
                  Highlight only changed tables
                </label>
              )}
            </div>

            <details className="map-wrap" open>
              <summary>Venue map {proposal?.assignments ? "· preview of proposed changes" : "· approved chart"}</summary>
              <VenueMap
                tables={ev.tables}
                approved={approvedOcc}
                proposed={proposedOcc}
                changed={changed}
                moves={proposal?.moves ?? []}
                selected={selectedTable}
                onSelect={setSelectedTable}
                highlightOnlyChanged={onlyChanged}
              />
              <p className="legend">
                <span>♨ warm</span> <span>◐ sheltered</span> <span>≋ draughty</span> <span>♿ wheelchair places</span>
                <span className="legend-changed">changed in proposal</span>
              </p>
            </details>

            {tableInfo && (
              <section className="panel roster" aria-labelledby="roster-title">
                <div className="group-head">
                  <h2 id="roster-title">
                    {tableInfo.id} · {WARMTH_ICON[tableInfo.warmth]} {WARMTH_LABEL[tableInfo.warmth]}
                    {tableInfo.wheelchairSpaces ? ` · ♿ ${tableInfo.wheelchairSpaces}` : ""}
                  </h2>
                  <button type="button" className="ghost small" onClick={() => setSelectedTable(null)} aria-label="Close table">✕</button>
                </div>
                <p className="muted">{roster.length} of {tableInfo.capacity} places used in the approved chart.</p>
                <ul className="members">
                  {roster.map((g) => {
                    const leaving = proposal?.assignments && proposal.assignments[g.id] !== g.table;
                    return (
                      <li key={g.id} className={leaving ? "leaving" : ""}>
                        <button type="button" className="linkish" onClick={() => setSelectedGroup(g.groupId)}>
                          {g.label}
                        </button>
                        <span className="tags">
                          {g.locked && <span className="tag">🔒 locked</span>}
                          {leaving && <span className="tag move">→ {proposal!.assignments![g.id]}</span>}
                        </span>
                      </li>
                    );
                  })}
                  {arriving.map((g) => (
                    <li key={g.id} className="arriving">
                      <span>{g.label}</span>
                      <span className="tags"><span className="tag move">arriving from {g.table ?? "entry"}</span></span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <details className="panel table-list">
              <summary>All 40 tables as a list</summary>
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
            {proposal && (
              <ProposalPanel
                proposal={proposal}
                before={ev.counts}
                busy={!!busy}
                onApprove={approve}
                onDiscard={() => { setProposal(null); say({ tone: "ok", text: "Proposal discarded. The approved chart is unchanged." }); }}
                onReviewRules={() => document.getElementById("rules")?.scrollIntoView({ behavior: "smooth" })}
                onRetry={findPlan}
                onRemedy={(r: Remedy) => setSplit({ groupId: r.groupId, parts: r.parts })}
              />
            )}
            <GuestPanel
              guests={ev.guests}
              selectedGroup={selectedGroup}
              onSelectGroup={setSelectedGroup}
              onCommand={runCommand}
              onSplit={(gid) => setSplit({ groupId: gid, parts: pairParts(ev.guests.filter((g) => g.groupId === gid).map((g) => g.id)) })}
              busy={!!busy}
            />
          </aside>
        </main>
      )}

      {split && (
        <SplitDialog
          groupId={split.groupId}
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
      <footer className="foot">Fictional demo data · local AWS SAM build · the organiser makes the final decision</footer>
    </>
  );
}
