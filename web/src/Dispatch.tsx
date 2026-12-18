import { useState } from "react";
import { Check, ChevronDown, Copy, ExternalLink, MessageCircle, Send } from "lucide-react";
import { api, ApiError } from "./api";
import type { DispatchRequest, DispatchResult } from "./dispatchTypes";
import type { EventView } from "./types";
import "./dispatch.css";

const recipients = {
  catering: ["Catering team", "Please confirm the meal count."],
  venue: ["Venue manager", "Please confirm the hall is ready."],
  ushers: ["Usher lead", "Please review the latest usher sheet."],
};

const outcomes: Record<DispatchResult["status"], string> = {
  accepted: "Twilio accepted the request. Delivery is unconfirmed.",
  pending: "An attempt is already in progress. Check Twilio before taking further action.",
  unknown: "Delivery status is unknown. Check Twilio before contacting the vendor again.",
  rejected: "Twilio rejected the message. Check the sender, template and recipient configuration.",
};

type Props = {
  ev: EventView & { messagingEnabled?: boolean };
  disabled: boolean;
};

export function Dispatch({ ev, disabled }: Props) {
  const [vendor, setVendor] = useState<DispatchRequest["vendor"]>("catering");
  const [channel, setChannel] = useState<DispatchRequest["channel"]>("whatsapp");
  const [provider, setProvider] = useState(false);
  const [phone, setPhone] = useState("");
  const [consent, setConsent] = useState(false);
  const [approved, setApproved] = useState(false);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState("");
  const [result, setResult] = useState<DispatchResult | null>(null);
  const [copied, setCopied] = useState(false);
  const live = provider && !!ev.messagingEnabled;
  const contact = phone.replace(/[\s()-]/g, "");
  const valid = /^\+[1-9][0-9]{7,14}$/.test(contact);
  const ready = !!ev.lastApprovalId && ev.approvedRevision === ev.revision &&
    ev.counts.assigned > 0 && ev.counts.waiting === 0 && !ev.attention?.length;
  const draft = "ShaadiOS | Revision " + ev.revision + " approved. " + ev.counts.assigned +
    " guests seated. " + recipients[vendor][1] + (live ? " Reply STOP to opt out." : "");
  const channelName = channel === "whatsapp" ? "WhatsApp" : "SMS";
  const link = channel === "whatsapp"
    ? "https://wa.me/" + contact.slice(1) + "?text=" + encodeURIComponent(draft)
    : "sms:" + contact + "?body=" + encodeURIComponent(draft);
  const blocked = disabled || sending || !ready;

  function reset() {
    setConsent(false);
    setApproved(false);
    setNotice("");
    setResult(null);
    setCopied(false);
  }

  async function send() {
    if (blocked || !live || !consent || !approved || result) return;
    setSending(true);
    setNotice("");
    try {
      const response = await api.dispatchMessage({
        baseRevision: ev.revision, vendor, channel, consentConfirmed: consent, sendConfirmed: approved,
      });
      setResult(response);
    } catch (error) {
      setNotice(error instanceof ApiError && error.status >= 400 && error.status < 500
        ? error.message
        : "Could not confirm the outcome. Check Twilio before contacting the vendor again.");
    } finally {
      setSending(false);
      setApproved(false);
    }
  }

  async function copyDraft() {
    try {
      await navigator.clipboard.writeText(draft);
      setCopied(true);
    } catch {
      setNotice("Select the message above and copy it manually.");
    }
  }

  return (
    <details className="card vendor-updates">
      <summary>
        <MessageCircle size={20} aria-hidden />
        <span>Vendor updates<small>{ready ? "Approved revision " + ev.revision : "Available after approval"}</small></span>
        <ChevronDown className="vendor-caret" size={16} aria-hidden />
      </summary>
      {!ready ? (
        <p className="small muted">Seat all confirmed guests and approve the current revision to prepare a vendor update.</p>
      ) : (
        <div className="vendor-editor">
          <p className="muted small">Share the approved headcount without names, table assignments or personal needs.</p>
          <fieldset disabled={blocked}>
            <label>Vendor
              <select value={vendor} onChange={e => {
                setVendor(e.target.value as DispatchRequest["vendor"]); setPhone(""); reset();
              }}>
                {Object.entries(recipients).map(([key, [label]]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
            <label>Channel
              <select value={channel} onChange={e => { setChannel(e.target.value as DispatchRequest["channel"]); reset(); }}>
                <option value="whatsapp">WhatsApp</option><option value="sms">SMS</option>
              </select>
            </label>
            {ev.messagingEnabled && (
              <label className="vendor-wide">Delivery method
                <select value={live ? "provider" : "manual"} onChange={e => {
                  setProvider(e.target.value === "provider"); setPhone(""); reset();
                }}>
                  <option value="manual">Open a draft in my app</option>
                  <option value="provider">Send via Twilio</option>
                </select>
              </label>
            )}
            {!live && (
              <label className="vendor-wide">Vendor phone with country code
                <input type="tel" autoComplete="off" value={phone} maxLength={26}
                  onChange={e => { setPhone(e.target.value); reset(); }} placeholder="+91 …"
                  aria-invalid={!!phone && !valid} />
                {phone && !valid && <small>Start with + and include the country code and number.</small>}
              </label>
            )}
            <blockquote className="vendor-wide">{draft}</blockquote>
            <label className="vendor-wide vendor-consent">
              <input type="checkbox" checked={consent} onChange={e => {
                setConsent(e.target.checked); setApproved(false); setCopied(false);
              }} />
              <span>This recipient agreed to receive {channelName} updates for this wedding.</span>
            </label>
            {live && <label className="vendor-wide vendor-consent">
              <input type="checkbox" disabled={!consent || !!result} checked={approved} onChange={e => setApproved(e.target.checked)} />
              <span>I approve this message to the saved {recipients[vendor][0].toLowerCase()} contact. Provider charges may apply.</span>
            </label>}
          </fieldset>
          {live ? (
            <button type="button" className="btn btn-primary" disabled={blocked || !consent || !approved || !!result}
              onClick={send}><Send size={16} aria-hidden /> {sending ? "Requesting…" : "Send via Twilio"}</button>
          ) : (
            <>
              <div className="vendor-actions">
                {!blocked && valid && consent
                  ? <a className="btn btn-primary" href={link} target="_blank" rel="noreferrer noopener">
                    Open {channelName} draft <ExternalLink size={15} aria-hidden />
                  </a>
                  : <button className="btn btn-primary" type="button" disabled>Open {channelName} draft</button>}
                <button type="button" className="btn btn-secondary" onClick={copyDraft} disabled={blocked || !consent}>
                  {copied ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />}{copied ? "Copied" : "Copy text"}
                </button>
              </div>
              <p className="muted small">You send from your own app. Opening it shares the number and draft with that app. Carrier charges may apply.</p>
            </>
          )}
          <div role="status" className="vendor-result">
            {result && <p>{result.duplicate ? "No repeat send. " : ""}{outcomes[result.status]}</p>}
            {notice && <p>{notice}</p>}
          </div>
        </div>
      )}
    </details>
  );
}
