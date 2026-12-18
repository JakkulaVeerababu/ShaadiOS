import { useState } from "react";
import { ArrowDown, ArrowRight, ArrowUpRight, Check, FilePlus2, ScrollText } from "lucide-react";
import { EVENT_ID, browserMode } from "./api";

type Destination = "plan" | "usher" | "import";

const example = [
  ["T01", "Dadi and companion", "sscccceeee", "ssaaaaaaaa"],
  ["T02", "Friends and family", "ssssssffee", "sssssscccc"],
  ["T03", "Family guests", "ssssssssee", "ssssssssff"],
];

export function Landing({ onOpen }: { onOpen: (to: Destination) => void }) {
  const [preview, setPreview] = useState(false);
  const sample = () => {
    if (EVENT_ID !== "winter-wedding-demo") location.assign(location.pathname + "?event=winter-wedding-demo#plan");
    else onOpen("plan");
  };
  return (
    <main id="main" className="landing">
      <header className="welcome-bar">
        <div className="wordmark"><img src={import.meta.env.BASE_URL+"lotus.svg"} alt="" />ShaadiOS</div>
        <nav aria-label="Wedding tools">
          <button className="story-link" onClick={() => document.getElementById("story")?.scrollIntoView()}>How it works</button>
          <button onClick={() => onOpen("usher")}><ScrollText size={17} />Usher sheet</button>
          <button className="top-action" onClick={() => onOpen("import")}><FilePlus2 size={17} />New wedding</button>
        </nav>
      </header>

      <section className="welcome-hero">
        <div className="welcome-copy">
          <p className="eyebrow"><span /> Wedding seating planner</p>
          <h1>A place for <br/><em>every guest.</em></h1>
          <p className="lede">When a family confirms at the last minute, find them a table together. Keep guests warm, protect accessible places and see exactly who needs to move.</p>
          <div className="welcome-actions">
            <button className="btn btn-primary btn-lg" onClick={sample}>Open the demo wedding <ArrowRight size={19}/></button>
            {browserMode ? (
              <a className="text-action film-link" href={import.meta.env.BASE_URL+"ShaadiOS-demo.mp4"} target="_blank" rel="noopener noreferrer">
                Watch the demo · 2:32 <ArrowUpRight size={17}/>
              </a>
            ) : <button className="text-action" onClick={() => onOpen("import")}>Import guest list <ArrowUpRight size={17}/></button>}
          </div>
          <div className="sample-facts" aria-label="Demo wedding">
            <span><strong>400</strong> places</span><span><strong>40</strong> tables</span><span><strong>8</strong> late arrivals</span>
          </div>
        </div>
        <div className="portrait">
          <div className="portrait-art">
            <img src={import.meta.env.BASE_URL+"garden.webp"} fetchPriority="high" alt="A winter garden reception with round tables under strings of lights at a palace in Rajasthan." />
            <span className="glimmers" aria-hidden="true"/>
          </div>
          <div className="seal" aria-hidden="true"><img src={import.meta.env.BASE_URL+"lotus.svg"} alt="" /></div>
        </div>
      </section>

      <section id="story" className="example-story">
        <div>
          <p className="eyebrow"><span/> Inside the demo</p>
          <h2>Eight places, <em>three tables.</em></h2>
          <p>A family of eight needs a warm table with wheelchair space. Only T01 fits, and Dadi is already seated there.</p>
          <p className="land-result">Move two friends first to make room for four cousins. The family can join Dadi and <strong>386 of 392</strong> seated guests keep their tables.</p>
          <button className="text-action" onClick={sample}>Try this seating change <ArrowRight size={18}/></button>
        </div>
        <div className="table-study">
          <div className="study-head">
            <strong>{preview ? "Suggested plan" : "Original plan"}</strong>
            <button onClick={() => setPreview(!preview)} aria-pressed={preview}>{preview ? "Show original" : "See the repair"} {preview ? <Check size={15}/> : <ArrowRight size={15}/>}</button>
          </div>
          {example.map(([id, title, before, after]) => (
            <div className="study-row" key={id}>
              <strong title={title}>{id}</strong>
              <div className="study-seats" aria-label={id + (preview ? " full" : ", " + (before.split("e").length - 1) + " free places")}>
                {[...(preview ? after : before)].map((seat,i) => <span key={i} className={"seat-" + seat} />)}
              </div>
            </div>
          ))}
          <div className="study-key">
            <span><i className="seat-s" />Staying</span><span><i className="seat-c"/>Cousins</span>
            <span><i className="seat-f"/>Friends</span><span><i className={preview ? "seat-a" : "seat-e"}/>{preview ? "Arrivals" : "Free"}</span>
          </div>
          <span className="sr-only" aria-live="polite">{preview ? "Two friends move from T02 to T03, the four cousins move from T01 to T02 and the late family sits at T01." : "Four places at T01. Two places each at T02 and T03."}</span>
        </div>
      </section>
      <footer className="welcome-footer"><span>ELITE FORCES &nbsp; / &nbsp; Winter Hacks 2026</span><a href="#review">Help review the demo</a><button onClick={() => window.scrollTo(0,0)}>Back to top <ArrowDown size={15} style={{ transform: "rotate(180deg)" }} /></button></footer>
    </main>
  );
}
