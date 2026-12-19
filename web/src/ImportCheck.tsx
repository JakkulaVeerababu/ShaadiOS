import { useEffect, useState } from "react";
import { importNameWarning } from "./arrivals";
import { api, API_URL, ApiError, EVENT_ID, browserMode } from "./api";
import type { ImportCheck as Result } from "./types";
import demoTables from "../../examples/csv/tables.csv?raw";
import demoGuests from "../../examples/csv/guests.csv?raw";
import "./import.css";

const sheets = [
  { label: "Tables", file: "tables.csv", sample: demoTables },
  { label: "Guests", file: "guests.csv", sample: demoGuests },
];
const recentKey = `shaadios-recent:${browserMode ? "browser" : API_URL}`;
type Shortcut = { eventId: string; name: string };
type Check = { result: Result; tablesCsv: string; guestsCsv: string; nameWarning: string };

function planLink(eventId: string) {
  const url = new URL(location.pathname, location.origin);
  url.searchParams.set("event", eventId);
  url.hash = "plan";
  return url.href;
}

function recentWeddings(): Shortcut[] {
  try {
    const rows = JSON.parse(localStorage.getItem(recentKey) ?? "[]");
    return rows.filter((s: Shortcut) => typeof s?.name === "string" &&
      typeof s.eventId === "string" && /^[\w-]{1,64}$/.test(s.eventId)).slice(0, 5);
  } catch { return []; }
}

export async function startFreshDemo() {
  if (!browserMode) throw new Error("This shortcut is available in the browser demo.");
  const name = "Demo wedding · " + new Date().toLocaleTimeString();
  const {eventId} = await api.createEvent(demoTables, demoGuests, name, false);
  try {
    localStorage.setItem(recentKey, JSON.stringify([{eventId, name}, ...recentWeddings()].slice(0, 5)));
  } catch { /* The saved wedding can still be opened directly. */ }
  location.assign(planLink(eventId));
}

