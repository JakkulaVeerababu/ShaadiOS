import { useEffect, useState } from "react";
import { ArrowLeft, ArrowUpRight, Check, Copy, Download, LockKeyhole, Pause, Play, RotateCcw, Timer } from "lucide-react";
import { USHER_TEXT } from "./usherText";
import "./review.css";

const tracks = {
  planner: { label: "Wedding planner", switchLabel: "Wedding planner", lang: "en" },
  hi: { label: "Hindi language review", switchLabel: "हिन्दी", lang: "hi" },
  te: { label: "Telugu language review", switchLabel: "తెలుగు", lang: "te" },
};
type Track = keyof typeof tracks;
type Prompt = [question: string, options: string[]];

const planning: Prompt[] = [
  ["Could you seat the family and approve the plan?", ["Yes, on my own", "Yes, with help", "I could not finish"]],
  ["Where did you hesitate most?", ["Finding the RSVP", "Reviewing moves", "Approving the plan", "Finding the usher sheet", "No hesitation"]],
  ["What would help most during a dinner rush?", ["Faster guest lookup", "Larger table labels", "Clearer move details", "A simpler handoff", "No change needed"]],
];
const wording: Prompt[] = [
  ["How clear was the route from the entrance?", ["Clear on first reading", "Needed a second look", "Unclear"]],
  ["What would you do if the sheet paused?", ["Ask the organiser", "Use the old sheet", "I was unsure"]],
  ["Which wording needs the most work?", ["Entrance label", "Order of steps", "Pause warning", "Coordinated move", "No change needed"]],
];

function clock(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, "0")).join(":");
}

function Task({ track }: { track: Track }) {
  const lang = track === "planner" ? null : USHER_TEXT[track];
  return (
    <>
      <p className="eyebrow"><span />Your task</p>
      {lang ? (
        <>
          <h2>Read the usher sheet</h2>
          <p>Choose <strong lang={track}>{tracks[track].switchLabel}</strong> on the sheet. Read these examples aloud. Which way should a guest go, and when should you stop?</p>
          <div className="review-example" lang={track}>
            <strong>{lang.entry} → T02 · {lang.guests(1)}</strong>
            <strong>T02 → T03 · {lang.guests(2)}</strong>
            <p>{lang.order}</p>
            <p>{lang.paused}</p>
            <p>{lang.coordinate}</p>
            <p>{lang.revised}</p>
          </div>
          <a className="btn" href={location.pathname + "#usher"} target="_blank" rel="noopener noreferrer">
            Open usher sheet <ArrowUpRight aria-hidden size={17}/>
          </a>
          <p className="review-note">The live sheet is empty until a plan is approved. You can review the sample above at any time.</p>
        </>
      ) : (
        <>
          <h2>Eight guests arrive late</h2>
          <p>The Sharma family has confirmed. Seat them together, keep every promised seat and approve a plan. Explain to an usher who should move first and why.</p>
          <div className="review-example">
            <strong>Start with a fresh example</strong>
            <p>Choose <b>Use sample sheets</b>, then <b>Check sheets</b>. Leave unseated guests pending and select <b>Create wedding</b>.</p>
            <p>Start timing when you see 392 seated guests. Stop when you can explain the first move.</p>
          </div>
          <a className="btn" href={location.pathname + "#import"} target="_blank" rel="noopener noreferrer">
            Set up sample wedding <ArrowUpRight aria-hidden size={17}/>
          </a>
          <p className="review-note">Already have a fresh demo? <a href={location.pathname + "#plan"} target="_blank" rel="noopener noreferrer">Open the planner ↗</a></p>
        </>
      )}
    </>
  );
}

