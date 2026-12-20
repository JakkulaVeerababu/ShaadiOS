import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowRight, ArrowUpRight, ArrowUp, Check, FilePlus2, Play, ScrollText, FlaskConical, Users, Flame, X } from "lucide-react";
import { EVENT_ID } from "./api";
import { Palace, Rosette } from "./Palace";

type Destination = "plan" | "usher" | "import";

const example = [
  ["T01", "Dadi and companion", "sscccceeee", "ssaaaaaaaa"],
  ["T02", "Friends and family", "ssssssffee", "sssssscccc"],
  ["T03", "Family guests", "ssssssssee", "ssssssssff"],
];

function Film({close}:{close:()=>void}) {
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const el=ref.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  return <dialog className="welcome-film" aria-label="ShaadiOS demo film" ref={ref} onCancel={close}
    onClick={e=>{if(e.target===e.currentTarget)close()}}>
    <div><h2>The winter reception</h2><button aria-label="Close film" onClick={close}><X/></button></div>
    <video src={import.meta.env.BASE_URL+"ShaadiOS-demo.mp4"} controls playsInline autoPlay aria-label="Narrated ShaadiOS demo with English captions and AWS deployment checks"/>
  </dialog>;
}

export function Landing({ onOpen }: { onOpen: (to: Destination) => void }) {
  const [preview, setPreview] = useState(false);
  const [film,setFilm] = useState(false);
  const sample = () => {
    if (EVENT_ID !== "winter-wedding-demo") location.assign(location.pathname + "?event=winter-wedding-demo#plan");
    else onOpen("plan");
  };
  return (
    <main id="main" className="landing">
      <div className="welcome-night">
        <Rosette className="night-motif"/>
        <div className="welcome-shell">
          <header className="welcome-bar">
            <div className="wordmark"><img src={import.meta.env.BASE_URL+"lotus.svg"} alt="" />ShaadiOS</div>
            <nav aria-label="Wedding tools">
              <button className="story-link" onClick={() => document.getElementById("story")?.scrollIntoView()}>How it works</button>
              <button onClick={() => onOpen("usher")}><ScrollText size={17} />Usher sheet</button>
              <button className="top-action" onClick={() => onOpen("import")}><FilePlus2 size={16} />New wedding</button>
            </nav>
          </header>
          <section className="welcome-hero">
            <div className="welcome-copy">
              <p className="eyebrow"><span /> Wedding seating planner</p>
              <h1>A place for <br/><em>every guest.</em></h1>
              <p className="lede">Keep families together, save warm seats for grandparents and find room for late arrivals with the fewest possible moves.</p>
              <div className="welcome-actions">
                <button className="open-wedding" onClick={sample}>Open the demo wedding <ArrowRight size={19}/></button>
                <button className="text-action" onClick={() => onOpen("import")}>Import guest list <ArrowUpRight size={17}/></button>
              </div>
              <div className="sample-facts" aria-label="Demo wedding">
                <span><strong>400</strong> guests</span><span><strong>40</strong> tables</span><span><strong>8</strong> late arrivals</span>
              </div>
            </div>
            <div className="portrait">
              <Palace/>
              <button className="watch-film" onClick={()=>setFilm(true)}><i><Play size={13} fill="currentColor"/></i> Watch the demo <span>2:54</span></button>
            </div>
          </section>
          <a href="#story" className="welcome-scroll" onClick={e=>{e.preventDefault();document.getElementById("story")?.scrollIntoView()}}><ArrowDown size={15}/>Explore the seating plan</a>
        </div>
      </div>
      {film && <Film close={()=>setFilm(false)}/>}
      <div className="welcome-shell">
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
            <div className="study-tables">
              {example.map(([id,title,before,after])=><div className="study-row" key={id}>
                <div className="study-seats" role="img" aria-label={id + (preview ? " full" : ", " + (before.split("e").length-1) + " free places")}>
                  <strong title={title}>{id}</strong>
                  {[...(preview?after:before)].map((s,i)=><span key={i} className={"seat-"+s} style={{transform:`rotate(${36*i}deg) translateY(-310%)`,transitionDelay:i*25+"ms"}}/>)}
                </div>
                <small>{preview?"10 seated":(before.split("e").length-1)+" free"}</small>
              </div>)}
            </div>
            <div className="study-key">
              <span><i className="seat-s"/>Staying</span><span><i className="seat-c"/>Cousins</span>
              <span><i className="seat-f"/>Friends</span><span><i className={preview?"seat-a":"seat-e"}/>{preview?"Arrivals":"Free"}</span>
            </div>
            <span className="sr-only" aria-live="polite">{preview ? "Two friends move from T02 to T03, the four cousins move from T01 to T02 and the late family sits at T01." : "Four places at T01. Two places each at T02 and T03."}</span>
          </div>
        </section>
        <section className="welcome-trials" aria-label="Try a rehearsal">
          {[
            {title:"What if plans change?",copy:"Compare 12 scenarios on a copy of the chart.",icon:FlaskConical,link:"#simulate"},
            {title:"A heater goes out",copy:"See which tables need a backup plan.",icon:Flame,link:"#resilience"},
            {title:"A thousand guests",copy:"Find seats at 100 tables with no locked places.",icon:Users,link:"#scale"},
          ].map(({title,copy,icon:Icon,link})=><a key={link} href={link}><Icon/><div><h3>{title}</h3><p>{copy}</p></div><ArrowUpRight/></a>)}
        </section>
        <footer className="welcome-footer"><span>ELITE FORCES &nbsp; / &nbsp; Winter Hacks 2026</span><a href="#review">Help review the demo</a><button onClick={() => window.scrollTo(0,0)}>Back to top <ArrowUp size={15}/></button></footer>
      </div>
    </main>
  );
}
