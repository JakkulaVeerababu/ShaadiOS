import { useEffect, useState } from "react";
import { groupName } from "./logic";
import type { Command, Guest } from "./types";

type GuestEdits = Partial<Pick<Guest, "label" | "needsWarmth" | "needsWheelchair" | "prefersWarmth">>;

// A reverted edit or a matching remote save must not mask the next revision.
function pendingEdits(guest: Guest, draft: GuestEdits) {
  const pending = { ...draft };
  for (const field of Object.keys(draft) as (keyof GuestEdits)[]) {
    if (pending[field] === guest[field]) delete pending[field];
  }
  return pending;
}

/** Edit one guest's name, practical needs and sit-apart rules. Reasons are never recorded. */
export function MemberEditor({ guest, guests, pairs, names, busy, onCommand, onClose }: {
  guest: Guest;
  guests: Guest[];
  pairs: string[][];
  names: Record<string, string>;
  busy: boolean;
  onCommand: (c: Command) => Promise<boolean>;
  onClose: () => void;
}) {
  // If another organiser saves a revision, only locally edited fields override it.
  const [draft, setDraft] = useState<GuestEdits>({});
  const edit = (fields: GuestEdits) => setDraft(pendingEdits(guest, { ...draft, ...fields }));
  useEffect(() => {
    setDraft(current => pendingEdits(guest, current));
  }, [guest]);
  const { label, needsWarmth: warm, needsWheelchair: wheel, prefersWarmth: pref } = { ...guest, ...draft };
  const [apart, setApart] = useState("");
  const byId = new Map(guests.map((g) => [g.id, g]));
  const mine = pairs.filter((p) => p.includes(guest.id)).map((p) => (p[0] === guest.id ? p[1] : p[0]));
  const renamed = label.trim() !== guest.label;
  const changed = warm !== guest.needsWarmth || wheel !== guest.needsWheelchair || (!warm && pref !== guest.prefersWarmth);
  const q = apart.trim().toLowerCase();
  const matches = q.length < 2 ? [] : guests
    .filter((g) => g.id !== guest.id && g.groupId !== guest.groupId && !mine.includes(g.id)
      && (g.label.toLowerCase().includes(q) || g.id.toLowerCase() === q))
    .slice(0, 5);

  return (
    <div className="member-editor" role="group" aria-label={`Edit ${guest.label}`}>
      <label className="field">Guest name
        <input className="guest-label" value={label} required maxLength={120} disabled={busy}
          aria-invalid={!label.trim()} onChange={(e) => edit({ label: e.target.value })} />
        {!label.trim() && <span className="danger-text">Enter the name to show on the chart.</span>}
      </label>
      <fieldset disabled={busy}>
        <legend>Seating needs <small>only what the family volunteered</small></legend>
        <label className="check"><input type="checkbox" checked={warm} onChange={(e) => edit({ needsWarmth: e.target.checked })} /> Requires warmth</label>
        <label className="check"><input type="checkbox" checked={wheel} onChange={(e) => edit({ needsWheelchair: e.target.checked })} /> Requires a wheelchair place</label>
        <label className={`check ${warm ? "off" : ""}`}><input type="checkbox" checked={pref && !warm} disabled={warm} onChange={(e) => edit({ prefersWarmth: e.target.checked })} /> Prefers warmth (optional)</label>
      </fieldset>
      <div className="row-actions">
        <button type="button" className="btn btn-primary btn-sm" disabled={busy || !label.trim() || (!renamed && !changed)}
          onClick={async () => {
            const saved = await onCommand({
              type: "updateGuest", guestId: guest.id,
              ...(renamed ? { label: label.trim() } : {}),
              ...(warm !== guest.needsWarmth ? { needsWarmth: warm } : {}),
              ...(wheel !== guest.needsWheelchair ? { needsWheelchair: wheel } : {}),
              ...(!warm && pref !== guest.prefersWarmth ? { prefersWarmth: pref } : {}),
            });
            if (saved) setDraft({});
          }}>
          {renamed ? (changed ? "Save changes" : "Save name") : "Save needs"}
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
        <input id={`apart-${guest.id}`} className="text-input" disabled={busy} value={apart} onChange={(e) => setApart(e.target.value)}
          placeholder="Find a guest from another party…" autoComplete="off" />
        {matches.length > 0 && (
          <ul className="apart-matches">
            {matches.map((g) => (
              <li key={g.id}>
                <button type="button" className="linkish" disabled={busy}
                  onClick={async () => {
                    if (await onCommand({ type: "addSeparation", guestIds: [guest.id, g.id] })) setApart("");
                  }}>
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
  onCommand: (c: Command) => Promise<boolean>;
  onDone: () => void;
}) {
  const [label, setLabel] = useState("");
  const [party, setParty] = useState("");
  const [warm, setWarm] = useState(false);
  const [wheel, setWheel] = useState(false);
  const [pref, setPref] = useState(false);
  const ok = label.trim() && (groupId || party.trim());
  return (
    <form className="add-guest" aria-busy={busy} onSubmit={async (e) => {
      e.preventDefault();
      if (!ok || busy) return;
      const saved = await onCommand({
        type: "addGuest", label: label.trim(), ...(groupId ? { groupId } : { newGroupName: party.trim() }),
        needsWarmth: warm, needsWheelchair: wheel, prefersWarmth: !warm && pref,
      });
      if (saved) onDone();
    }}>
      <span className="kicker">{groupId ? `Add someone to ${groupName(groupId, names)}` : "A new party has arrived"}</span>
      <label className="field">Name<input className="text-input" value={label} required maxLength={120} disabled={busy} onChange={(e) => setLabel(e.target.value)} autoFocus /></label>
      {!groupId && <label className="field">Party name<input className="text-input" value={party} required maxLength={60} disabled={busy} onChange={(e) => setParty(e.target.value)} placeholder="e.g. Fernandes family" /></label>}
      <label className="check"><input type="checkbox" disabled={busy} checked={warm} onChange={(e) => setWarm(e.target.checked)} /> Requires warmth</label>
      <label className="check"><input type="checkbox" disabled={busy || warm} checked={!warm && pref} onChange={e=>setPref(e.target.checked)} /> Prefers warmth if available</label>
      <label className="check"><input type="checkbox" disabled={busy} checked={wheel} onChange={(e) => setWheel(e.target.checked)} /> Requires a wheelchair place</label>
      <p className="muted small">They are confirmed and wait for a table. Find a plan to seat them.</p>
      <div className="row-actions">
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !ok}>Add guest</button>
        <button type="button" className="btn btn-quiet btn-sm" disabled={busy} onClick={onDone}>Cancel</button>
      </div>
    </form>
  );
}
