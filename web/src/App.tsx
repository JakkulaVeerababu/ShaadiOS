import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, ApiError, EVENT_ID, browserMode, type ManualMove } from "./api";
import { Activity } from "./Activity";
import { Review } from "./Review";
import { Dispatch } from "./Dispatch";
import { secureMode } from "./session";
import type { Role } from "./Auth";
import { Landing } from "./Landing";
import { ConfirmDialog } from "./Dialogs";
import { Celebration, Shortcuts } from "./Flourish";
import { GuestPanel, SplitDialog } from "./GuestPanel";
import { ImportCheck, startFreshDemo } from "./ImportCheck";
import { canProtect, groupName, groupsOf, journey, occupancy, pairParts, proposedOccupancy, tableDeltas, WARMTH_LABEL } from "./logic";
import { ProposalPanel } from "./ProposalPanel";
import type { Command, EventView, Handoff, Proposal, Remedy, Table } from "./types";
import { VenueMap, type HallLayer } from "./VenueMap";
import { FastFind } from "./FastFind";
import { HallView } from "./HallView";
import { Maximize2 } from "lucide-react";
import { LANGS, USHER_TEXT, type Lang } from "./usherText";
import { UsherRun } from "./UsherRun";

import { Overview, ExportChart, TableGuide, NextStep, useDialogFocus, wheelchairUse } from "./PlanningTools";
import { ArrowLeft, Minus, Plus, Scan, FilePlus2, ScanLine, ShieldCheck, FlaskConical, ArrowLeftRight, WandSparkles, Search, Accessibility, Flame, Armchair, LayoutGrid } from "lucide-react";
import { MovementReplay } from "./MovementReplay";
import "./rehearsal.css";
const ArrivalDesk = lazy(()=>import("./ArrivalDesk").then(m=>({default:m.ArrivalDesk})));
const Rehearsal = lazy(()=>import("./RehearsalPanel"));
const SeatChange = lazy(()=>import("./SeatChange"));

export type PlannerTool = "scenario" | "resilience" | "arrival" | "scale" | "manual";
function linkedTool(): PlannerTool | null {
  switch(location.hash) {
    case "#simulate": return "scenario";
    case "#resilience": return "resilience";
    case "#scale": return "scale";
    case "#move": return "manual";
    case "#arrivals": return "arrival";
    default: return null;
  }
}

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
  if (c.type === "updateGuest") return `Guest details saved as revision ${rev}. Anyone whose seat no longer fits is flagged.`;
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
          <input type="number" min={0} max={30} value={capacity} onChange={e => {
            const places=Math.max(0,Math.min(30,Math.trunc(Number(e.target.value)||0)));
            setCapacity(places);
            setWheel(w=>Math.min(w,places));
          }} />
        </label>
        <label>Wheelchair places
          <input type="number" min={0} max={capacity} value={wheel} onChange={e => setWheel(Math.min(capacity,Math.max(0,Math.trunc(Number(e.target.value)||0))))} />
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

