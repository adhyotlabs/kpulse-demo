/** One bar for filtering: filters are pills, and the text box searches or suggests. Type "ana" and pick "EM · Anand Rao",
 *  or press Enter to search the text. Type a field name (Team, EM…) to pick from that field's values.
 *  Several pills on the same field mean "any of these"; different fields must all match. Board: KPulse-Initiatives. */
import { useRef, useState } from "react";

export type Cond = { field: string; op: "is" | "is_not"; value: string };
type Opt = [string, string];
type Sugg = { kind: "value" | "field" | "text"; field: string; value: string; label: string; hint: string };

export default function FilterBar({ conds, setConds, fields, options, left, right }: {
  conds: Cond[]; setConds: (c: Cond[]) => void; fields: [string, string][]; options: Record<string, Opt[]>; left?: React.ReactNode; right?: React.ReactNode;
}) {
  const [text, setText] = useState("");
  const [mode, setMode] = useState<string | null>(null);  // a field chosen first: now pick its value
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const label = (f: string) => fields.find(([k]) => k === f)?.[1] ?? "Text";
  const valueLabel = (c: Cond) => (c.field === "text" ? `“${c.value}”` : options[c.field]?.find(([v]) => v === c.value)?.[1] ?? c.value);

  const t = text.trim().toLowerCase();
  const suggestions: Sugg[] = (() => {
    if (mode) return (options[mode] ?? []).filter(([, l]) => l.toLowerCase().includes(t)).map(([v, l]) => ({ kind: "value", field: mode, value: v, label: l, hint: label(mode) }));
    if (!t) return fields.map(([f, l]) => ({ kind: "field", field: f, value: "", label: l, hint: "filter" }));
    const vals: Sugg[] = fields.flatMap(([f]) => (options[f] ?? []).filter(([, l]) => l.toLowerCase().includes(t)).slice(0, 4)
      .map(([v, l]) => ({ kind: "value" as const, field: f, value: v, label: l, hint: label(f) }))).slice(0, 10);
    const flds: Sugg[] = fields.filter(([, l]) => l.toLowerCase().startsWith(t)).map(([f, l]) => ({ kind: "field" as const, field: f, value: "", label: `${l}…`, hint: "pick a value" }));
    return [...vals, ...flds, { kind: "text", field: "text", value: text.trim(), label: `Search text “${text.trim()}”`, hint: "" }];
  })();

  const add = (c: Cond) => { if (!conds.some((x) => x.field === c.field && x.op === c.op && x.value === c.value)) setConds([...conds, c]); };
  const pick = (s: Sugg) => {
    if (s.kind === "field") { setMode(s.field); setText(""); setHi(0); return; }
    add({ field: s.field, op: "is", value: s.value });
    setText(""); setMode(null); setHi(0);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setHi((hi + 1) % suggestions.length); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHi((hi - 1 + suggestions.length) % suggestions.length); }
    else if (e.key === "Enter") {
      e.preventDefault();
      if (suggestions[hi]) pick(suggestions[hi]);
    } else if (e.key === "Escape") { if (mode) setMode(null); else setOpen(false); }
    else if (e.key === "Backspace" && !text) { if (mode) setMode(null); else if (conds.length) setConds(conds.slice(0, -1)); }
  };

  return (
    <section className="card fbar" aria-label="Filters" onMouseDown={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); input.current?.focus(); } }}>
      {left}
      {left && <span className="vr" />}
      {conds.map((c, i) => (
        <span key={i} className="fpill">
          <b>{label(c.field)}</b>
          <button className="fop" aria-label="Switch between is and is not" title="Click to switch" onClick={() => setConds(conds.map((x, k) => (k === i ? { ...x, op: x.op === "is" ? "is_not" : "is" } : x)))}>
            {c.field === "text" ? (c.op === "is" ? "contains" : "doesn't contain") : c.op === "is" ? "is" : "is not"}</button>
          <span>{valueLabel(c)}</span>
          <button className="chipx" aria-label={`Remove ${label(c.field)} ${valueLabel(c)}`} onClick={() => setConds(conds.filter((_, k) => k !== i))}>×</button>
        </span>
      ))}
      {mode && <span className="fpill" style={{ background: "#fff", border: "1px dashed var(--ink)" }}><b>{label(mode)}</b><span className="k">…</span></span>}
      <span className="fsearch">
        <input ref={input} type="search" role="combobox" aria-expanded={open} aria-controls="fbar-list" aria-autocomplete="list" value={text}
          placeholder={conds.length || mode ? (mode ? `Pick a ${label(mode).toLowerCase()}…` : "Add a filter or search…") : "Search or add a filter…"} aria-label="Search or add a filter"
          onChange={(e) => { setText(e.target.value); setOpen(true); setHi(0); }} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onKeyDown={onKey} />
        {open && suggestions.length > 0 && (
          <div id="fbar-list" role="listbox" className="fmenu fsugg" onMouseDown={(e) => e.preventDefault()}>
            <div className="k" style={{ fontSize: 12, letterSpacing: ".06em", padding: "4px 10px" }}>
              {mode ? `PICK A ${label(mode).toUpperCase()}` : t ? `MATCHES FOR “${text.trim()}”` : "ADD A FILTER"}</div>
            {suggestions.map((s, i) => (
              <button key={i} role="option" aria-selected={i === hi} className={i === hi ? "on" : ""} onMouseEnter={() => setHi(i)} onClick={() => pick(s)}>
                {s.kind === "value" ? <><b>{s.hint}</b> · {s.label}</> : s.kind === "field" ? <b>{s.label}</b> : s.label}
                {s.kind === "field" && <span className="k" style={{ marginLeft: "auto", fontSize: 13 }}>{s.hint}</span>}
              </button>))}
          </div>)}
      </span>
      {right}
    </section>
  );
}
