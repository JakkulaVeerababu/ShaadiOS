import { useEffect, useMemo, useRef, useState } from "react";
import { AddGuestForm, MemberEditor } from "./GuestEditor";
import { groupName, groupsOf, searchGuests } from "./logic";
import type { Command, Guest } from "./types";

interface Props {
  guests: Guest[];
  selectedGroup: string | null;
  onSelectGroup: (id: string | null) => void;
  onCommand: (c: Command) => void;
  onSplit: (groupId: string) => void;
  busy: boolean;
  names?: Record<string, string>;
  onCancelGroup?: (groupId: string) => void;
  pairs?: string[][];
}

function initials(label: string) {
  const parts = label.replace(/\(.*?\)/g, "").trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase();
}

export function GuestPanel({ guests, selectedGroup, onSelectGroup, onCommand, onSplit, busy, names = {}, onCancelGroup, pairs = [] }: Props) {
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState<"party" | "new" | null>(null);
  useEffect(() => { setEditing(null); setAdding((a) => (a === "party" ? null : a)); }, [selectedGroup]);
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const byGroup = q.length >= 3
      ? guests.filter((g) => groupName(g.groupId, names).toLowerCase().includes(q))
      : [];
    const seen = new Set<string>();
    return [...searchGuests(guests, query), ...byGroup].filter((g) => !seen.has(g.id) && !!seen.add(g.id)).slice(0, 12);
  }, [guests, query, names]);
  const groups = useMemo(() => groupsOf(guests), [guests]);
  const pending = [...groups.entries()].filter(([, gs]) => gs.some((g) => !g.confirmed));
  const members = selectedGroup ? groups.get(selectedGroup) ?? [] : [];
  const tables = [...new Set(members.map((m) => m.table ?? "unassigned"))];
  const allConfirmed = members.every((m) => m.confirmed);
  const locked = members.some((m) => m.locked);
  const seatedTogether = allConfirmed && tables.length === 1 && tables[0] !== "unassigned";

  return (
    <section className="card guests" id="rules" aria-labelledby="guests-title" tabIndex={-1}>
      <div className="card-head">
        <h2 id="guests-title">Guests &amp; groups</h2>
        <span className="muted small">{guests.length} on the list</span>
      </div>

      {pending.length > 0 && (
        <div className="pending">
          <span className="kicker">RSVP waiting to be confirmed</span>
          {pending.map(([gid, gs]) => (
            <button key={gid} type="button" className={`rsvp ${selectedGroup === gid ? "on" : ""}`} onClick={() => onSelectGroup(gid)}>
              <span className="rsvp-dot" aria-hidden="true" />
              <span><strong>{groupName(gid, names)}</strong></span>
              <span className="rsvp-n">{gs.length} people</span>
            </button>
          ))}
        </div>
      )}

      {adding === "new" ? (
        <AddGuestForm names={names} busy={busy} onCommand={onCommand} onDone={() => setAdding(null)} />
      ) : (
        <button type="button" className="btn btn-quiet btn-sm add-walkin" onClick={() => { onSelectGroup(null); setAdding("new"); }}>
          + A new party arrived
        </button>
      )}

      <label className="search">
        <span className="sr-only">Search guests by name, ID or group</span>
        <span className="search-icon" aria-hidden="true">⌕</span>
        <input id="guest-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)}
          placeholder="Search a guest or group — press /" autoComplete="off" />
      </label>
      {query && (
        <ul className="results" aria-label={`${results.length} matching guests`}>
          {results.length === 0 && <li className="muted empty">No guests match.</li>}
          {results.map((g) => (
            <li key={g.id}>
              <button type="button" className="result" onClick={() => onSelectGroup(g.groupId)}>
                <span className="avatar" aria-hidden="true">{initials(g.label)}</span>
                <span className="result-text">
                  <span>{g.label}</span>
                  <small>{g.id} · {groupName(g.groupId, names)} · {g.table ?? (g.confirmed ? "waiting" : "not confirmed")}</small>
                </span>
                {g.locked && <span className="badge lock">Locked</span>}
              </button>
            </li>
          ))}
        </ul>
      )}

      {selectedGroup && members.length > 0 && (
        <div className="group-card" aria-live="polite">
          <div className="group-head">
            <div>
              <span className="kicker">Group · must sit together</span>
              <h3>{groupName(selectedGroup, names)}</h3>
            </div>
            <button type="button" className="icon-btn" onClick={() => onSelectGroup(null)} aria-label="Close group">✕</button>
          </div>
          <div className="group-meta">
            <span className="badge">{members.length} {members.length === 1 ? "person" : "people"}</span>
            <span className="badge">{allConfirmed ? (tables.length === 1 ? `Table ${tables[0]}` : tables.join(", ")) : "RSVP pending"}</span>
            {locked && <span className="badge lock">Locked — promised this table</span>}
          </div>
          <ul className="members">
            {members.map((m) => (
              <li key={m.id} className={editing === m.id ? "editing" : ""}>
                <span className="avatar sm" aria-hidden="true">{initials(m.label)}</span>
                <span className="member-name">{m.label}<small>{m.id}</small></span>
                <span className="tags">
                  {m.needsWarmth && <span className="tag req">Requires warmth</span>}
                  {m.needsWheelchair && <span className="tag req">Requires wheelchair place</span>}
                  {m.prefersWarmth && !m.needsWarmth && <span className="tag pref">Prefers warmth</span>}
                  {pairs.some((p) => p.includes(m.id)) && <span className="tag apart">Sits apart</span>}
                </span>
                <button type="button" className="icon-btn edit-btn" aria-label={`Edit ${m.label}`} aria-expanded={editing === m.id}
                  onClick={() => setEditing(editing === m.id ? null : m.id)}>✎</button>
                {editing === m.id && (
                  <MemberEditor guest={m} guests={guests} pairs={pairs} names={names} busy={busy}
                    onCommand={onCommand} onClose={() => setEditing(null)} />
                )}
              </li>
            ))}
          </ul>
          <div className="row-actions">
            {!allConfirmed && (
              <button type="button" className="btn btn-primary" disabled={busy}
                onClick={() => onCommand({ type: "confirmGroup", groupId: selectedGroup })}>
                Confirm all {members.length} as one party
              </button>
            )}
            {seatedTogether && !locked && (
              <button type="button" className="btn btn-secondary" disabled={busy}
                onClick={() => onCommand({ type: "lockGroup", groupId: selectedGroup })}>
                Lock at {tables[0]}
              </button>
            )}
            {locked && (
              <button type="button" className="btn btn-secondary" disabled={busy}
                onClick={() => onCommand({ type: "unlockGroup", groupId: selectedGroup })}>
                Unlock
              </button>
            )}
            {members.length > 2 && !locked && (
              <button type="button" className="btn btn-quiet" disabled={busy} onClick={() => onSplit(selectedGroup)}>
                Split group…
              </button>
            )}
            {allConfirmed && adding !== "party" && (
              <button type="button" className="btn btn-quiet" disabled={busy} onClick={() => setAdding("party")}>
                + Add someone
              </button>
            )}
            {members.some((m) => m.confirmed) && onCancelGroup && (
              <button type="button" className="btn btn-quiet danger-text" disabled={busy} onClick={() => onCancelGroup(selectedGroup)}>
                Cancel attendance…
              </button>
            )}
          </div>
          {adding === "party" && (
            <AddGuestForm groupId={selectedGroup} names={names} busy={busy} onCommand={onCommand} onDone={() => setAdding(null)} />
          )}
        </div>
      )}
    </section>
  );
}

export function SplitDialog({ groupId, parts, labels, onCancel, onConfirm, names = {} }: {
  groupId: string;
  names?: Record<string, string>;
  parts: string[][];
  labels: Record<string, string>;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const [consent, setConsent] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);
  return (
    <div className="modal-backdrop" role="presentation" onClick={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="split-title" ref={ref}>
        <span className="kicker">Needs the family’s permission</span>
        <h2 id="split-title">Seat {groupName(groupId, names)} in pairs?</h2>
        <p className="muted">Only split a group after its members have agreed to sit at different tables. Nothing moves until you approve a plan.</p>
        <ol className="pairs">
          {parts.map((p, i) => (
            <li key={i}><span className="pair-n">Pair {i + 1}</span>{p.map((id) => labels[id] ?? id).join(" & ")}</li>
          ))}
        </ol>
        <label className="consent">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} autoFocus />
          <span>The family has agreed to this split.</span>
        </label>
        <div className="row-actions end">
          <button type="button" className="btn btn-secondary" onClick={onCancel}>Cancel</button>
          <button type="button" className="btn btn-primary" disabled={!consent} onClick={onConfirm}>Save split</button>
        </div>
      </div>
    </div>
  );
}
