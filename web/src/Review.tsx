import { useEffect, useState } from "react";
import { ArrowLeft, ArrowUpRight, Check, Copy, LockKeyhole, Pause, Play, RotateCcw, Timer } from "lucide-react";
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
            <p>{lang.order}</p>
            <p>{lang.paused}</p>
            <p>{lang.coordinate}</p>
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
        <p className="review-privacy" id="sharing-note"><LockKeyhole size={16} aria-hidden/>
          <span>Opening the draft sends your answers and optional time to GitHub. If you publish the issue, your GitHub profile and feedback will be public. You can copy the text privately instead.</span>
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
