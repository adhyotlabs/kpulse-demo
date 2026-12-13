/** The list beside a widget: one line per item in columns, with a search box over them. */
import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icons";

export type Col<T> = { head: string; width: string; cell: (t: T) => React.ReactNode; tip?: (t: T) => string };

export function ListPanel<T>({ title, sub, rows, cols, find, onClose, fixed, side, inline }: {
  title: string; sub?: string; rows: T[]; cols: Col<T>[]; find: (t: T) => string; onClose: () => void; fixed?: boolean; side?: boolean; inline?: boolean }) {
  const [q, setQ] = useState("");
  const el = useRef<HTMLElement>(null);
  useEffect(() => setQ(""), [title]);
  useEffect(() => { if (inline) el.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [inline, title]);  // an embedded list opens in view
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = rows.filter((t) => { const text = find(t).toLowerCase(); return words.every((w) => text.includes(w)); });
  const grid = { gridTemplateColumns: cols.map((c) => c.width).join(" ") };
  return (
    <aside ref={el} className={"mpanel" + (fixed ? " fixed" : "") + (side ? " beside" : "") + (inline ? " inline" : "")} aria-label="List">
      <div className="pscroll">
        <div className="row" style={{ flexWrap: "nowrap", marginBottom: 4 }}><h3 style={{ margin: 0, fontSize: 16 }}>{title}</h3>
          <button className="btn iconb" style={{ marginLeft: "auto" }} onClick={onClose} aria-label="Close" title="Close (Esc)"><Icon name="Close" size={18} /></button></div>
        {sub && <div className="k" style={{ marginBottom: 6, fontSize: 13 }}>{sub}</div>}
        <input className="lfind" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search this list…" aria-label="Search this list" />
        {shown.map((t, i) => <div key={i} className="lrow" style={grid}>{cols.map((c) => <span key={c.head} title={c.tip?.(t) ?? c.head}>{c.cell(t)}</span>)}</div>)}
        {shown.length === 0 && <div className="k" style={{ padding: "10px 0" }}>Nothing matches.</div>}
      </div>
    </aside>
  );
}
