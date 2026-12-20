import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, Pencil, Search, UsersRound } from "lucide-react";
import { AddGuestForm, MemberEditor } from "./GuestEditor";
import { groupName, groupsOf, searchGuests } from "./logic";
import type { Command, Guest } from "./types";

interface Props {
  guests: Guest[];
  selectedGroup: string | null;
  onSelectGroup: (id: string | null) => void;
  onMove?: () => void;
  onCommand: (c: Command) => Promise<boolean>;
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

export function GuestPanel({ guests, selectedGroup, onSelectGroup, onCommand, onSplit, busy, names = {}, onCancelGroup, pairs = [], onMove }: Props) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [limit, setLimit] = useState(12);
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState<"party" | "new" | null>(null);
  useEffect(() => { setEditing(null); setAdding((a) => (a === "party" ? null : a)); }, [selectedGroup]);
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const eligible = guests.filter(g => filter === "all" || filter === "everyone" ||
      (filter === "waiting" && g.confirmed && !g.table) ||
      (filter === "locked" && g.locked) ||
      (filter === "access" && g.needsWheelchair) ||
      (filter === "warm" && g.needsWarmth));
    if (!q) return eligible;
    const matches = new Set(searchGuests(eligible, q, eligible.length).map(g => g.id));
    return eligible.filter(g => matches.has(g.id) || groupName(g.groupId, names).toLowerCase().includes(q));
  }, [guests, query, names, filter]);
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
        <h2 id="guests-title"><UsersRound aria-hidden size={19}/> Guests &amp; groups</h2>
        <span className="muted small">{guests.length} on the list</span>
      </div>

      {pending.length > 0 && (
        <div className="pending">
          <span className="kicker">RSVP waiting to be confirmed</span>
          {pending.map(([gid, gs]) => (
            <button key={gid} type="button" className={`rsvp ${selectedGroup === gid ? "on" : ""}`} onClick={() => {setQuery(""); setFilter("all"); onSelectGroup(gid);
              requestAnimationFrame(()=>document.querySelector<HTMLElement>(".group-card")?.focus());
            }}>
              <span className="rsvp-dot" aria-hidden="true" />
              <span><strong>{groupName(gid, names)}</strong></span>
              <span className="rsvp-n">{gs.length} {gs.length === 1 ? "person" : "people"}</span><ChevronRight aria-hidden size={16}/>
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
        <Search className="search-icon" size={17} aria-hidden />
        <input id="guest-search" type="search" value={query} onChange={(e) => {setQuery(e.target.value);setLimit(12);}}
          placeholder="Search a guest or group — press /" autoComplete="off" />
      </label>
      <div className="directory-tools">
        <label htmlFor="guest-filter">Guest directory</label>
        <select id="guest-filter" value={filter} onChange={e=>{setFilter(e.target.value);setLimit(12);}}>
          <option value="all">Search only</option><option value="everyone">All guests</option>
          <option value="waiting">Waiting</option><option value="locked">Locked</option>
          <option value="warm">Needs warmth</option><option value="access">Wheelchair access</option>
        </select>
      </div>
      {(query || filter !== "all") && (
        <ul className="results" aria-label={`${results.length} matching guests`}>
          {results.length === 0 && <li className="muted empty">No guests match.</li>}
          {results.slice(0, limit).map((g) => (
            <li key={g.id}>
              <button type="button" className="result" onClick={() => {onSelectGroup(g.groupId);setQuery("");setFilter("all");}}>
                <span className="avatar" aria-hidden="true">{initials(g.label)}</span>
                <span className="result-text">
                  <span>{g.label}</span>
                  <small>{g.id} · {groupName(g.groupId, names)} · {g.table ?? (g.confirmed ? "waiting" : "not confirmed")}</small>
                </span>
                {g.locked && <span className="badge lock">Locked</span>}
              </button>
            </li>
          ))}
          {results.length > limit && <li><button type="button" className="btn btn-quiet btn-sm" onClick={()=>setLimit(n=>n+24)}>Show more ({results.length - limit} left)</button></li>}
        </ul>
      )}

      {selectedGroup && members.length > 0 && (
        <div className="group-card" tabIndex={-1} aria-live="polite">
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
                  onClick={() => setEditing(editing === m.id ? null : m.id)}><Pencil size={15} aria-hidden /></button>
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
            {onMove && allConfirmed && !locked && tables.length===1 && (
              <button type="button" className="btn btn-secondary" disabled={busy} onClick={onMove}>
                {seatedTogether ? "Move this party" : "Choose a table"}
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
            {allConfirmed && !locked && adding !== "party" && (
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
          {locked && allConfirmed && <p className="small muted">This party is promised a table. To add a walk-in, first agree on a change with the party and unlock it, or add the guest as a separate party.</p>}
          {adding === "party" && !locked && (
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
        <h2 id="split-title">Seat {groupName(groupId, names)} in {parts.every(p=>p.length===2) ? "pairs" : "smaller groups"}?</h2>
        <p className="muted">Only split a group after its members have agreed to sit at different tables. Nothing moves until you approve a plan.</p>
        <ol className="pairs">
          {parts.map((p, i) => (
            <li key={i}>
              <span className="pair-n">{p.length === 1 ? "One guest" : `${p.length === 2 ? "Pair" : "Group"} ${i + 1}`}</span>
              {p.map((id) => labels[id] ?? id).join(" & ")}
            </li>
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
