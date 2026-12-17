import { useState } from "react";
import { api, ApiError } from "./api";
import type { ImportCheck as Result } from "./types";

/** Check two CSV sheets against the import rules. Never saves; loading a wedding is a setup step. */
export function ImportCheck() {
  const [tables, setTables] = useState<File | null>(null);
  const [guests, setGuests] = useState<File | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async () => {
    if (!tables || !guests) return;
    setBusy(true);
    setError(null);
    try {
      setResult(await api.checkImport(await tables.text(), await guests.text()));
    } catch (err) {
      setResult(null);
      setError(err instanceof ApiError ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <details className="card import">
      <summary>Check a guest list from a spreadsheet (CSV)</summary>
      <p className="muted small">
        Export two sheets as CSV: <code>tables.csv</code> and <code>guests.csv</code> (sample files are in
        <code> examples/csv/</code>). Every problem is reported with its row and a fix. Nothing is saved here.
      </p>
      <div className="import-files">
        <label className="file">
          <span>Tables sheet</span>
          <input type="file" accept=".csv,text/csv" onChange={(e) => { setTables(e.target.files?.[0] ?? null); setResult(null); }} />
        </label>
        <label className="file">
          <span>Guests sheet</span>
          <input type="file" accept=".csv,text/csv" onChange={(e) => { setGuests(e.target.files?.[0] ?? null); setResult(null); }} />
        </label>
        <button type="button" className="btn btn-secondary" disabled={!tables || !guests || busy} onClick={run}>
          {busy ? "Checking…" : "Check sheets"}
        </button>
      </div>
      <div aria-live="polite">
        {error && <p className="banner bad">{error}</p>}
        {result?.ok && result.summary && (
          <div className="import-ok">
            <strong>Ready to import.</strong> {result.summary.tables} tables ({result.summary.places} places),{" "}
            {result.summary.guests} guests in {result.summary.groups} groups: {result.summary.seated} with a table,{" "}
            {result.summary.waiting} without, {result.summary.separations} separation rule{result.summary.separations === 1 ? "" : "s"}.
          </div>
        )}
        {result && !result.ok && (
          <>
            <p className="import-bad"><strong>{result.problemCount} problem{result.problemCount === 1 ? "" : "s"} to fix.</strong> Nothing was imported.</p>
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
          </>
        )}
      </div>
    </details>
  );
}
