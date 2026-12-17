import { useState } from "react";
import { groupName } from "./logic";
import type { Command, Guest } from "./types";

/** Edit one guest's practical needs and sit-apart rules. Reasons are never recorded. */
export function MemberEditor({ guest, guests, pairs, names, busy, onCommand, onClose }: {
  guest: Guest;
  guests: Guest[];
  pairs: string[][];
  names: Record<string, string>;
  busy: boolean;
  onCommand: (c: Command) => void;
  onClose: () => void;
}) {
  const [warm, setWarm] = useState(guest.needsWarmth);
  const [wheel, setWheel] = useState(guest.needsWheelchair);
  const [pref, setPref] = useState(guest.prefersWarmth);
  const [apart, setApart] = useState("");
  const byId = new Map(guests.map((g) => [g.id, g]));
  const mine = pairs.filter((p) => p.includes(guest.id)).map((p) => (p[0] === guest.id ? p[1] : p[0]));
  const changed = warm !== guest.needsWarmth || wheel !== guest.needsWheelchair || (!warm && pref !== guest.prefersWarmth);
  const q = apart.trim().toLowerCase();
  const matches = q.length < 2 ? [] : guests
    .filter((g) => g.id !== guest.id && g.groupId !== guest.groupId && !mine.includes(g.id)
      && (g.label.toLowerCase().includes(q) || g.id.toLowerCase() === q))
    .slice(0, 5);

  return (
    <div className="member-editor" role="group" aria-label={`Edit ${guest.label}`}>
      <fieldset>
        <legend>Seating needs <small>only what the family volunteered</small></legend>
        <label className="check"><input type="checkbox" checked={warm} onChange={(e) => setWarm(e.target.checked)} /> Requires warmth</label>
        <label className="check"><input type="checkbox" checked={wheel} onChange={(e) => setWheel(e.target.checked)} /> Requires a wheelchair place</label>
        <label className={`check ${warm ? "off" : ""}`}><input type="checkbox" checked={pref && !warm} disabled={warm} onChange={(e) => setPref(e.target.checked)} /> Prefers warmth (optional)</label>
      </fieldset>
      <div className="row-actions">
        <button type="button" className="btn btn-primary btn-sm" disabled={busy || !changed}
          onClick={() => onCommand({ type: "updateGuest", guestId: guest.id, needsWarmth: warm, needsWheelchair: wheel, prefersWarmth: warm ? false : pref })}>
          Save needs
        </button>
        <button type="button" className="btn btn-quiet btn-sm" onClick={onClose}>Close</button>
      </div>

      <fieldset>
        <legend>Must sit apart from <small>no reason is stored</small></legend>
        {mine.length === 0 && <p className="muted small">No sit-apart rules for {guest.label.split(" (")[0]}.</p>}
        <ul className="apart-list">
          {mine.map((id) => (
            <li key={id}>
              <span>{byId.get(id)?.label ?? id} <small>{groupName(byId.get(id)?.groupId ?? "", names)}</small></span>
              <button type="button" className="btn btn-quiet btn-sm" disabled={busy}
                onClick={() => onCommand({ type: "removeSeparation", guestIds: [guest.id, id] })}>Remove</button>
            </li>
          ))}
        </ul>
        <label className="sr-only" htmlFor={`apart-${guest.id}`}>Find a guest who must sit apart</label>
        <input id={`apart-${guest.id}`} className="text-input" value={apart} onChange={(e) => setApart(e.target.value)}
          placeholder="Find a guest from another party…" autoComplete="off" />
        {matches.length > 0 && (
          <ul className="apart-matches">
            {matches.map((g) => (
              <li key={g.id}>
                <button type="button" className="linkish" disabled={busy}
                  onClick={() => { onCommand({ type: "addSeparation", guestIds: [guest.id, g.id] }); setApart(""); }}>
                  Keep apart from {g.label} <small>{g.id} · {groupName(g.groupId, names)}</small>
                </button>
              </li>
            ))}
          </ul>
        )}
      </fieldset>
    </div>
  );
}

/** A confirmed walk-in, either joining the open party or forming a new one. */
export function AddGuestForm({ groupId, names, busy, onCommand, onDone }: {
  groupId?: string;
  names: Record<string, string>;
  busy: boolean;
  onCommand: (c: Command) => void;
  onDone: () => void;
}) {
  const [label, setLabel] = useState("");
  const [party, setParty] = useState("");
  const [warm, setWarm] = useState(false);
  const [wheel, setWheel] = useState(false);
  const ok = label.trim() && (groupId || party.trim());
  return (
    <form className="add-guest" onSubmit={(e) => {
      e.preventDefault();
      if (!ok) return;
      onCommand({ type: "addGuest", label: label.trim(), ...(groupId ? { groupId } : { newGroupName: party.trim() }), needsWarmth: warm, needsWheelchair: wheel });
      onDone();
    }}>
      <span className="kicker">{groupId ? `Add someone to ${groupName(groupId, names)}` : "A new party has arrived"}</span>
      <label className="field">Name<input className="text-input" value={label} onChange={(e) => setLabel(e.target.value)} autoFocus /></label>
      {!groupId && <label className="field">Party name<input className="text-input" value={party} onChange={(e) => setParty(e.target.value)} placeholder="e.g. Fernandes family" /></label>}
      <label className="check"><input type="checkbox" checked={warm} onChange={(e) => setWarm(e.target.checked)} /> Requires warmth</label>
      <label className="check"><input type="checkbox" checked={wheel} onChange={(e) => setWheel(e.target.checked)} /> Requires a wheelchair place</label>
      <p className="muted small">They are confirmed and wait for a table. Find a plan to seat them.</p>
      <div className="row-actions">
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !ok}>Add guest</button>
        <button type="button" className="btn btn-quiet btn-sm" onClick={onDone}>Cancel</button>
      </div>
    </form>
  );
}
