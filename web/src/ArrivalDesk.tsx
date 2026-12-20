import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, Check, ChevronRight, MapPinned, Printer, Search, TicketCheck, X } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { api, API_URL, browserMode } from "./api";
import { invitation, readArrivals, readInvitation, readyForArrivals, repeatedNames, saveArrival } from "./arrivals";
import { InvitationReader } from "./InvitationReader";
import type { EventView, Guest } from "./types";
import "./arrivals.css";
import { SeatPass } from "./SeatPass";

const pageSize = 12;

function Pass({ guest, ev }: { guest: Guest; ev: EventView }) {
  return <div className="arrival-pass">
    <div>
      <span className="kicker">ShaadiOS · Invitation</span>
      <h3>{guest.label}</h3>
      <p>{ev.name}</p>
      <bdi className="arrival-code">{guest.id}</bdi>
    </div>
    <QRCodeSVG value={invitation(ev.eventId, guest.id)} size={144} level="M" marginSize={4}
      title="Invitation QR code" role="img" aria-label="Invitation QR code"/>
  </div>;
}

type Props = { ev: EventView; disabled: boolean; onClose: () => void };

export function ArrivalDesk({ ev, disabled, onClose }: Props) {
  const modal = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const key = `shaadios:arrivals:v1:${browserMode ? "browser" : API_URL}:${ev.eventId}`;
  const [ids, setIds] = useState(new Set<string>());
  const [unavailable, setUnavailable] = useState(false);
  const [stale, setStale] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  const [limit, setLimit] = useState(pageSize);
  const [selected, setSelected] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [undo, setUndo] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [checking, setChecking] = useState(false);
  const [print, setPrint] = useState<Guest[] | null>(null);

  useEffect(() => {
    const dialog = modal.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  useEffect(() => {
    const update = () => {
      try { setIds(readArrivals(key)); setUnavailable(false); }
      catch { setUnavailable(true); }
    };
    function sync(e: StorageEvent) {
      if (e.key === key || e.key === null) update();
      if (browserMode && (e.key === null || e.key === "shaadios:browser:v1:" + ev.eventId)) {
        // A checklist tick can update the same record without changing its seating revision.
        try {
          const chart = JSON.parse(e.newValue ?? "null")?.ev;
          if (chart?.revision !== ev.revision || chart?.lastApprovalId !== ev.lastApprovalId) setStale(true);
        } catch { setStale(true); }
      }
    }
    window.addEventListener("storage", sync);
    update();
    return () => window.removeEventListener("storage", sync);
  }, [key, ev.eventId, ev.revision, ev.lastApprovalId]);
  useEffect(() => {
    if (selected !== null) back.current?.focus();
    else search.current?.focus();
  }, [selected]);
  useEffect(() => {
    if (!print) return;
    const reset = () => setPrint(null);
    window.addEventListener("afterprint", reset);
    const frame = requestAnimationFrame(() => window.print());
    return () => { cancelAnimationFrame(frame); window.removeEventListener("afterprint", reset); };
  }, [print]);

  const names = useMemo(() => repeatedNames(ev.guests), [ev.guests]);
  const guest = ev.guests.find(g => g.id === selected);
  const present = !!guest && ids.has(guest.id);
  const approved = !stale && !disabled && readyForArrivals(ev);
  const destination = approved && guest?.confirmed && guest.table
    ? ev.tables.find(t => t.id === guest.table && t.capacity > 0) : null;
  const checkedIn = ev.guests.filter(g => g.confirmed && ids.has(g.id)).length;
  const term = query.trim().toLowerCase();
  const matches = ev.guests.filter(g => {
    if (filter === "Arrived" && !ids.has(g.id)) return false;
    if (filter === "Expected" && (!g.confirmed || ids.has(g.id))) return false;
    if (filter === "Pending" && g.confirmed) return false;
    return g.id.toLowerCase().includes(term) || g.label.toLowerCase().includes(term);
  });
  const visible = matches.slice(0, limit);
  const focusGuest = (id: string | null) => {
    setSelected(id); setShowPass(false); setUndo(false); setNotice(""); setError("");
  };

  function scan(raw: string) {
    try { focusGuest(readInvitation(raw, ev).id); }
    catch (err) { setError((err as Error).message); }
  }

  // Recheck before presenting, printing or recording, even between revision polls.
  async function verifyDestination(person: Guest) {
    let latest: EventView;
    try { latest = await api.getEvent(); }
    catch { setStale(true); throw new Error("Could not verify this chart. Check your connection."); }
    if (latest.eventId !== ev.eventId || latest.revision !== ev.revision ||
        latest.lastApprovalId !== ev.lastApprovalId || !readyForArrivals(latest) ||
        !latest.guests.some(g => g.id === person.id && g.table === person.table && g.confirmed)) {
      setStale(true);
      throw new Error("The wedding has changed. Reload the latest chart.");
    }
  }

  async function presentPass(person: Guest, printing = false) {
    if (!destination || checking || saving) return;
    setChecking(true); setError("");
    try {
      await verifyDestination(person);
      // A slow request must never print the planner after this dialog closes.
      if (!modal.current?.open) return;
      if (!printing) setShowPass(true);
      else if (document.querySelector("dialog.seat-pass[open]")) window.print();
    } catch (err) {
      setShowPass(false);
      setError((err as Error).message);
    } finally { setChecking(false); }
  }

  async function record(person: Guest, arrived: boolean) {
    if (!destination || unavailable || !person.confirmed || !person.table || saving || checking) return;
    setSaving(true);
    setError(""); setNotice("");
    try {
      const result = await saveArrival(key, person.id, arrived, () => verifyDestination(person));
      setIds(result.ids);
      setNotice(result.changed
        ? arrived ? "Arrival saved on this device." : "Check-in undone."
        : arrived ? "Already checked in. No duplicate recorded." : "Check-in already removed.");
    } catch (err) {
      setError((err as Error).message);
    } finally { setUndo(false); setSaving(false); }
  }

  return createPortal(<>
    <dialog ref={modal} className="arrival-desk" aria-labelledby="arrival-title"
      onCancel={e => { e.preventDefault(); onClose(); }} onKeyDown={e => e.stopPropagation()}>
      <div className="arrival-head">
        <div>
          <span className="kicker">{ev.name}</span>
          <h2 id="arrival-title" className="display">Arrival desk</h2>
        </div>
        <button type="button" className="arrival-close" aria-label="Close arrival desk" onClick={onClose}>
          <X size={19} aria-hidden/>
        </button>
      </div>
      <div className="arrival-progress">
        <TicketCheck size={21} aria-hidden/>
        <span><b>{checkedIn} of {ev.counts.confirmed}</b> checked in</span>
        <span>Saved in this browser only</span>
      </div>
      <div className="arrival-body">
        {!approved && <p className="arrival-alert" role="status">
          {disabled || stale ? "Check-in paused. Close the desk and reload the latest chart." :
            "Approve a complete seating plan to show tables and check guests in. You can print invitations now."}
        </p>}
        {unavailable && <p className="arrival-alert" role="alert">Unable to read this device’s attendance record. Check browser storage.</p>}
        {error && <p className="arrival-alert" role="alert">{error}</p>}
        {guest ? <>
          <button type="button" className="linkish arrival-back" disabled={saving || checking} onClick={() => focusGuest(null)} ref={back}>
            <ArrowLeft size={16} aria-hidden/> Back to guests</button>
          <Pass ev={ev} guest={guest}/>
          {names.count(guest.label) > 1 && <p className="arrival-alert">
            {names.count(guest.label)} guests share this name. Match the invitation ID before directing them.
          </p>}
          <div className="arrival-destination">
            <span>{guest.confirmed ? destination ? "Approved destination" : "Destination" : "RSVP pending"}</span>
            <strong>{!guest.confirmed ? "Ask the organiser" :
              destination ? <>Table <bdi>{destination.id}</bdi></> : "On hold"}</strong>
            {destination && <button type="button" className="seat-pass-open" aria-haspopup="dialog"
              onClick={() => presentPass(guest)} disabled={saving || checking || !!print}>
              <MapPinned size={16} aria-hidden/>{checking && !showPass ? "Verifying…" : "Show seat pass"}
            </button>}
          </div>
          <div role="status">
            {present && <p className="arrival-present"><Check size={18} aria-hidden/> Already checked in</p>}
            {notice && <p className="small">{notice}</p>}
          </div>
          {undo && present && <p>Remove this guest’s check-in from this browser?</p>}
          <div className="arrival-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setPrint([guest])} disabled={!!print || disabled || stale || checking}>
              <Printer size={16} aria-hidden/> Print invitation
            </button>
            {undo && present && <button type="button" className="btn btn-secondary" disabled={saving} onClick={() => setUndo(false)}>Cancel</button>}
            <button type="button" className={present ? "btn btn-secondary" : "btn btn-primary"}
              disabled={saving || checking || unavailable || !destination}
              onClick={() => present && !undo ? setUndo(true) : void record(guest, !present)}>
              {saving ? "Checking…" : present ? undo ? "Remove check-in" : "Undo check-in" : "Check in guest"}
            </button>
          </div>
        </> : <>
          <div className="arrival-find">
            <label><Search size={17} aria-hidden/>
              <input ref={search} type="search" placeholder="Name or guest ID" aria-label="Find an invitation" autoComplete="off"
                value={query} onChange={e => { setQuery(e.target.value); setLimit(pageSize); setError(""); }}
                onKeyDown={e => {
                  if (e.key === "Enter" && matches.length === 1) focusGuest(matches[0].id);
                }}/>
            </label>
            <InvitationReader onResult={scan} onError={setError} onStart={() => setError("")}/>
          </div>
          <div className="arrival-actions">
            <select aria-label="Attendance filter" value={filter} onChange={e => { setFilter(e.target.value); setLimit(pageSize); }}>
              <option value="All">All guests</option>
              <option value="Expected">Expected</option>
              <option value="Arrived">Checked in</option>
              <option value="Pending">RSVP pending</option>
            </select>
            <button type="button" className="linkish" onClick={() => setPrint(matches)}
              disabled={!matches.length || !!print || disabled || stale}>
              <Printer size={16} aria-hidden/> Print {matches.length} invitation{matches.length === 1 ? "" : "s"}
            </button>
          </div>
          {names.names > 0 && <p className="arrival-note">{names.guests} guests have a shared name. Match their invitation IDs.</p>}
          <ul className="arrival-list" aria-label="Guest lookup">
            {visible.map(g => <li key={g.id}>
              <button type="button" onClick={() => focusGuest(g.id)}>
                <span><strong>{g.label}</strong> <bdi className="arrival-code">{g.id}</bdi></span>
                <span className={ids.has(g.id) && g.confirmed ? "is-in" : ""}>{!g.confirmed ? "RSVP pending" :
                  unavailable ? "Unavailable" : ids.has(g.id) ? "Checked in" : "Expected"}</span>
                <ChevronRight aria-hidden size={16}/>
              </button>
            </li>)}
          </ul>
          {!matches.length && <p role="status">No matches. Check the name, guest ID or filter.</p>}
          {matches.length > limit && <button type="button" className="linkish" onClick={() => setLimit(n => n + pageSize)}>
            Show more · {visible.length} of {matches.length}
          </button>}
        </>}
        <p className="arrival-note">Each QR contains only the wedding and guest IDs. Confirm the guest’s identity in person. Camera images stay on this device.</p>
      </div>
    </dialog>
    {showPass && destination && guest &&
      <SeatPass name={guest.label} guestId={guest.id} wedding={ev.name} revision={ev.revision}
        table={destination} tables={ev.tables} checking={checking}
        onClose={() => setShowPass(false)} onPrint={() => presentPass(guest, true)}/>}
    {print && <section className="arrival-invites" aria-label="Printable invitations">
      {print.map(g => <Pass key={g.id} ev={ev} guest={g}/>)}
    </section>}
  </>, document.body);
}