// Private notes stay in this component. The GitHub link and clipboard never receive them.
function PrivateReport({ track, answers }: { track: Track; answers: string | null }) {
  const planner = track === "planner";
  const language = track === "hi" ? "Hindi" : "Telugu";
  const declaration = planner
    ? "I have managed wedding seating and did not work on ShaadiOS."
    : `I read ${language} fluently and did not write these translations.`;
  const [role, setRole] = useState("");
  const [device, setDevice] = useState("");
  const [rating, setRating] = useState("");
  const [note, setNote] = useState("");
  const [independent, setIndependent] = useState(false);
  const [consent, setConsent] = useState(false);
  const ready = Boolean(answers && (!planner || role) && device && rating && independent && consent);

  function download() {
    if (!ready) return;
    const report = [
      "ShaadiOS · Private solo review",
      "Date saved (UTC) · " + new Date().toISOString().slice(0, 10),
      planner ? "Self-reported role · " + role : "Language reviewed · " + language,
      declaration,
      "Device · " + device,
      (planner ? "Ease of use · " : "Ease of reading · ") + rating,
      "I agree to private use by the ShaadiOS team. Please ask separately before publishing.",
      "", answers,
      ...(note.trim() ? ["", "What I would change", note.trim()] : []),
    ].join("\n");
    const url = URL.createObjectURL(new Blob([report], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `ShaadiOS-${track}-review.txt`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <details className="review-report">
    <summary>{planner ? "Private review for wedding professionals" : `Private ${language} language review`}</summary>
    <p>Save a file with your three answers, optional time and the details below. Share it privately with the person who invited you. Nothing is sent automatically.</p>
    {planner && <label className="review-question">
      <span>Your role</span>
      <select value={role} onChange={e => setRole(e.target.value)}>
        <option value="">Choose a role</option>
        <option>Wedding planner</option>
        <option>Banquet coordinator</option>
        <option>Venue manager</option>
        <option>Other wedding professional</option>
      </select>
    </label>}
    <label className="review-question">
      <span>Device used</span>
      <select value={device} onChange={e => setDevice(e.target.value)}>
        <option value="">Choose a device</option>
        <option>Phone</option>
        <option>Tablet</option>
        <option>Laptop or desktop</option>
      </select>
    </label>
    <label className="review-question">
      <span>{planner ? "How easy was the task?" : "How easy were the instructions to read?"}</span>
      <select value={rating} onChange={e => setRating(e.target.value)}>
        <option value="">Choose a rating</option>
        <option>1 · Very hard</option>
        <option>2 · Hard</option>
        <option>3 · Neutral</option>
        <option>4 · Easy</option>
        <option>5 · Very easy</option>
      </select>
    </label>
    <label className="review-preview">
      <span>{planner ? "What would you change first? (optional)" : "Which phrase would you change? Suggest a replacement in your language. (optional)"}</span>
      <textarea rows={3} maxLength={500} value={note} onChange={e => setNote(e.target.value)}
        autoComplete="off" spellCheck={false} aria-describedby="notes-hint" />
    </label>
    <p id="notes-hint">Leave out names, contact details and real wedding information. Up to 500 characters.</p>
    <label className="review-check">
      <input type="checkbox" checked={independent} onChange={e => setIndependent(e.target.checked)}/>
      {declaration}
    </label>
    <label className="review-check">
      <input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)}/>
      If I share this file, the ShaadiOS team may use it privately. Ask separately before publishing.
    </label>
    <button className="btn review-submit" type="button" disabled={!ready} onClick={download}>
      <Download size={16} aria-hidden/> Download private review
    </button>
    <p role="status">{!answers ? "Answer the three questions and stop the timer first."
      : ready ? "The file stays on your device until you share it."
      : "Choose a role, device and rating, then confirm both statements if they apply."}</p>
  </details>;
}

function Session({ track }: { track: Track }) {
  const prompts = track === "planner" ? planning : wording;
  const [answers, setAnswers] = useState<string[]>([]);
  const [started, setStarted] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [now, setNow] = useState(0);
  const [copied, setCopied] = useState<null | string>(null);
  const running = started !== null;
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setNow(performance.now()), 500);
    return () => window.clearInterval(id);
  }, [running]);

  function toggleTimer() {
    const t = performance.now();
    if (started === null) {
      setNow(t);
      setStarted(t);
    } else {
      setElapsed(elapsed + t - started);
      setStarted(null);
    }
    setCopied(null);
  }

  // Only fixed responses and optional duration can enter the draft.
  // No event details, names, query strings or device identifiers are read.
  const ready = prompts.every((_, i) => answers[i]) && !running;
  const draft = [
    "ShaadiOS · " + tracks[track].label,
    ...(elapsed ? ["Task time (minutes and seconds) " + clock(elapsed)] : []),
    ...prompts.map(([question], i) => question + "\n" + answers[i]),
  ].join("\n\n");
  const params = new URLSearchParams({ title: "ShaadiOS feedback · " + tracks[track].label, body: draft });
  const issueUrl = "https://github.com/JakkulaVeerababu/ShaadiOS/issues/new?" + params;
  async function copy() {
    try {
      await navigator.clipboard.writeText(draft);
      setCopied("Copied");
    } catch {
      setCopied("Select the preview text above and copy it manually.");
    }
  }

  return (
    <div className="review-grid">
      <section className="review-task">
        <Task track={track}/>
        <div className="review-clock">
          <span><Timer size={18} aria-hidden/> Optional timer</span>
          <output role="timer" aria-label="Elapsed minutes and seconds">{clock(elapsed + (started === null ? 0 : now - started))}</output>
          <button type="button" onClick={toggleTimer}>
            {running ? <Pause size={15} aria-hidden/> : <Play size={15} aria-hidden/>}
            {running ? "Stop" : elapsed ? "Resume" : "Start"}
          </button>
          <button type="button" aria-label="Reset timer" title="Reset timer"
            onClick={() => { setStarted(null); setElapsed(0); setCopied(null); }}><RotateCcw size={16} aria-hidden/></button>
        </div>
      </section>

      <section className="review-response">
        <p className="eyebrow"><span/>Your observations</p>
        <h2>What happened?</h2>
        {prompts.map(([question, choices], i) => (
          <label className="review-question" key={question}>
            <span>{question}</span>
            <select value={answers[i] ?? ""} onChange={e => {
              const next = [...answers];
              next[i] = e.target.value;
              setAnswers(next);
              setCopied(null);
            }}>
              <option value="">Choose an answer</option>
              {choices.map(choice => <option key={choice}>{choice}</option>)}
            </select>
          </label>
        ))}
        {ready && (
          <label className="review-preview">Feedback preview
            <textarea readOnly rows={9} value={draft} onFocus={e => e.target.select()}/>
          </label>
        )}
        <PrivateReport track={track} answers={ready ? draft : null}/>
        <p className="review-privacy" id="sharing-note"><LockKeyhole size={16} aria-hidden/>
          <span>Copy or share just the three answers and optional time. Opening the draft sends them to GitHub. Publishing the issue makes them and your GitHub profile public.</span>
        </p>
        <div className="review-actions">
          <button className="btn btn-secondary" type="button" disabled={!ready} onClick={copy}>
            {copied === "Copied" ? <Check aria-hidden size={16}/> : <Copy aria-hidden size={16}/>} Copy feedback
          </button>
          {ready ? (
            <a className="btn review-submit" href={issueUrl} target="_blank" rel="noopener noreferrer" aria-describedby="sharing-note">
              Open GitHub draft <ArrowUpRight size={17} aria-hidden/>
            </a>
          ) : <button className="btn review-submit" disabled>Open GitHub draft</button>}
        </div>
        <p role="status" className="review-status">{running ? "Stop the timer before sharing." : ready ? copied ?? "Your draft is ready. Nothing has been posted." : "Answer all three questions to preview your feedback."}</p>
      </section>
    </div>
  );
}

export function Review() {
  const [track, setTrack] = useState<Track>("planner");
  return (
    <main className="review-page">
      <header>
        <a href="#welcome" className="wordmark"><img src="./lotus.svg" alt=""/>ShaadiOS</a>
        <a href="#welcome" className="review-back"><ArrowLeft size={16} aria-hidden/> Back to home</a>
      </header>
      <h1>Try a wedding <em>rehearsal.</em></h1>
      <p className="review-lede">Help test a fictional reception or review the usher instructions. Participation is voluntary. This page keeps your answers only until you switch roles or leave.</p>
      <div className="review-tracks" role="group" aria-label="Choose a review">
        {(Object.keys(tracks) as Track[]).map(key => (
          <button type="button" key={key} lang={tracks[key].lang} aria-pressed={track === key} onClick={() => setTrack(key)}>
            {tracks[key].switchLabel}
          </button>
        ))}
      </div>
      <Session key={track} track={track}/>
    </main>
  );
}
