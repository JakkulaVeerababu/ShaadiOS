import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, ApiError, EVENT_ID } from "./api";
import { Activity } from "./Activity";
import { Landing } from "./Landing";
import { ConfirmDialog } from "./Dialogs";
import { Celebration, CountUp, Shortcuts } from "./Flourish";
import { GuestPanel, SplitDialog } from "./GuestPanel";
import { ImportCheck } from "./ImportCheck";
import { groupName, groupsOf, journey, occupancy, pairParts, proposedOccupancy, tableDeltas, WARMTH_LABEL } from "./logic";
import { ProposalPanel } from "./ProposalPanel";
import type { Command, EventView, Handoff, Proposal, Remedy, Table } from "./types";
import { VenueMap } from "./VenueMap";
import { LANGS, USHER_TEXT, type Lang } from "./usherText";

type Notice = { tone: "ok" | "warn" | "bad"; text: string } | null;
type Pending = {
  kicker: string;
  title: string;
  body: string;
  consent?: string;
  confirmLabel: string;
  tone?: "primary" | "danger";
  action: () => Promise<void>;
} | null;

function commandText(c: Command, names: Record<string, string> | undefined, rev: number): string {
  if (c.type === "updateTable") return `Venue change for ${c.tableId} saved as revision ${rev}. Find a plan to repair the chart.`;
  if (c.type === "updateGuest") return `Seating needs saved as revision ${rev}. Anyone whose seat no longer fits is flagged.`;
  if (c.type === "addGuest") return `${c.label} added and waiting for a table (revision ${rev}). Find a plan to seat them.`;
  if (c.type === "addSeparation") return `Sit-apart rule saved as revision ${rev}.`;
  if (c.type === "removeSeparation") return `Sit-apart rule removed (revision ${rev}).`;
  const verb = { confirmGroup: "Confirmed", lockGroup: "Locked", unlockGroup: "Released the promise to",
    splitGroup: "Split", cancelGroup: "Cancelled attendance for" }[c.type];
  return `${verb} ${groupName(c.groupId, names)}. Saved as revision ${rev}.`;
}