function WeddingLinks({ showCurrent }: { showCurrent: boolean }) {
  const [recent, setRecent] = useState(recentWeddings);
  const [copy, setCopy] = useState<"done" | "manual" | null>(null);
  useEffect(() => {
    const sync = () => setRecent(recentWeddings());
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(planLink(EVENT_ID));
      setCopy("done");
    } catch { setCopy("manual"); }
  }

  return (
    <div className="wedding-links">
      {showCurrent && <div className="wedding-link-row">
        <span>Open this plan in a second tab to coordinate.</span>
        <button type="button" className="linkish" onClick={copyLink}>
          {copy === "done" ? "Link copied" : "Copy plan link"}
        </button>
      </div>}
      {copy === "manual" && <input aria-label="Plan link" readOnly value={planLink(EVENT_ID)} onFocus={e => e.target.select()} />}
      {(recent.length > 0 || EVENT_ID !== "winter-wedding-demo") && (
        <nav aria-label="Recent weddings">
          <div className="wedding-link-row">
            <strong>Recent weddings on this browser</strong>
            {recent.length > 0 && <button type="button" className="linkish" onClick={() => {
              setRecent([]);
              try { localStorage.removeItem(recentKey); } catch { /* Private browsing */ }
            }}>Clear shortcuts</button>}
          </div>
          <ul>
            {EVENT_ID !== "winter-wedding-demo" && <li><a href={planLink("winter-wedding-demo")}>Open original demo</a></li>}
            {recent.map(s => (
              <li key={s.eventId}>
                {s.eventId === EVENT_ID
                  ? <span aria-current="page">{s.name} (open)</span>
                  : <a href={planLink(s.eventId)}>{s.name}</a>}
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}

function csvHref(contents: string) {
  return "data:text/csv;charset=utf-8,%EF%BB%BF" + encodeURIComponent(contents);
}

/** Validation is read-only. Only a separate, explicit submission creates a wedding. */
export function ImportCheck({ initialOpen = false }: { initialOpen?: boolean }) {
  const Container = initialOpen ? "section" : "details";
  const [files, setFiles] = useState<(File | null)[]>([null, null]);
  const [checked, setChecked] = useState<Check | null>(null);
  const [name, setName] = useState("");
  const [confirm, setConfirm] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"check" | "create" | null>(null);
  const result = checked?.result;
  const summary = result?.summary;


  function selectFiles(next: (File | null)[], sample = false) {
    setFiles(next);
    setChecked(null);
    setError(null);
    setConfirm(!sample);
    if (sample && !name.trim()) setName("Winter reception");
  }

  async function check() {
    const [tables, guests] = files;
    if (busy || !tables || !guests) return;
    setBusy("check");
    setError(null);
    setChecked(null);
    try {
      if (tables.size + guests.size > 300_000) throw new Error("Keep the two CSV sheets under 300 KB in total.");
      const [tablesCsv, guestsCsv] = await Promise.all([tables.text(), guests.text()]);
      const result = await api.checkImport(tablesCsv, guestsCsv);
      setChecked({ result, tablesCsv, guestsCsv, nameWarning: result.ok ? importNameWarning(guestsCsv) : "" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read these files.");
    } finally { setBusy(null); }
  }

  async function create() {
    if (busy || !checked?.result.ok || !name.trim()) return;
    setBusy("create");
    setError(null);
    try {
      // Submit exactly the text that passed validation, even if a local file has since changed.
      const event = await api.createEvent(checked.tablesCsv, checked.guestsCsv, name.trim(), confirm);
      if (!event.eventId || !/^[\w-]{1,64}$/.test(event.eventId) || event.eventId === EVENT_ID)
        throw new Error("The service did not return a new wedding link.");
      try {
        const shortcut = { eventId: event.eventId, name: event.name };
        localStorage.setItem(recentKey, JSON.stringify([shortcut, ...recentWeddings()].slice(0, 5)));
      } catch { /* A blocked shortcut must not block opening the new plan. */ }
      location.assign(planLink(event.eventId));
    } catch (err) {
      if (err instanceof ApiError && Array.isArray(err.details) && err.details[0]?.file) {
        setChecked({ ...checked, result: { ok: false, saved: false, problemCount: err.details.length, problems: err.details } });
      } else {
        setError(err instanceof Error ? err.message : "Could not create this wedding. Please try again.");
      }
      setBusy(null);
    }
  }

  return (
    <Container className="card import wedding-import" id="import-wedding">
      {!initialOpen && <summary>
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 16V3m-5 5 5-5 5 5M3 14v5a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5"/>
        </svg>
        <span>Check a guest list from a spreadsheet (CSV)</span>
      </summary>}
      <div className="wedding-import-body">
        <div className="sheet-head">
          <div>
            <h2 className="display">{initialOpen ? "Choose your spreadsheets" : "Start a new wedding"}</h2>
            <p className="small muted">Choose two CSV files, up to 300 KB combined. Use fictional data only. Existing weddings stay untouched.</p>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" disabled={!!busy}
            onClick={() => selectFiles(sheets.map(s => new File([s.sample], s.file, { type: "text/csv" })), true)}>
            Use sample sheets
          </button>
        </div>
        <div className="sheet-pickers">
          {sheets.map((sheet, i) => (
            <div className="sheet" key={sheet.file}>
              <label className={files[i] ? "file-selected" : undefined}>
                <strong>{sheet.label} sheet</strong>
                <span aria-hidden="true">{files[i]?.name ?? "Choose CSV"}</span>
                <input type="file" accept=".csv,text/csv" disabled={!!busy} aria-label={sheet.label + " sheet"}
                  onChange={e => {
                    const file = e.target.files?.[0];
                    if (file) selectFiles(files.map((f, j) => i === j ? file : f));
                    e.target.value = "";
                  }} />
              </label>
              <div className="sheet-downloads">
                <a href={csvHref(sheet.sample.split(/\r?\n/, 1)[0] + "\r\n")} download={sheet.file} aria-label={`Blank ${sheet.label.toLowerCase()} template`}>Blank template</a>
                <a href={csvHref(sheet.sample)} download={`sample-${sheet.file}`} aria-label={`Sample ${sheet.label.toLowerCase()} CSV`}>Sample CSV</a>
              </div>
            </div>
          ))}
        </div>
        <div className="sheet-review">
          <p className="small muted">For a first seating plan, leave the table column blank and set locked to “no”.</p>
          <button type="button" className="btn btn-secondary" disabled={!files.every(Boolean) || !!busy} onClick={check}>
            {busy === "check" ? "Checking…" : "Check sheets"}
          </button>
        </div>

        {error && <p className="banner bad" role="alert">{error}</p>}
        <div aria-live="polite">
          {result?.ok && summary && (
            <div className="import-ok">
              <strong>Ready to import.</strong> {summary.tables} {summary.tables === 1 ? "table" : "tables"} ({summary.places} places), {summary.guests} {summary.guests === 1 ? "guest" : "guests"}
              {" "}in {summary.groups} {summary.groups === 1 ? "group" : "groups"}. {summary.seated} with a table, {summary.waiting} without.{" "}
              {summary.separations} separation rule{summary.separations === 1 ? "" : "s"}.
            </div>
          )}
          {result?.ok && checked?.nameWarning && <p className="banner warn">{checked.nameWarning}</p>}
          {result && !result.ok && (
            <>
              <p className="import-bad"><strong>{result.problemCount} problem{result.problemCount === 1 ? "" : "s"} to fix.</strong> Nothing was imported.</p>
              {result.problemCount > result.problems.length && <p className="small">Showing the first {result.problems.length} issues.</p>}
              <div className="sheet-errors" tabIndex={0} role="region" aria-label="Spreadsheet issues">
                <table className="problems">
                  <thead><tr><th scope="col">Where</th><th scope="col">Problem</th><th scope="col">Fix</th></tr></thead>
                  <tbody>
                    {result.problems.map((p, i) => (
                      <tr key={i}>
                        <td><code>{p.file}</code>{p.row ? ` row ${p.row}` : ""}{p.column ? ` · ${p.column}` : ""}</td>
                        <td>{p.message}</td>
                        <td className="muted">{p.fix}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
        {result?.ok && summary && (
          <form className="sheet-create" onSubmit={e => { e.preventDefault(); void create(); }}>
            <label>Wedding name
              <input type="text" placeholder="e.g. Riya & Dev’s reception" autoComplete="off" maxLength={100}
                required disabled={!!busy} value={name} onChange={e => setName(e.target.value)} />
            </label>
            {summary.waiting > 0 && (
              <label>Guests without a table
                <select value={confirm ? "confirmed" : "pending"} disabled={!!busy} onChange={e => setConfirm(e.target.value === "confirmed")}>
                  <option value="confirmed">Confirm for seating</option>
                  <option value="pending">Keep RSVPs pending</option>
                </select>
              </label>
            )}
            <button type="submit" className="btn btn-primary" disabled={!!busy || !name.trim()}>
              {busy === "create" ? "Creating…" : "Create wedding"}
            </button>
          </form>
        )}
        <WeddingLinks showCurrent={!initialOpen} />
      </div>
    </Container>
  );
}
