/** First-visit landing: what ShaadiOS does, in one screen, then straight into the demo wedding. */
export function Landing({ onOpen }: { onOpen: (to: "plan" | "usher") => void }) {
  const T = [
    { id: "T01", x: 90, note: "Dadi + 4 cousins · 4 free", warm: true },
    { id: "T02", x: 250, note: "6 settled + 2 friends · 2 free", warm: true },
    { id: "T03", x: 410, note: "8 settled · 2 free", warm: false },
  ];
  const seat = (cx: number, i: number, n: number) => {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    return [cx + Math.cos(a) * 46, 110 + Math.sin(a) * 46];
  };
  const fill = (t: number, i: number) => {
    if (t === 0) return i < 2 ? "lock" : i < 6 ? "cousin" : "free";
    if (t === 1) return i < 6 ? "lock" : i < 8 ? "friend" : "free";
    return i < 8 ? "lock" : "free";
  };
  return (
    <main id="main" className="landing">
      <section className="land-hero">
        <div className="monogram big" aria-hidden="true">S</div>
        <span className="kicker">AWS × WeMakeDevs Winter Hacks 2026 · fictional demo</span>
        <h1>Repair a wedding seating plan after a late RSVP</h1>
        <p className="land-tag">Every guest matters. Every seat counts. Every change handled.</p>
        <p className="land-lede">
          A family of eight confirms late. There are eight free places, spread over three tables, and only one table is
          warm with a wheelchair place. ShaadiOS finds the fewest seated guests who must move, explains why, and lets the
          organiser approve. Promises already made stay kept.
        </p>
        <div className="row-actions center">
          <button type="button" className="btn btn-primary btn-lg" onClick={() => onOpen("plan")}>Open the demo wedding</button>
          <button type="button" className="btn btn-secondary btn-lg" onClick={() => onOpen("usher")}>See the usher sheet</button>
        </div>
      </section>

      <section className="card land-story" aria-label="The example in one picture">
        <svg viewBox="-50 0 550 230" role="img" aria-label="Two friends move from T02 to T03, four cousins from T01 to T02, and the family of eight sits at T01 with Dadi.">
          <defs>
            <marker id="la" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" className="la-head" />
            </marker>
          </defs>
          {T.map((t, ti) => (
            <g key={t.id}>
              {t.warm && <circle cx={t.x} cy={110} r={66} className="la-halo" />}
              <circle cx={t.x} cy={110} r={30} className="la-table" />
              <text x={t.x} y={114} textAnchor="middle" className="la-id">{t.id}</text>
              {Array.from({ length: 10 }, (_, i) => {
                const [x, y] = seat(t.x, i, 10);
                return <circle key={i} cx={x} cy={y} r={6.5} className={`la-seat ${fill(ti, i)}`} />;
              })}
              <text x={t.x} y={196} textAnchor="middle" className="la-note">{t.note}</text>
            </g>
          ))}
          <path d="M276,62 Q330,14 384,62" className="la-move m1" markerEnd="url(#la)" />
          <path d="M116,62 Q170,14 224,62" className="la-move m2" markerEnd="url(#la)" />
          <circle cx={330} cy={30} r={11} className="la-num n1" /><text x={330} y={34} textAnchor="middle" className="la-numt n1">1</text>
          <circle cx={170} cy={30} r={11} className="la-num n2" /><text x={170} y={34} textAnchor="middle" className="la-numt n2">2</text>
          <text x={-28} y={80} textAnchor="middle" className="la-note">Family of 8</text>
          <path d="M-28,92 Q-24,118 30,112" className="la-move arrive m3" markerEnd="url(#la)" />
          <circle cx={-20} cy={124} r={11} className="la-num n3 arrive" /><text x={-20} y={128} textAnchor="middle" className="la-numt n3">3</text>
        </svg>
        <ol className="land-steps">
          <li><strong>Two friends</strong> move from T02 to T03.</li>
          <li><strong>Four cousins</strong> move together from T01 to T02.</li>
          <li><strong>The family of eight</strong> sits at T01 with Dadi.</li>
        </ol>
        <p className="land-result"><strong>6</strong> seated guests move, <strong>386</strong> keep their table. The solver proves no plan moves fewer.</p>
      </section>

      <section className="land-pillars" aria-label="What makes it different">
        <article className="card">
          <span className="pill-icon" aria-hidden="true">≤</span>
          <h2>Fewest moves, proven</h2>
          <p>Google OR-Tools CP-SAT places whole parties at tables, minimises how many seated guests move, then improves warmth wishes without adding a move.</p>
        </article>
        <article className="card">
          <span className="pill-icon" aria-hidden="true">?</span>
          <h2>Explains every decision</h2>
          <p>Each move has a reason. When no plan works, it says why and offers only options it has already tested on a copy, like seating cousins in pairs with their consent.</p>
        </article>
        <article className="card">
          <span className="pill-icon" aria-hidden="true">⇄</span>
          <h2>Safe with two organisers</h2>
          <p>AWS SAM runs the Lambda handler and DynamoDB keeps a revision number. An approval based on an older revision is refused with HTTP 409, so a colleague’s change survives.</p>
        </article>
      </section>

      <p className="land-foot muted">
        Fictional guests only · runs locally on AWS SAM CLI and DynamoDB Local · the organiser makes the final decision
      </p>
    </main>
  );
}
