import { useMemo, useState } from "react";
import { groupsOf, searchGuests } from "./logic";
import type { Command, Guest } from "./types";

interface Props {
  guests: Guest[];
  selectedGroup: string | null;
  onSelectGroup: (id: string | null) => void;
  onCommand: (c: Command) => void;
  onSplit: (groupId: string) => void;
  busy: boolean;
}

function needs(g: Guest) {
  const req = [g.needsWarmth && "warm table", g.needsWheelchair && "wheelchair place"].filter(Boolean);
  return { req, pref: g.prefersWarmth && !g.needsWarmth };
}

export function GuestPanel({ guests, selectedGroup, onSelectGroup, onCommand, onSplit, busy }: Props) {
  const [query, setQuery] = useState("");
  const results = useMemo(() => searchGuests(guests, query), [guests, query]);
  const groups = useMemo(() => groupsOf(guests), [guests]);
  const pending = [...groups.entries()].filter(([, gs]) => gs.some((g) => !g.confirmed));
  const members = selectedGroup ? groups.get(selectedGroup) ?? [] : [];
  const tables = [...new Set(members.map((m) => m.table ?? "unassigned"))];
  const allConfirmed = members.every((m) => m.confirmed);
  const locked = members.some((m) => m.locked);
  const seatedTogether = allConfirmed && tables.length === 1 && tables[0] !== "unassigned";

  return (
    <section className="panel guests" id="rules" aria-labelledby="guests-title">
      <h2 id="guests-title">Guests and groups</h2>

      {pending.length > 0 && (
        <div className="pending">
          <p className="eyebrow">RSVPs to confirm</p>
          {pending.map(([gid, gs]) => (
            <button key={gid} type="button" className="chip" onClick={() => onSelectGroup(gid)}>
              {gid} · {gs.length} {gs.length === 1 ? "person" : "people"}
            </button>
          ))}
        </div>
      )}

      <label className="search">
        <span>Search by name, guest ID or group</span>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="e.g. Dadi, G001, COUSINS"
          autoComplete="off"
        />
      </label>
      {query && (
        <ul className="results" aria-label={`${results.length} matching guests`}>
          {results.length === 0 && <li className="muted">No guests match.</li>}
          {results.map((g) => (
            <li key={g.id}>
              <button type="button" className="result" onClick={() => onSelectGroup(g.groupId)}>
                <span>{g.label}</span>
                <small>
                  {g.id} · {g.table ?? (g.confirmed ? "waiting" : "not confirmed")}
                  {g.locked ? " · 🔒 locked" : ""}
                </small>
              </button>
            </li>
          ))}
        </ul>
      )}

      {selectedGroup && members.length > 0 && (
        <div className="group-card" aria-live="polite">
          <div className="group-head">
            <h3>{selectedGroup}</h3>
            <button type="button" className="ghost small" onClick={() => onSelectGroup(null)} aria-label="Close group">✕</button>
          </div>
          <p className="muted">
            {members.length} {members.length === 1 ? "person" : "people"} · must sit together ·{" "}
            {allConfirmed ? (tables.length === 1 ? `at ${tables[0]}` : `at ${tables.join(", ")}`) : "RSVP not confirmed"}
            {locked ? " · 🔒 locked to this table" : ""}
          </p>
          <ul className="members">
            {members.map((m) => {
              const n = needs(m);
              return (
                <li key={m.id}>
                  <span>{m.label} <small className="muted">{m.id}</small></span>
                  <span className="tags">
                    {n.req.map((r) => <span key={r as string} className="tag req">Requires {r}</span>)}
                    {n.pref && <span className="tag pref">Prefers warmth</span>}
                  </span>
                </li>
              );
            })}
          </ul>
          <div className="actions">
            {!allConfirmed && (
              <button type="button" className="primary" disabled={busy}
                onClick={() => onCommand({ type: "confirmGroup", groupId: selectedGroup })}>
                Confirm all {members.length} as one party
              </button>
            )}
            {seatedTogether && !locked && (
              <button type="button" className="secondary" disabled={busy}
                onClick={() => onCommand({ type: "lockGroup", groupId: selectedGroup })}>
                🔒 Lock at {tables[0]}
              </button>
            )}
            {locked && (
              <button type="button" className="secondary" disabled={busy}
                onClick={() => onCommand({ type: "unlockGroup", groupId: selectedGroup })}>
                Unlock
              </button>
            )}
            {members.length > 2 && !locked && (
              <button type="button" className="ghost" disabled={busy} onClick={() => onSplit(selectedGroup)}>
                Split group…
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

export function SplitDialog({ groupId, parts, labels, onCancel, onConfirm }: {
  groupId: string;
  parts: string[][];
  labels: Record<string, string>;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const [consent, setConsent] = useState(false);
  return (
    <div className="modal-backdrop" role="presentation">
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="split-title">
        <h2 id="split-title">Split {groupId} into pairs?</h2>
        <p>Only split a group after its members have agreed to sit at different tables.</p>
        <ol>
          {parts.map((p, i) => (
            <li key={i}>{p.map((id) => labels[id] ?? id).join(" and ")}</li>
          ))}
        </ol>
        <label className="consent">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} autoFocus />
          The family has agreed to this split.
        </label>
        <div className="actions">
          <button type="button" className="primary" disabled={!consent} onClick={onConfirm}>Save split</button>
          <button type="button" className="secondary" onClick={onCancel}>Cancel</button>
        </div>
      </div>
    </div>
  );
}
