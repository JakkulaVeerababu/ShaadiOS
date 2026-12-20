// Symmetric cusped arch framing the original winter garden illustration.
const arch = "M39 584 V265 Q39 206 83 181 Q68 130 135 113 Q141 71 206 65 Q258 60 300 21 Q342 60 394 65 Q459 71 465 113 Q532 130 517 181 Q561 206 561 265 V584 Z";

function Pendant({x,y}:{x:number;y:number}){
  return <g transform={`translate(${x} ${y})`} stroke="#ecc47e" strokeWidth="1" fill="none" strokeLinejoin="round">
    <path d="M0 -320V-20M-6 -62L0 -70L6 -62L0 -54Z M-4 -33L0 -40L4 -33L0 -26Z"/>
    <circle cy="-47" r="2" fill="#ecc47e"/>
    <path d="M0 -22C0 -16 -10 -15 -10 -9H10C10 -15 0 -16 0 -22ZM-11 -6L-8 14H8L11 -6Z M-9 17H9Q5 20 0 24Q-5 20 -9 17ZM0 24V33"/>
    <path d="M-4 -6L-3 14M4 -6L3 14"/>
    <ellipse className="lit-wick" cy="5" rx="3.1" ry="7.2" fill="#ffdc92" stroke="none"/>
    <circle cy="35" r="1.4" fill="#ecc47e"/>
  </g>;
}

export function Palace() {
  return <svg className="palace" viewBox="0 0 600 616" role="img" aria-label="A palace garden set for a winter wedding, with flowers, lights and candlelit tables.">
    <defs>
      <clipPath id="palace-door"><path d={arch}/></clipPath>
      <linearGradient id="arch-gold" x1="0" y1="0" x2=".9" y2="1">
        <stop stopColor="#b58444"/><stop offset=".4" stopColor="#ffe2a2"/><stop offset="1" stopColor="#b98a54"/>
      </linearGradient>
      <linearGradient id="art-shadow" x2="0" y2="1"><stop offset=".75" stopColor="#081d1b" stopOpacity="0"/><stop offset="1" stopColor="#091f1c" stopOpacity=".82"/></linearGradient>
    </defs>
    <g fill="none" stroke="url(#arch-gold)" strokeLinejoin="round">
      <path d={arch} transform="translate(-14 -10) scale(1.047 1.032)" strokeWidth="1"/>
      <path d={arch} transform="translate(-10 -7) scale(1.033 1.022)" strokeWidth="1.5" strokeDasharray="1 5" strokeLinecap="round"/>
      <path d={arch} transform="translate(-5 -3) scale(1.017 1.01)" strokeWidth="2"/>
    </g>
    <g clipPath="url(#palace-door)">
      <image href={import.meta.env.BASE_URL+"garden.webp"} width="522" height="570" x="39" y="15" preserveAspectRatio="xMidYMid slice"/>
      <rect width="600" height="584" fill="url(#art-shadow)"/>
      {[[138,160],[182,131],[385,186],[290,252],[325,282],[490,195],[224,295],[301,368],[394,366],[87,318],[137,421],[388,482],[245,460],[438,407]].map(([x,y],i)=>
        <circle key={i} className="palace-spark" cx={x} cy={y} fill="#fff9c6" r={i%3===0?2.4:1.6} style={{animationDelay:(-i*.74)+"s"}}/>)}
    </g>
    <path d={arch} fill="none" stroke="#ffdda2" strokeWidth="1.2"/>
    <Pendant x={52} y={110}/><Pendant x={548} y={110}/>
    <Pendant x={103} y={42}/><Pendant x={497} y={42}/>
    <path stroke="#d4a95f" fill="#ffe5b5" d="M300 0Q301 10 308 10Q301 11 300 19Q299 11 292 10Q299 10 300 0Z"/>
  </svg>;
}

export function Rosette({className=""}:{className?:string}) {
  return <svg viewBox="-150 -150 300 300" className={className} fill="none" stroke="currentColor" strokeWidth=".7" aria-hidden="true">
    {[24,46,52,83,108,114,138].map(r=><circle key={r} r={r} strokeDasharray={r===108?"1 3":undefined}/>)}
    {Array.from({length:24},(_,i)=><g key={i} transform={`rotate(${i*15})`}>
      <path d="M0 -25Q-8 -36 0 -46Q8 -36 0 -25ZM0 -52Q-17 -70 0 -102Q17 -70 0 -52Z M0 -62Q-9 -76 0 -89Q9 -76 0 -62ZM0 -114Q-22 -126 0 -149Q22 -126 0 -114Z"/>
      <circle cy="-128" r="3"/><circle cy="-55" r="1"/>
    </g>)}
  </svg>;
}
