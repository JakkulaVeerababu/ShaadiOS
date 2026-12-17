import { useEffect, useRef, useState, type ReactNode } from "react";

/** A decision that needs a person's agreement first: the confirm button stays disabled until ticked. */
export function ConfirmDialog({ kicker, title, children, consent, confirmLabel, tone = "primary", onCancel, onConfirm }: {
  kicker: string;
  title: string;
  children?: ReactNode;
  consent?: string;
  confirmLabel: string;
  tone?: "primary" | "danger";
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const [agreed, setAgreed] = useState(!consent);
  const first = useRef<HTMLInputElement | HTMLButtonElement | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    window.addEventListener("keydown", onKey);
    first.current?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);
  return (
    <div className="modal-backdrop" role="presentation" onClick={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
        <span className="kicker">{kicker}</span>
        <h2 id="confirm-title">{title}</h2>
        {children}
        {consent && (
          <label className="consent">
            <input ref={(el) => { first.current = el; }} type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
            <span>{consent}</span>
          </label>
        )}
        <div className="row-actions end">
          <button type="button" className="btn btn-secondary" onClick={onCancel}
            ref={(el) => { if (!consent) first.current = el; }}>Cancel</button>
          <button type="button" className={`btn ${tone === "danger" ? "btn-danger" : "btn-primary"}`} disabled={!agreed} onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
