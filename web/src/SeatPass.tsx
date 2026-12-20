import { useLayoutEffect, useRef, useState } from "react";
import { ArrowRight, Printer, X } from "lucide-react";
import type { Table } from "./types";
import "./SeatPass.css";

const languages = {
  en: { label: "English", welcome: "Welcome", table: "Your table", id: "Guest ID",
    row: "Row", position: "Table from left", entry: "Entry", stage: "Mandap",
    help: "Ask an usher for directions.", revision: "Revision" },
  hi: { label: "हिन्दी", welcome: "स्वागत है", table: "आपकी मेज़", id: "अतिथि आईडी",
    row: "पंक्ति", position: "बाएँ से मेज़", entry: "प्रवेश", stage: "मंडप",
    help: "रास्ता जानने के लिए सहायक से पूछें।", revision: "संस्करण" },
  te: { label: "తెలుగు", welcome: "స్వాగతం", table: "మీ టేబుల్", id: "అతిథి ఐడీ",
    row: "వరుస", position: "ఎడమ నుంచి టేబుల్", entry: "ప్రవేశం", stage: "మండపం",
    help: "దారి కోసం సహాయకుడిని అడగండి.", revision: "సంచిక" },
};
type Language = keyof typeof languages;
type Point = Pick<Table, "id" | "x" | "y">;
type Details = { name: string; guestId: string; wedding: string; revision: number; table: Point; tables: Point[] };
type Controls = { checking: boolean; onClose: () => void; onPrint: () => void };

function Sprig() {
  return <svg className="pass-sprig" viewBox="0 0 136 36" aria-hidden>
    {["", "translate(136 0) scale(-1 1)"].map(transform =>
      <g key={transform} transform={transform} fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round">
        <path d="M4 13Q26 32 65 23M37 25Q27 22 25 11Q35 14 37 25ZM51 25Q45 24 41 16Q50 16 51 25ZM15 20Q11 25 5 23Q10 19 15 20ZM29 24Q23 32 15 29Q22 22 29 24Z"/>
        <path d="M68 26Q53 22 54 10Q65 13 68 26ZM68 26Q60 14 68 3" />
        <circle cx="21" cy="12" r="1.6" fill="currentColor"/>
      </g>)}
  </svg>;
}

// Compress empty rows and columns, preserving the venue's orientation and table order.
// Use actual table ranks within a row, even when an imported map has gaps.
function PassCard({ name, guestId, wedding, revision, table, tables, lang }: Details & {lang: Language}) {
  const t = languages[lang];
  const indices = (axis:"x"|"y") => [...new Set(tables.map(p=>p[axis]))].sort((a,b)=>a-b);
  const rows = indices("y"), cols = indices("x");
  const row = rows.indexOf(table.y) + 1;
  const position = tables.filter(p => p.y === table.y && p.x <= table.x).length;
  const width=360, height=206;
  const dx = Math.min(70, width / cols.length), dy = Math.min(60, height / rows.length);
  const cx = (p: Point) => width/2 + (cols.indexOf(p.x) - (cols.length-1)/2) * dx;
  const cy = (p: Point) => height/2 + (rows.indexOf(p.y) - (rows.length-1)/2) * dy;
  const r = Math.min(dx, dy) * 0.25;
  const marker = Math.max(6, r);
  return <article className="pass-card" lang={lang}>
    <section className="pass-name">
      <Sprig/>
      <p className="pass-caption">{t.welcome}</p>
      <h2 dir="auto">{name}</h2>
      <p className="pass-id">{t.id} · <bdi>{guestId}</bdi></p>
      <div className="pass-divider" aria-hidden><span/></div>
      <p className="pass-caption">{t.table}</p>
      <strong className={table.id.length > 5 ? "pass-table long" : "pass-table"}><bdi>{table.id}</bdi></strong>
    </section>
    <section className="pass-locator">
      <p className="pass-wedding" dir="auto">{wedding}</p>
      <div className="pass-map" role="img" aria-label={[t.table+" "+table.id, t.row+" "+row, t.position+" "+position].join(", ")}>
        <span className="pass-entry">{t.entry}<ArrowRight size={16} aria-hidden/></span>
        <svg viewBox="-12 -12 384 230" aria-hidden>
          <rect x="0" y={cy(table)-dy/2} width={width} height={dy} rx={Math.min(10,dy/2)} fill="#ebdec2" opacity=".6"/>
          {tables.filter(p=>p.id!==table.id).map(p=>
            <circle key={p.id} cx={cx(p)} cy={cy(p)} r={r} fill="#fdfaf1" stroke="#998368" strokeWidth="1.3" />)}
          <g transform={"translate("+cx(table)+" "+cy(table)+")"}>
            <circle r={marker+5} fill="#ffedb5" stroke="#976327" strokeWidth="1.5"/>
            <circle r={marker+1} fill="#103b35"/>
            <path d="M0 -6Q1 -1 5 0Q1 1 0 6Q-1 1 -5 0Q-1 -1 0 -6" fill="#ffe4a0"/>
          </g>
        </svg>
        <span className="pass-stage">{t.stage}</span>
      </div>
      <dl className="pass-coordinates">
        <div><dt>{t.row}</dt><dd>{row}</dd></div>
        <div><dt>{t.position}</dt><dd>{position}</dd></div>
      </dl>
      <p className="pass-note">{t.help}</p>
      <small>ShaadiOS · {t.revision} {revision}</small>
    </section>
  </article>;
}

export function SeatPass({onClose, onPrint, checking, ...details}: Details & Controls) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [lang,setLang]=useState<Language>("en");
  useLayoutEffect(()=>{
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return <>
    <dialog className="seat-pass" ref={dialog} aria-label="Seat pass"
      onCancel={e=>{ e.preventDefault(); e.stopPropagation(); onClose(); }}
      onKeyDown={e=>e.stopPropagation()}>
      <div className="pass-toolbar">
        <div role="group" aria-label="Language">
          {(Object.keys(languages) as Language[]).map(l =>
            <button type="button" key={l} lang={l} aria-pressed={lang===l} onClick={()=>setLang(l)}>
              {languages[l].label}
            </button>)}
        </div>
        <button type="button" disabled={checking} aria-label="Print seat pass" onClick={onPrint}>
          <Printer size={18} aria-hidden/><span>Print</span>
        </button>
        <button type="button" aria-label="Close seat pass" onClick={onClose}><X size={20} aria-hidden/></button>
      </div>
      <PassCard {...details} lang={lang}/>
    </dialog>
    {/* The arrival desk hides every other body child in print, including both dialogs. */}
    <section className="arrival-invites pass-sheet" aria-label="Printable seat pass">
      <PassCard {...details} lang={lang}/>
    </section>
  </>;
}