function usherShell():EventView {
  return {eventId:EVENT_ID,name:"Usher sheet",revision:0,tables:[],guests:[],waitingIds:[],
    counts:{confirmed:0,assigned:0,waiting:0,places:0,pending:0,locked:0},
    separationCount:0,approvedRevision:null,lastApprovalId:null};
}
export default function App({role="organizer"}:{role?:Role}) {
  const usherOnly = role==="usher";
  const canEdit = role==="organizer";
  const allowImport = canEdit && !secureMode;
  const [tool,setTool]=useState<PlannerTool|null>(()=>canEdit ? linkedTool() : null);
  const [protect,setProtect]=useState<string|null>(null);
  const [manualError,setManualError]=useState("");
  const [finder,setFinder]=useState(false);
  const [layer,setLayer]=useState<HallLayer>("seating");
  const [expanded,setExpanded]=useState(false);
  const closeTool=()=>{
    if(linkedTool()) history.replaceState(history.state, "", "#plan");
    setTool(null);
    setProtect(null);
    setManualError("");
  };
  const [ev, setEv] = useState<EventView | null>(null);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  // Preserve only totals for a side-by-side comparison. A stale proposal cannot be reapplied.
  const lastTotals = useRef<Pick<Proposal, "baseRevision" | "counts" | "unmetPreferences"> | null>(null);
  const [comparison, setComparison] = useState<typeof lastTotals.current>(null);
  const preview = (p: Proposal) => {
    if (p.proposalId && p.counts) {
      const { baseRevision, counts, unmetPreferences } = p;
      const last = lastTotals.current;
      if (last?.baseRevision !== baseRevision) setComparison(last);
      lastTotals.current = { baseRevision, counts, unmetPreferences };
    }
    setProposal(p);
  };
  const [busy, setBusy] = useState<false | "solving" | "saving" | "loading" | "approving">(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [stale, setStale] = useState<number | null>(null);
  const [offline, setOffline] = useState(false);
  const [selectedTable, setSelectedTable] = useState<string | null>(null);
  const [selectedGroup, setSelectedGroup] = useState<string | null>(null);
  const [split, setSplit] = useState<{ groupId: string; parts: string[][] } | null>(null);
  const [view, setView] = useState<"plan" | "usher">(usherOnly || location.hash === "#usher" ? "usher" : "plan");
  const [welcome, setWelcome] = useState(() =>
    location.hash === "#welcome" ||
    (!location.hash && !new URLSearchParams(location.search).has("event") && !localStorage.getItem("shaadios-welcomed")));
  const [reviewing, setReviewing] = useState(location.hash === "#review");
  const [importing, setImporting] = useState(location.hash === "#import");
  const [zoom, setZoom] = useState(100);
  const [original, setOriginal] = useState(false);
  const openFromLanding = (to: "plan" | "usher" | "import") => {
    localStorage.setItem("shaadios-welcomed", "1");
    location.hash = to;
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
  const [remote, setRemote] = useState<EventView | null>(null);
  const [lang, setLang] = useState<Lang>(() => (localStorage.getItem("shaadios-usher-lang") as Lang) || "en");
  const T = USHER_TEXT[lang] ?? USHER_TEXT.en;
  const chooseLang = (l: Lang) => { setLang(l); localStorage.setItem("shaadios-usher-lang", l); };
  const acceptHandoff = useCallback((next: Handoff) => {
    // Ignore a slow poll that started before a successful tick or approval.
    setHandoff(old => {
      if (old && old.revision != null && next.revision != null &&
          (old.revision > next.revision || (old.revision === next.revision &&
            (old.progressVersion ?? 0) > (next.progressVersion ?? 0)))) return old;
      return next;
    });
  }, []);

  const say = (n: Notice) => {
    setNotice(n);
    if (n) setAnnounce(n.text);
  };

  useEffect(() => {
    if (notice?.tone !== "ok") return;
    const t = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(t);
  }, [notice]);

  useEffect(()=>{ setOriginal(false); }, [proposal]);
  // On a narrow phone, lead with the move list and let the organiser expand the map.
  useEffect(() => {
    setMapOpen(!(narrow && proposal));
    if (proposal) {
      const decision = document.querySelector<HTMLElement>(".decision");
      if (decision && (narrow || decision.getBoundingClientRect().top < 0)) decision.scrollIntoView({block:"start"});
    }
  }, [narrow, proposal]);

  const refresh = useCallback(async () => {
    try {
      const e = usherOnly ? usherShell() : await api.getEvent();
      setEv(e);
      setProposal(p => p?.baseRevision === e.revision ? p : null);
      say(null);
      setOffline(false);
      setStale(null);
      return e;
    } catch (err) {
      if (err instanceof ApiError && err.status === 0) setOffline(true);
      else say({ tone: "bad", text: (err as Error).message });
      return null;
    }
  }, [usherOnly]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Keep the old revision read-only until its replacement has fully loaded.
  const resetDetected = !!(remote && ev && remote.revision < ev.revision);
  const blocked = !!busy || offline || stale !== null || resetDetected;
  const readOnly = blocked || !canEdit;
  const reloadChart = async () => {
    if (busy) return;
    setBusy("loading");
    try {
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  // Live awareness: notice when another organiser saves, without replacing what is on screen.
  const revRef = useRef<number | null>(null);
  revRef.current = ev?.revision ?? null;
  const busyRef = useRef(busy);
  busyRef.current = busy;
  useEffect(() => {
    if (usherOnly) return; // Restricted accounts only poll their own handoff below.
    let active = true;
    let loading = false;
    const tick = async () => {
      if (loading || document.hidden || busyRef.current || revRef.current === null) return;
      const sampled = revRef.current;
      loading = true;
      try {
        const latest = await api.getEvent();
        if (active && !busyRef.current && sampled === revRef.current) {
          // A reset can move the revision backwards or undo a pending notification.
          setRemote(latest.revision === sampled ? null : latest);
        }
      } catch {
        if (active && !busyRef.current && sampled === revRef.current) setOffline(true);
      } finally {
        loading = false;
      }
    };
    const t = setInterval(tick, 4000);
    return () => { active = false; clearInterval(t); };
  }, [usherOnly]);
  useEffect(() => {
    if (remote && ev && ev.revision === remote.revision) setRemote(null);
  }, [ev, remote]);
  useEffect(() => {
    if (remote) setAnnounce(resetDetected
      ? `The seating chart was reset to revision ${remote.revision}.`
      : `Another organiser saved revision ${remote.revision}.`);
  }, [remote?.revision, resetDetected]);

  useEffect(() => {
    const onHash = () => {
      if (usherOnly) return;
      if (location.hash === "#main") return;
      setView(location.hash === "#usher" ? "usher" : "plan");
      setWelcome(location.hash === "#welcome");
      setReviewing(location.hash === "#review");
      setTool(canEdit ? linkedTool() : null);
      setExpanded(false);
      setFinder(false);
      setProtect(null);
      setManualError("");
      setImporting(location.hash === "#import");
      setPending(null);
      setShowKeys(false);
      setSplit(null);
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [canEdit,usherOnly]);

  useEffect(() => {
    setHandoff(null);
    if (view !== "usher" || !ev || offline || remote || stale !== null) return;
    let active = true;
    let loading = false;
    const read = async () => {
      if (loading) return;
      loading = true;
      try {
        const sheet = await api.handoff();
        if (active) acceptHandoff(sheet);
      } catch {
        if (active) setOffline(true);
      } finally {
        loading = false;
      }
    };
    read();
    const timer = window.setInterval(() => { if (!document.hidden) read(); }, 4000);
    return () => { active = false; window.clearInterval(timer); };
  }, [view, ev?.revision, offline, remote, stale, acceptHandoff]);

  const handleError = (err: unknown) => {
    if (err instanceof ApiError && err.status === 409) {
      const current = (err.details as { currentRevision?: number } | undefined)?.currentRevision ?? null;
      setStale(current);
      requestAnimationFrame(() => document.querySelector(".banner.warn")?.scrollIntoView({ block: "center" }));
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

  const runCommand = async (c: Command): Promise<boolean> => {
    if (!ev || readOnly) return false;
    setBusy("saving");
    try {
      const next = await api.command(ev.revision, c);
      setEv(next);
      setProposal(null);
      say({ tone: "ok", text: commandText(c, ev.groupNames, next.revision) });
      if (c.type === "confirmGroup" || c.type === "splitGroup") {
        setSelectedGroup(null);
        requestAnimationFrame(() => document.getElementById("solve")?.focus());
      }
      return true;
    } catch (err) {
      handleError(err);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const previewManual = async (manual: ManualMove) => {
    if (!ev || readOnly || remote) return;
    setBusy("solving");
    setManualError("");
    try {
      const plan = await api.propose(ev.revision,manual);
      if (!plan.assignments || !plan.proposalId) {
        setManualError(plan.message);
        return;
      }
      preview(plan);
      closeTool();
      say(null);
      setAnnounce(plan.message);
      requestAnimationFrame(()=>document.querySelector<HTMLElement>(".decision")?.focus());
    } catch (err) {
      if(err instanceof ApiError && (err.status===409 || err.status===0)) handleError(err);
      else setManualError(err instanceof Error ? err.message : "Unable to check these seats. Try again.");
    } finally { setBusy(false); }
  };

  const findPlan = async () => {
    if (!ev || readOnly) return;
    setBusy("solving");
    say(null);
    setAnnounce("Calculating a plan…");
    try {
      const p = await api.propose(ev.revision);
      preview(p);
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
    if (!ev || readOnly) return;
    setBusy("saving");
    try {
      let current = ev;
      for (const gid of groupIds) {
        current = await api.command(current.revision, { type: "unlockGroup", groupId: gid });
        setEv(current);
        setProposal(null);
      }
      setBusy("solving");
      const p = await api.propose(current.revision);
      preview(p);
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
      body: `${n} ${n === 1 ? "person leaves" : "people leave"} the confirmed list. Their seats become available. Find a plan to use the space.`,
      consent: "The family has told us they are not coming.",
      confirmLabel: "Cancel attendance",
      tone: "danger",
      action: async () => { await runCommand({ type: "cancelGroup", groupId }); },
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
      body: `${t.id} · ${parts.join(", ")}. Everyone keeps their current seat. We’ll flag any seat that no longer meets a guest’s needs. You can then review a new plan.`,
      consent: "The venue team has confirmed this change.",
      confirmLabel: "Save venue change",
      action: async () => { await runCommand({ type: "updateTable", tableId: t.id, ...change }); },
    });
  };

  const approve = async () => {
    if (!ev || !proposal?.proposalId || readOnly) return;
    setBusy("approving");
    try {
      const next = await api.approve(ev.revision, proposal.proposalId);
      setEv(next);
      setProposal(null);
      lastTotals.current = null;
      setComparison(null);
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
  const modalOpen = !!(pending || split || showKeys || (canEdit && tool) || finder);
  useDialogFocus(modalOpen);
  useEffect(() => {
    if (welcome || importing || reviewing || usherOnly) return;
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector("dialog[open]")) return;
      if ((e.metaKey||e.ctrlKey) && e.key.toLowerCase()==="k" && !modalOpen && view==="plan" && ev){
        e.preventDefault();
        setFinder(true);
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      const typing = !!el && (["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) || el.isContentEditable);
      if (e.key === "?" && !typing && (!modalOpen || showKeys)) { e.preventDefault(); setShowKeys((s) => !s); return; }
      if (modalOpen || typing) return;
      if (e.key === "/") {
        e.preventDefault();
        if (view === "usher") location.hash = "#plan";
        setTimeout(() => document.getElementById("guest-search")?.focus(), 0);
      } else if (e.key === "f" || e.key === "F") {
        if (view !== "usher") { e.preventDefault(); findRef.current(); }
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
  }, [modalOpen, welcome, importing, reviewing, showKeys, view, usherOnly, ev]);

  const approvedOcc = useMemo(() => (ev ? occupancy(ev.guests, ev.tables) : {}), [ev]);
  const proposedOcc = useMemo(() => (ev && proposal?.assignments ? proposedOccupancy(ev, proposal) : null), [ev, proposal]);
  const deltas = useMemo(() => tableDeltas(proposal?.moves ?? []), [proposal]);
  const changed = useMemo(() => new Set(proposal?.changedTables ?? []), [proposal]);
  const labels = useMemo(() => Object.fromEntries((ev?.guests ?? []).map((g) => [g.id, g.label])), [ev]);
  const hasPending = !!ev?.counts.pending;
  const protectable = useMemo(() => new Set([...groupsOf(ev?.guests ?? [])]
    .filter(([,members]) => canProtect(members)).map(([id]) => id)), [ev]);

  const pickTable = (id: string) => {
    setSelectedGroup(null);
    setSelectedTable(id);
    requestAnimationFrame(() => document.querySelector<HTMLElement>(".roster")?.focus());
  };
  if (reviewing && !secureMode) return <Review />;
  if (welcome && !secureMode) return <Landing onOpen={openFromLanding} />;
  if (importing && allowImport) return <main className="import-page">
    <header>
      <a href="#welcome" className="wordmark"><img src={import.meta.env.BASE_URL+"lotus.svg"} alt=""/>ShaadiOS</a>
      <a href="#plan" className="linkish"><ArrowLeft size={16} aria-hidden/>Back to planner</a>
    </header>
    <h1>Start a new wedding</h1>
    <p>Bring your venue and guest lists together. Each wedding has its own chart and local link.</p>
    <ImportCheck initialOpen />
  </main>;

  if (!ev) {
    return (
      <main className="splash">
        <img src={import.meta.env.BASE_URL+"lotus.svg"} alt="" width={76} />
        <h1>ShaadiOS</h1>
        <p role="status" className="muted">
          {offline
            ? "Cannot reach the local planning service. Check that the API is running and try again."
            : notice?.text ?? "Opening the seating chart…"}
        </p>
        {offline || notice ? <div className="row-actions">
          <button className="btn btn-primary" onClick={reloadChart} disabled={!!busy}>Retry</button>
          {!secureMode && <a className="btn btn-secondary" href="?event=winter-wedding-demo#plan">Open the demo wedding</a>}
          {allowImport && <a className="btn btn-secondary" href="#import">New wedding</a>}
        </div> : (
          <div className="skeleton" aria-hidden="true">
            <div className="sk-row">{[0, 1, 2, 3, 4].map((i) => <span key={i} className="sk sk-stat" />)}</div>
            <div className="sk-row"><span className="sk sk-hall" /><span className="sk sk-side" /></div>
          </div>
        )}
      </main>
    );
  }

  const steps = journey(ev, proposal, hasPending);
  const mapColumns = Math.max(...ev.tables.map(t => t.x)) + 2;
  const roster = selectedTable ? ev.guests.filter((g) => g.table === selectedTable && g.confirmed) : [];
  const arriving = selectedTable && proposal?.assignments
    ? ev.guests.filter((g) => proposal.assignments![g.id] === selectedTable && g.table !== selectedTable)
    : [];
  const tableInfo = ev.tables.find((t) => t.id === selectedTable);
  const displayedOccupancy = (!original && proposedOcc) || approvedOcc;
  const wheel = wheelchairUse(ev, original ? null : proposal);
  const free = (t:Table) => Math.max(0,t.capacity-(displayedOccupancy[t.id]??0));
  const remaining = ev.tables.reduce((n,t)=>n+free(t),0);
  const warmPlaces = ev.tables.filter(t=>t.warmth==="warm").reduce((n,t)=>n+free(t),0);
  const accessPlaces = ev.tables.reduce((n,t)=>n+Math.min(free(t),Math.max(0,t.wheelchairSpaces-(wheel[t.id]??0))),0);
  const metric = (n:number) => n+" free "+(n===1?"place":"places");
  const venue = {
    tables: ev.tables, approved: approvedOcc, proposed: original ? null : proposedOcc,
    wheelchairUse: wheel, layer, leaving: original ? {} : deltas.leaving,
    arriving: original ? {} : deltas.arriving, changed: original ? new Set<string>() : changed,
    moves: original ? [] : proposal?.moves ?? [], alerts: new Set((ev.attention ?? []).map(a=>a.table)),
  };
  const layers = (
    <div className="view-switch">
      <div role="group" aria-label="Floor plan layers">
        {([
          ["seating","Seats",LayoutGrid],["space","Free places",Armchair],
          ["warmth","Warmth",Flame],["access","Access",Accessibility],
        ] as const).map(([id,name,Icon])=>
          <button key={id} type="button" aria-pressed={layer===id} onClick={()=>setLayer(id)}>
            <Icon size={15} aria-hidden/>{name}
          </button>)}
      </div>
      <span aria-live="polite">{layer==="access"?metric(accessPlaces)+" for wheelchairs":
        layer==="warmth"?metric(warmPlaces)+" by heaters":
        layer==="space"?metric(remaining)+" across "+ev.tables.filter(free).length+(ev.tables.filter(free).length===1?" table":" tables"):
        ev.tables.length+" tables · "+ev.counts.places+" places"}</span>
    </div>
  );
  const compare = proposedOcc && (
    <div className="compare-tools" role="group" aria-label="Compare seating">
      <button aria-pressed={original} onClick={()=>setOriginal(true)}>Current</button>
      <button aria-pressed={!original} onClick={()=>setOriginal(false)}>Proposed</button>
    </div>
  );

  return (
    <div className={"app "+(view==="plan"?"planning":"usher-view")}>
      <a href="#main" className="skip" onClick={e=>{
        e.preventDefault();
        document.getElementById("main")?.focus();
      }}>{view === "plan" ? "Skip to planning" : T.skip}</a>
      <header className="masthead">
        <div className="brand">
          <img src={import.meta.env.BASE_URL+"lotus.svg"} width={42} height={42} alt="" />
          <div>
            <h1>ShaadiOS</h1>
            <p title={ev.name}>{ev.name}</p>
          </div>
        </div>
        {!usherOnly && <ol className="journey" aria-label="Progress">
          {steps.map((s, i) => (
            <li key={s.label} className={s.state} aria-current={s.state === "current" ? "step" : undefined}>
              <span className="j-dot" aria-hidden="true">{s.state === "done" ? "✓" : i + 1}</span>
              <span className="j-label">{s.label}</span>
            </li>
          ))}
        </ol>}
        {!usherOnly && <nav className="seg" aria-label="Views">
          {!secureMode && <a href="#welcome" className="seg-about">About</a>}
          <a href="#plan" aria-current={view === "plan" ? "page" : undefined}>Planner</a>
          <a href="#usher" aria-current={view === "usher" ? "page" : undefined}>Usher</a>
          {allowImport && <a href="#import"><FilePlus2 size={15} aria-hidden/>New wedding</a>}
        </nav>}
      </header>

      {view === "plan" && <Overview ev={ev} />}
      {view==="plan" && <div className="studio-bar no-print">
        <button type="button" className="quick-launch" aria-label="Quick search" aria-keyshortcuts="Control+k Meta+k" onClick={()=>setFinder(true)}>
          <Search size={17}/> <span>Find a guest, table or tool</span><kbd>Ctrl K</kbd>
        </button>
      {canEdit && <div className="planner-actions no-print" role="group" aria-label="Wedding tools">
        <button type="button" disabled={readOnly || !!remote} onClick={()=>setTool("manual")}><ArrowLeftRight size={17}/>Move or swap</button>
        <button type="button" disabled={readOnly || !!remote} onClick={()=>setTool("scenario")}><FlaskConical size={17}/>Crisis simulator</button>
        <button type="button" disabled={readOnly || !!remote} onClick={()=>setTool("resilience")}><ShieldCheck size={17}/>Resilience check</button>
        <button type="button" className="desk-open" disabled={readOnly || !!remote} onClick={()=>setTool("arrival")}><ScanLine size={17}/>Arrival desk</button>
      </div>}
      </div>}
      {finder && <FastFind ev={ev} tools={canEdit && !readOnly && !remote} onClose={()=>setFinder(false)}
        onPick={item=>{
          setFinder(false);
          if(item.kind==="tool") setTool(item.id);
          else if(item.kind==="table") pickTable(item.id);
          else {
            setSelectedGroup(item.id);
            requestAnimationFrame(()=>document.querySelector<HTMLElement>(".group-card")?.focus());
          }
        }}/>}
      {view==="plan" && canEdit && tool && <Suspense fallback={<p role="status">Opening wedding tools…</p>}>
        {tool==="manual" ? <SeatChange ev={ev} initialTable={selectedTable} initialGroup={selectedGroup}
          error={manualError} busy={!!busy} stale={!!remote || offline || stale!==null} onClose={closeTool} onPreview={previewManual}/> :
         tool==="arrival" ? <ArrivalDesk key={ev.eventId} ev={ev} disabled={readOnly || !!remote} onClose={closeTool}/> :
          <Rehearsal key={ev.eventId+"-"+ev.revision+"-"+tool} ev={ev} initial={tool} protect={protect}
            proposal={proposal} stale={!!remote || offline || stale!==null} onClose={closeTool}/>}
      </Suspense>}
      {browserMode && view === "plan" && <div className="browser-mode">
        <span>Browser demo · Saved in this browser only · Use fictional data</span>
        <div>
          <button className="linkish" type="button" disabled={!!busy} onClick={async () => {
            setBusy("saving");
            try { await startFreshDemo(); }
            catch (err) { handleError(err); setBusy(false); }
          }}>Start a fresh demo</button>
          <a href="#review">Review the demo</a>
        </div>
      </div>}

      <div className="sr-only" aria-live="assertive" role="status">{view === "plan" ? announce : ""}</div>

      {offline && (
        <div className="banner bad" role="alert">
          {view === "usher" ? <span lang={lang}>{T.offline}</span> : <span><strong>Offline.</strong> The last loaded chart may be outdated.</span>}
          <button type="button" className="btn btn-secondary btn-sm" onClick={reloadChart} disabled={!!busy}>{view === "usher" ? T.retry : "Retry"}</button>
        </div>
      )}
      {stale !== null && (
        <div className="banner warn" role="alert">
          <span className="banner-icon" aria-hidden="true">↻</span>
          <span>
            <strong>Another organiser saved a change.</strong> Revision {stale} is now current; you were looking at revision {ev.revision}. Nothing of yours was saved.
          </span>
          <button type="button" className="btn btn-primary btn-sm" onClick={reloadChart} disabled={!!busy}>
            {busy === "loading" ? "Loading chart…" : `Load revision ${stale}`}
          </button>
        </div>
      )}
      {remote && stale === null && (
        <div className="banner live" role="status">
          <span className="live-dot" aria-hidden="true" />
          <span>
            <strong>{view === "usher" ? T.changed(remote.revision) : resetDetected
              ? `The seating chart was reset to revision ${remote.revision}.`
              : `Another organiser just saved revision ${remote.revision}.`}</strong>{" "}
            {view === "plan" && (remote.history ?? []).filter((h) => h.revision > ev.revision).map((h) => h.text).reverse().join(" ")}
            {view === "plan" && proposal?.proposalId ? ` Your proposal from revision ${proposal.baseRevision} can no longer be approved.` : ""}
          </span>
          <button type="button" className="btn btn-primary btn-sm"
            disabled={!!busy} onClick={() => {
              if (resetDetected) {
                lastTotals.current = null;
                setComparison(null);
                setSelectedGroup(null);
                setSelectedTable(null);
                setPending(null);
                setSplit(null);
                closeTool();
              }
              setEv(remote);
              setProposal(null);
              setRemote(null);
              say(null);
            }}>
            {view === "usher" ? T.showRevision(remote.revision) : `Show revision ${remote.revision}`}
          </button>
        </div>
      )}
      {view === "plan" && (ev.attention?.length ?? 0) > 0 && (
        <div className="banner attention" role="alert">
          <span className="banner-icon" aria-hidden="true">!</span>
          <div>
            <strong>The current chart needs attention.</strong>
            <ul>
              {ev.attention!.map((a, i) => (
                <li key={i}>
                  {a.message}{a.locked ? " Includes guests promised this table." : ""}{" "}
                  <button type="button" className="linkish" onClick={() => pickTable(a.table)}>Open {a.table}</button>
                </li>
              ))}
            </ul>
          </div>
          {!proposal && (
            <button type="button" className="btn btn-primary btn-sm" onClick={findPlan} disabled={readOnly}>Find a plan</button>
          )}
        </div>
      )}
      {view === "plan" && notice && notice.tone !== "ok" && stale === null && !offline && <div className={`banner ${notice.tone}`} role="alert">{notice.text}</div>}
      {view === "plan" && notice?.tone === "ok" && (
        <div className="toast" role="status">
          <span className="toast-icon" aria-hidden="true">✓</span>{notice.text}
          <button type="button" className="icon-btn" aria-label="Dismiss" onClick={() => setNotice(null)}>✕</button>
        </div>
      )}

      {view === "usher" ? (
        <main id="main" tabIndex={-1} className="usher" lang={lang}>
          <section className="card usher-card">
            <div className="card-head">
              <div>
                <span className="kicker" lang={lang}>{T.kicker}{handoff?.approvedRevision && ` · ${T.revision} ${handoff.approvedRevision}`}</span>
                <h2 className="display" lang={lang}>{T.title}</h2>
              </div>
              <div className="usher-tools no-print">
                <div className="lang-switch" role="group" aria-label={T.language}>
                  {LANGS.map((l) => (
                    <button key={l.id} type="button" lang={l.id} aria-pressed={lang === l.id} onClick={() => chooseLang(l.id)}>{l.label}</button>
                  ))}
                </div>
                <button type="button" className="btn btn-secondary" disabled={blocked || !!remote || !!handoff?.paused || !handoff?.instructions.length} onClick={() => window.print()}>{T.print}</button>
              </div>
            </div>
            {blocked || remote || handoff?.paused ? (
              <p className="empty-state" role="status" lang={lang}>{T.paused}</p>
            ) : !handoff ? <p role="status" className="empty-state"><span className="spinner" aria-hidden="true" /> {T.loading}</p> : (
              <UsherRun key={handoff.approvedRevision} sheet={handoff} lang={lang}
                writable={canEdit || usherOnly} accept={acceptHandoff} />
            )}
          </section>
        </main>
      ) : (
        <main id="main" tabIndex={-1} className={`layout ${proposal ? "has-proposal" : ""}`}>
          <div className="col-main">
            <section className="card hall">
              <div className="hall-head">
                <div>
                  <span className="kicker">{proposal?.assignments && !original ? "Proposal preview" : ev.revision===ev.approvedRevision ? "Approved chart" : "Current chart"}</span>
                  <h2 className="display">The reception hall</h2>
                </div>
                <div className="hall-actions">
                  {proposal?.assignments && !original && layer==="seating" && (
                    <label className="switch">
                      <input type="checkbox" checked={onlyChanged} onChange={(e) => setOnlyChanged(e.target.checked)} />
                      <span className="switch-track" aria-hidden="true" />
                      Only changed tables
                    </label>
                  )}
                  <button type="button" id="solve" className="btn btn-primary btn-lg" onClick={findPlan} disabled={readOnly} aria-busy={busy === "solving"}>
                    {busy === "solving" ? <span className="spinner" aria-hidden="true" /> : <WandSparkles size={16} aria-hidden="true"/>}
                    {busy === "solving" ? "Finding a plan…" : proposal?.evidence?.workers===0 ? "Find a plan" : proposal ? "Recalculate" : "Find a plan"}
                    {!busy && <kbd className="kbd-hint" aria-hidden="true">F</kbd>}
                  </button>
                </div>
              </div>
              <p className="hall-hint">
                {(ev.attention?.length ?? 0) > 0
                  ? "Check the flagged tables and find a plan to repair these assignments."
                  : ev.counts.waiting > 0
                  ? `${ev.counts.waiting} confirmed guest${ev.counts.waiting === 1 ? " is" : "s are"} waiting for a table. Find the smallest change that seats everyone.`
                  : hasPending
                    ? <button className="linkish" onClick={() => document.querySelector<HTMLElement>(".rsvp")?.focus()}>Review pending RSVPs →</button>
                    : "Everyone confirmed has a table."}
              </p>

              {proposal?.assignments && !!proposal.moves?.length && <MovementReplay key={proposal.proposalId ?? "preview"} ev={ev} proposal={proposal} />}
              <details className="map-wrap" open={expanded || mapOpen} onToggle={(e) => setMapOpen((e.target as HTMLDetailsElement).open)}>
                <summary>{mapOpen ? "Hide floor plan" : "Show floor plan"}</summary>
                {!expanded && layers}
                <div className="map-toolbar">
                  <div className="zoom-tools" role="group" aria-label="Map zoom">
                    <button aria-label="Zoom out" disabled={zoom <= 100} onClick={()=>setZoom(zoom-25)}><Minus size={16}/></button>
                    <button aria-label="Reset zoom" onClick={()=>setZoom(100)}><Scan size={15}/>{zoom}%</button>
                    <button aria-label="Zoom in" disabled={zoom >= 250} onClick={()=>setZoom(zoom+25)}><Plus size={16}/></button>
                  </div>
                  <button className="expand-hall" type="button" onClick={()=>setExpanded(true)} disabled={blocked || !!remote}>
                    <Maximize2 size={15} aria-hidden/>Hall view
                  </button>
                  {!expanded && compare}
                  <ExportChart ev={ev} disabled={offline || !!remote || stale !== null || !!busy} />
                </div>
                {narrow && <p className="pan-note">Swipe to explore the hall. Tap a table to view guests.</p>}
                {!original && (proposal?.moves?.length ?? 0) > 10 && (
                  <p className="pan-note">Select a table for up to six routes. The review list includes all moves.</p>
                )}
                {expanded ? <HallView venue={venue} revision={ev.revision} approved={ev.revision===ev.approvedRevision}
                     paused={blocked || !!remote} initial={selectedTable} layers={layers} compare={compare}
                     onClose={()=>setExpanded(false)} /> :
                <div className="map-scroll" tabIndex={0} role="region" aria-label="Scrollable floor plan">
                  <div style={{
                    width: zoom + "%",
                    minWidth: Math.min(1380, mapColumns * (narrow ? 86 : 66)) * zoom / 100,
                    maxWidth: mapColumns * 162 * zoom / 100,
                    margin: "auto",
                  }}>
                    <VenueMap {...venue} selected={selectedTable} onSelect={pickTable}
                      highlightOnlyChanged={!original && onlyChanged && layer==="seating"} />
                  </div>
                </div>}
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
              <section className="card roster" tabIndex={-1} aria-labelledby="roster-title">
                <div className="card-head">
                  <div>
                    <span className="kicker">{WARMTH_LABEL[tableInfo.warmth]} · {tableInfo.wheelchairSpaces} wheelchair place{tableInfo.wheelchairSpaces === 1 ? "" : "s"}</span>
                    <h2 id="roster-title" className="display">Table {tableInfo.id}</h2>
                  </div>
                  <button type="button" className="icon-btn" onClick={() => setSelectedTable(null)} aria-label="Close table">✕</button>
                </div>
                <p className="muted small">{roster.length} of {tableInfo.capacity} places used in the current chart.</p>
                <ul className="members">
                  {roster.map((g) => {
                    const leaving = proposal?.assignments && proposal.assignments[g.id] !== g.table;
                    return (
                      <li key={g.id} className={leaving ? "leaving" : ""}>
                        <button type="button" className="member-name linkish" onClick={() => {
                          setSelectedGroup(g.groupId);
                          requestAnimationFrame(()=>document.querySelector<HTMLElement>(".group-card")?.focus());
                        }}>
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
                {canEdit && <VenueEditor table={tableInfo} busy={blocked} onSave={(c) => askVenue(tableInfo, c)} />}
              </section>
            )}

            <TableGuide ev={ev} current={approvedOcc} future={proposedOcc} changed={changed} onPick={pickTable} />
            {allowImport && <ImportCheck />}
          </div>

          <aside className="col-side">
            {proposal ? (
              <ProposalPanel
                proposal={proposal}
                previous={comparison}
                approving={busy === "approving"}
                before={ev.counts}
                currentApproved={ev.approvedRevision===ev.revision}
                protectable={protectable}
                onProtect={canEdit && !remote ? id=>{setProtect(id);setTool("scenario");} : undefined}
                busy={readOnly}
                onApprove={approve}
                onDiscard={() => { setProposal(null); say({ tone: "ok", text: "Proposal discarded. The current chart is unchanged." }); }}
                onReviewRules={() => { const el = document.getElementById("rules"); el?.scrollIntoView({ behavior: "smooth" }); el?.focus(); }}
                onRetry={findPlan}
                onRemedy={onRemedy}
              />
            ) : ev.approvedRevision===ev.revision && ev.counts.waiting === 0 && !(ev.attention?.length) ? (
              <section className="card saved-card">
                <span className="saved-seal" aria-hidden="true">✓</span>
                <span className="kicker">Approved chart · revision {ev.revision}</span>
                <h2 className="display">{ev.counts.pending ? "Confirmed guests have seats" : "Everyone has a place"}</h2>
                <p className="muted">
                  {ev.counts.assigned} of {ev.counts.confirmed} confirmed guests are seated and {ev.counts.locked} promises are kept.
                  The usher sheet shows only these approved moves.
                </p>
                <div className="row-actions">
                  <a className="btn btn-primary" href="#usher">Open the usher sheet</a>
                </div>
              </section>
            ) : (
              canEdit ? <NextStep ev={ev} /> : <section className="next-step">You can review the chart and print approved directions. Ask the organiser to make changes.</section>
            )}
            <GuestPanel
              guests={ev.guests}
              selectedGroup={selectedGroup}
              onSelectGroup={setSelectedGroup}
              onMove={canEdit && !remote ? ()=>setTool("manual") : undefined}
              onCommand={runCommand}
              onSplit={(gid) => setSplit({ groupId: gid, parts: pairParts(ev.guests.filter((g) => g.groupId === gid).map((g) => g.id)) })}
              busy={readOnly}
              names={ev.groupNames}
              onCancelGroup={askCancel}
              pairs={ev.separatePairs ?? []}
            />
            {canEdit && <Dispatch key={ev.revision} ev={ev} disabled={blocked || !!remote} />}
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
        <span>{EVENT_ID === "winter-wedding-demo" ? "Fictional demo wedding" : ev.name} · {ev.storage ?? "Approved directions"}</span>
        <button type="button" className="linkish foot-keys" onClick={() => setShowKeys(true)}>
          Keyboard shortcuts <kbd>?</kbd>
        </button>
        <span>The organiser makes the final decision.</span>
      </footer>
    </div>
  );
}