function VenueEditor({ table, busy, onSave }: { table: Table; busy: boolean; onSave: (c: Partial<Table>) => void }) {
  const [warmth, setWarmth] = useState(table.warmth);
  const [capacity, setCapacity] = useState(table.capacity);
  const [wheel, setWheel] = useState(table.wheelchairSpaces);
  useEffect(() => { setWarmth(table.warmth); setCapacity(table.capacity); setWheel(table.wheelchairSpaces); }, [table]);
  const diff: Partial<Table> = {};
  if (warmth !== table.warmth) diff.warmth = warmth;
  if (capacity !== table.capacity) diff.capacity = capacity;
  if (wheel !== table.wheelchairSpaces) diff.wheelchairSpaces = wheel;
  return (
    <div className="venue-edit">
      <span className="kicker">Venue team reports a change</span>
      <div className="venue-fields">
        <label>Warmth
          <select value={warmth} onChange={(e) => setWarmth(e.target.value as Table["warmth"])}>
            <option value="warm">Warm (heater working)</option>
            <option value="sheltered">Sheltered</option>
            <option value="draughty">Draughty</option>
          </select>
        </label>
        <label>Usable places
          <input type="number" min={0} max={30} value={capacity} onChange={(e) => setCapacity(Math.max(0, Number(e.target.value)))} />
        </label>
        <label>Wheelchair places
          <input type="number" min={0} max={capacity} value={wheel} onChange={(e) => setWheel(Math.max(0, Number(e.target.value)))} />
        </label>
      </div>
      <div className="row-actions">
        <button type="button" className="btn btn-secondary btn-sm" disabled={busy || Object.keys(diff).length === 0} onClick={() => onSave(diff)}>
          Record venue change…
        </button>
        <button type="button" className="btn btn-quiet btn-sm" disabled={busy || table.capacity === 0}
          onClick={() => onSave({ capacity: 0, wheelchairSpaces: 0 })}>
          Table unusable…
        </button>
      </div>
    </div>
  );
}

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
  const [welcome, setWelcome] = useState(() =>
    location.hash === "#welcome" ||
    (!location.hash && !new URLSearchParams(location.search).has("event") && !localStorage.getItem("shaadios-welcomed")));
  const openFromLanding = (to: "plan" | "usher") => {
    localStorage.setItem("shaadios-welcomed", "1");
    setWelcome(false);
    location.hash = to === "usher" ? "#usher" : "#plan";
    window.scrollTo(0, 0);
  };
  const [handoff, setHandoff] = useState<Handoff | null>(null);
  const [onlyChanged, setOnlyChanged] = useState(true);
  const [announce, setAnnounce] = useState("");
  const narrow = useNarrow();
  const [mapOpen, setMapOpen] = useState(true);
  const [pending, setPending] = useState<Pending>(null);
  const [celebrate, setCelebrate] = useState(0);
  const [showKeys, setShowKeys] = useState(false);
  const [done, setDone] = useState<Record<number, boolean>>({});
  const [remote, setRemote] = useState<EventView | null>(null);
  const [lang, setLang] = useState<Lang>(() => (localStorage.getItem("shaadios-usher-lang") as Lang) || "en");
  const T = USHER_TEXT[lang] ?? USHER_TEXT.en;
  const chooseLang = (l: Lang) => { setLang(l); localStorage.setItem("shaadios-usher-lang", l); };
  const doneKey = handoff ? `shaadios-usher-${EVENT_ID}-${handoff.approvedRevision}` : null;
  useEffect(() => {
    if (!doneKey) return;
    try { setDone(JSON.parse(localStorage.getItem(doneKey) ?? "{}")); } catch { setDone({}); }
  }, [doneKey]);
  const toggleDone = (order: number) => {
    setDone((d) => {
      const next = { ...d, [order]: !d[order] };
      if (doneKey) localStorage.setItem(doneKey, JSON.stringify(next));
      return next;
    });
  };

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

  // Live awareness: notice when another organiser saves, without replacing what is on screen.
  const revRef = useRef<number | null>(null);
  revRef.current = ev?.revision ?? null;
  const busyRef = useRef(busy);
  busyRef.current = busy;
  useEffect(() => {
    const tick = async () => {
      if (document.hidden || busyRef.current || revRef.current === null) return;
      try {
        const latest = await api.getEvent();
        if (revRef.current !== null && latest.revision > revRef.current) setRemote(latest);
      } catch { /* the offline banner is handled by user actions */ }
    };
    const t = setInterval(tick, 4000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (remote && ev && ev.revision >= remote.revision) setRemote(null);
  }, [ev, remote]);
  useEffect(() => {
    if (remote) setAnnounce(`Another organiser saved revision ${remote.revision}.`);
  }, [remote?.revision]);

  useEffect(() => {
    const onHash = () => {
      setView(location.hash === "#usher" ? "usher" : "plan");
      setWelcome(location.hash === "#welcome");
    };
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
      say({ tone: "ok", text: commandText(c, ev.groupNames, next.revision) });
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

  /** Release promises the organiser has agreed to, then show the plan straight away. */
  const releaseAndReplan = async (groupIds: string[]) => {
    if (!ev) return;
    setBusy("saving");
    try {
      let current = ev;
      for (const gid of groupIds) current = await api.command(current.revision, { type: "unlockGroup", groupId: gid });
      setEv(current);
      setBusy("solving");
      const p = await api.propose(current.revision);
      setProposal(p);
      say({ tone: "ok", text: `Released the promise to ${groupIds.map((g) => groupName(g, ev.groupNames)).join(" and ")} (revision ${current.revision}). Review the new plan before approving.` });
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  };

  const onRemedy = (r: Remedy) => {
    if (r.kind === "splitGroup" && r.parts) {
      setSplit({ groupId: r.groupId, parts: r.parts });
      return;
    }
    const ids = r.groupIds ?? [r.groupId];
    const names = ids.map((g) => groupName(g, ev?.groupNames)).join(" and ");
    setPending({
      kicker: "Breaks a promise — needs their agreement",
      title: `Let ${names} move?`,
      body: `${r.outcome} Their lock is released first; no one moves until you approve a plan.`,
      consent: `${names} have agreed to move to another table.`,
      confirmLabel: "Release and recalculate",
      action: () => releaseAndReplan(ids),
    });
  };

  const askCancel = (groupId: string) => {
    if (!ev) return;
    const n = ev.guests.filter((g) => g.groupId === groupId && g.confirmed).length;
    setPending({
      kicker: "Attendance change",
      title: `Cancel ${groupName(groupId, ev.groupNames)}?`,
      body: `${n} ${n === 1 ? "person leaves" : "people leave"} the confirmed list and ${n === 1 ? "their place is" : "their places are"} freed in the approved chart. Others stay where they are; find a plan to use the space.`,
      consent: "The family has told us they are not coming.",
      confirmLabel: "Cancel attendance",
      tone: "danger",
      action: () => runCommand({ type: "cancelGroup", groupId }),
    });
  };

  const askVenue = (t: Table, change: Partial<Table>) => {
    const parts = [
      change.warmth && `warmth becomes ${WARMTH_LABEL[change.warmth].toLowerCase()}`,
      change.capacity !== undefined && `${change.capacity} usable places`,
      change.wheelchairSpaces !== undefined && `${change.wheelchairSpaces} wheelchair place${change.wheelchairSpaces === 1 ? "" : "s"}`,
    ].filter(Boolean);
    setPending({
      kicker: "Venue change",
      title: change.capacity === 0 ? `Mark ${t.id} as unusable?` : `Update ${t.id}?`,
      body: `${t.id}: ${parts.join(", ")}. The approved chart stays as it is; anyone whose seat no longer meets their needs is flagged, and settled guests are only moved by a plan you approve.`,
      consent: "The venue team has confirmed this change.",
      confirmLabel: "Save venue change",
      action: () => runCommand({ type: "updateTable", tableId: t.id, ...change }),
    });
  };

  const approve = async () => {
    if (!ev || !proposal?.proposalId || busy) return;
    setBusy("saving");
    try {
      const next = await api.approve(ev.revision, proposal.proposalId);
      setEv(next);
      setProposal(null);
      if (!next.alreadyApplied) setCelebrate((n) => n + 1);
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

  // Keyboard shortcuts. Approving is deliberately never a single key.
  const findRef = useRef(findPlan);
  findRef.current = findPlan;
  const modalOpen = !!(pending || split || showKeys);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      const typing = !!el && (["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) || el.isContentEditable);
      if (e.key === "?" && !typing) { e.preventDefault(); setShowKeys((s) => !s); return; }
      if (modalOpen || typing) return;
      if (e.key === "/") {
        e.preventDefault();
        if (location.hash === "#usher") location.hash = "#plan";
        setTimeout(() => document.getElementById("guest-search")?.focus(), 0);
      } else if (e.key === "f" || e.key === "F") {
        if (location.hash !== "#usher") { e.preventDefault(); findRef.current(); }
      } else if (e.key === "u" || e.key === "U") {
        location.hash = "#usher";
      } else if (e.key === "p" || e.key === "P") {
        location.hash = "#plan";
      } else if (e.key === "Escape") {
        setSelectedTable(null);
        setSelectedGroup(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modalOpen]);

  const approvedOcc = useMemo(() => (ev ? occupancy(ev.guests, ev.tables) : {}), [ev]);
  const proposedOcc = useMemo(() => (ev && proposal?.assignments ? proposedOccupancy(ev, proposal) : null), [ev, proposal]);
  const deltas = useMemo(() => tableDeltas(proposal?.moves ?? []), [proposal]);
  const changed = useMemo(() => new Set(proposal?.changedTables ?? []), [proposal]);
  const labels = useMemo(() => Object.fromEntries((ev?.guests ?? []).map((g) => [g.id, g.label])), [ev]);
  const hasPending = useMemo(() => !!ev && [...groupsOf(ev.guests).values()].some((gs) => gs.some((g) => !g.confirmed)), [ev]);

  if (welcome) {
    return (
      <div className="app">
        <Landing onOpen={openFromLanding} />
      </div>
    );
  }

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
        {!offline && (
          <div className="skeleton" aria-hidden="true">
            <div className="sk-row">{[0, 1, 2, 3, 4].map((i) => <span key={i} className="sk sk-stat" />)}</div>
            <div className="sk-row"><span className="sk sk-hall" /><span className="sk sk-side" /></div>
          </div>
        )}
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
          <a href="#welcome" className="seg-about">About</a>
          <a href="#plan" aria-current={view === "plan" ? "page" : undefined}>Planner</a>
          <a href="#usher" aria-current={view === "usher" ? "page" : undefined}>Usher</a>
        </nav>
      </header>

      {view === "plan" && <section className="stats" aria-label="Wedding overview">
        <div className="stat rev">
          <span className="stat-label">Approved revision</span>
          <span className="stat-num"><CountUp value={ev.revision} /></span>
          <span className="stat-sub">last saved chart</span>
        </div>
        <div className="stat"><span className="stat-label">Confirmed</span><span className="stat-num"><CountUp value={ev.counts.confirmed} /></span><span className="stat-sub">of {ev.counts.confirmed + ev.counts.pending} invited</span></div>
        <div className="stat"><span className="stat-label">Seated</span><span className="stat-num"><CountUp value={ev.counts.assigned} /></span><span className="stat-sub">of {ev.counts.places} places</span></div>
        <div className={`stat ${ev.counts.waiting ? "attn" : "calm"}`}>
          <span className="stat-label">Waiting</span>
          <span className="stat-num"><CountUp value={ev.counts.waiting} /></span>
          <span className="stat-sub">{ev.counts.waiting ? "need a table" : "everyone placed"}</span>
        </div>
        <div className="stat"><span className="stat-label">Locked</span><span className="stat-num"><CountUp value={ev.counts.locked} /></span><span className="stat-sub">promised places</span></div>
      </section>}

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
      {remote && stale === null && (
        <div className="banner live" role="status">
          <span className="live-dot" aria-hidden="true" />
          <span>
            <strong>Another organiser just saved revision {remote.revision}.</strong>{" "}
            {(remote.history ?? []).filter((h) => h.revision > ev.revision).map((h) => h.text).reverse().join(" ")}
            {proposal?.proposalId ? ` Your proposal from revision ${proposal.baseRevision} can no longer be approved.` : ""}
          </span>
          <button type="button" className="btn btn-primary btn-sm"
            onClick={() => { setEv(remote); setProposal(null); setRemote(null); say(null); }}>
            Show revision {remote.revision}
          </button>
        </div>
      )}
      {view === "plan" && (ev.attention?.length ?? 0) > 0 && (
        <div className="banner attention" role="alert">
          <span className="banner-icon" aria-hidden="true">!</span>
          <div>
            <strong>The approved chart no longer fits the venue.</strong>
            <ul>
              {ev.attention!.map((a, i) => (
                <li key={i}>
                  {a.message}{a.locked ? " Includes guests promised this table." : ""}{" "}
                  <button type="button" className="linkish" onClick={() => setSelectedTable(a.table)}>Open {a.table}</button>
                </li>
              ))}
            </ul>
          </div>
          {!proposal && (
            <button type="button" className="btn btn-primary btn-sm" onClick={findPlan} disabled={!!busy}>Find a plan</button>
          )}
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
                <span className="kicker">{T.kicker} · {T.revision} {handoff?.approvedRevision ?? "—"}</span>
                <h2 className="display" lang={lang}>{T.title}</h2>
              </div>
              <div className="usher-tools no-print">
                <div className="lang-switch" role="group" aria-label="Language for ushers">
                  {LANGS.map((l) => (
                    <button key={l.id} type="button" lang={l.id} aria-pressed={lang === l.id} onClick={() => chooseLang(l.id)}>{l.label}</button>
                  ))}
                </div>
                <button type="button" className="btn btn-secondary" onClick={() => window.print()}>{T.print}</button>
              </div>
            </div>
            {!handoff || handoff.instructions.length === 0 ? (
              <p className="empty-state" lang={lang}>{T.empty}</p>
            ) : (
              <>
                <div className="run-progress" aria-live="polite">
                  <div className="run-bar"><span style={{ width: `${(100 * handoff.instructions.filter((i) => done[i.order]).length) / handoff.instructions.length}%` }} /></div>
                  <span lang={lang}>
                    {T.progress(handoff.instructions.filter((i) => done[i.order]).length, handoff.instructions.length)}
                    {" · "}{handoff.instructions.every((i) => done[i.order]) ? T.allDone : T.order}
                  </span>
                </div>
                <ol className="run-sheet">
                  {handoff.instructions.map((i) => (
                    <li key={i.order} className={done[i.order] ? "done" : ""}>
                      <span className="run-num" aria-hidden="true">{done[i.order] ? "✓" : i.order}</span>
                      <div className="run-body">
                        <div className="route big">
                          <span className="pill" lang={lang}>{i.from ?? T.entry}</span>
                          <span className="route-arrow" aria-hidden="true">⟶</span>
                          <span className="pill to">{i.to}</span>
                          <span className="run-count" lang={lang}>{T.guests(i.labels.length)}</span>
                        </div>
                        <p>{i.labels.join(", ")}</p>
                        {i.coordinated && <small className="warn-text" lang={lang}>{T.coordinate}</small>}
                      </div>
                      <label className="run-check no-print">
                        <input type="checkbox" checked={!!done[i.order]} onChange={() => toggleDone(i.order)} />
                        <span lang={lang}>{T.done}</span>
                      </label>
                    </li>
                  ))}
                </ol>
              </>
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
                    {!busy && <kbd className="kbd-hint" aria-hidden="true">F</kbd>}
                  </button>
                </div>
              </div>
              <p className="hall-hint">
                {(ev.attention?.length ?? 0) > 0
                  ? "Some seated guests no longer fit their table. Find the smallest change that fixes it."
                  : ev.counts.waiting > 0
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
                  alerts={new Set((ev.attention ?? []).map((a) => a.table))}
                />
              </details>
              <ul className="legend" aria-label="Legend">
                <li><span className="lg seat-taken" />Seated</li>
                <li><span className="lg seat-empty" />Free</li>
                <li><span className="lg seat-wheel" />Free wheelchair place</li>
                <li><span className="lg seat-arriving" />Arriving in proposal</li>
                <li>
                  <svg className="lg-svg" viewBox="-8 -8 16 16" aria-hidden="true">
                    <rect x={-7.5} y={-7.5} width={15} height={15} rx={4.5} fill="#fff3dc" stroke="#e0a63a" />
                    <path d="M0,-4.5 C2.8,-1.5 3.6,0.6 3.6,2 C3.6,4.2 1.9,5.4 0,5.4 C-1.9,5.4 -3.6,4.2 -3.6,2 C-3.6,0.4 -2.4,-0.6 -1.6,-1.6 C-1.4,0 -0.6,0.8 0.2,0.8 C0.2,-1 -0.6,-2.6 0,-4.5 Z" fill="#d9781c" />
                  </svg>
                  Heater
                </li>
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
                <VenueEditor table={tableInfo} busy={!!busy} onSave={(c) => askVenue(tableInfo, c)} />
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
            <ImportCheck />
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
                onRemedy={onRemedy}
              />
            ) : ev.lastApprovalId && ev.counts.waiting === 0 && !(ev.attention?.length) ? (
              <section className="card saved-card">
                <span className="saved-seal" aria-hidden="true">✓</span>
                <span className="kicker">Approved chart · revision {ev.revision}</span>
                <h2 className="display">Everyone has a place</h2>
                <p className="muted">
                  {ev.counts.assigned} of {ev.counts.confirmed} confirmed guests are seated and {ev.counts.locked} promises are kept.
                  The usher sheet shows only these approved moves.
                </p>
                <div className="row-actions">
                  <a className="btn btn-primary" href="#usher">Open the usher sheet</a>
                </div>
              </section>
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
              onCancelGroup={askCancel}
              pairs={ev.separatePairs ?? []}
            />
            <Activity history={ev.history ?? []} current={ev.revision} />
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
      {pending && (
        <ConfirmDialog
          kicker={pending.kicker}
          title={pending.title}
          consent={pending.consent}
          confirmLabel={pending.confirmLabel}
          tone={pending.tone}
          onCancel={() => setPending(null)}
          onConfirm={async () => { const p = pending; setPending(null); await p.action(); }}
        >
          <p className="muted">{pending.body}</p>
        </ConfirmDialog>
      )}
      {celebrate > 0 && <Celebration key={celebrate} onDone={() => setCelebrate(0)} />}
      {showKeys && <Shortcuts onClose={() => setShowKeys(false)} />}
      <footer className="foot">
        <span>Fictional demo wedding · local build · storage: {ev?.storage ?? "unknown"}</span>
        <button type="button" className="linkish foot-keys" onClick={() => setShowKeys(true)}>
          Keyboard shortcuts <kbd>?</kbd>
        </button>
        <span>The organiser makes the final decision.</span>
      </footer>
    </div>
  );
}
