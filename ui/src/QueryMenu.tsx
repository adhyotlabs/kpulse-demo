/** Saved queries: one list per person, shared by Initiatives and Dashboards. The default query (current quarter) is built in. */
import { useState } from "react";
import { del, post } from "./api";
import type { Cond } from "./FilterBar";
import { DEFAULT } from "./filters";
import { useApi } from "./useApi";

export type Saved = { id: number; name: string; conditions: Cond[] };

export function useQueryState(onChange?: () => void, base: Cond[] = DEFAULT) {
  const saved = useApi<Saved[]>("/api/queries");
  const [conds, setConds] = useState<Cond[]>(base);
  const [active, setActive] = useState<number | "default">("default");
  const [err, setErr] = useState("");
  const pick = (id: number | "default") => {
    setActive(id);
    setConds(id === "default" ? base : saved.data?.find((q) => q.id === id)?.conditions ?? base);
    onChange?.();
  };
  const save = async () => {
    const current = saved.data?.find((q) => q.id === active);
    const n = window.prompt("Name this query", current?.name ?? "")?.trim();
    if (!n) return;
    setErr("");
    try { const q = await post<Saved>("/api/queries", { name: n, conditions: conds }); saved.reload(); setActive(q.id); }
    catch (e: any) { setErr("Couldn't save the query: " + (e?.message ?? e)); }
  };
  const remove = async (q: Saved) => {
    if (!window.confirm(`Delete the query "${q.name}"?`)) return;
    try { await del(`/api/queries/${q.id}`); saved.reload(); if (active === q.id) pick("default"); } catch (e: any) { setErr("Couldn't delete: " + (e?.message ?? e)); }
  };
  return { saved, conds, setConds, active, pick, save, remove, err, clear: () => pick("default") };
}

export function QueryMenu({ q }: { q: ReturnType<typeof useQueryState> }) {
  const [open, setOpen] = useState(false);
  const name = q.active === "default" ? "Default query" : q.saved.data?.find((x) => x.id === q.active)?.name;
  return (
    <span className="qmenu">
      <button className="btn" style={{ minHeight: 34, fontWeight: 600, fontSize: 14 }} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="k" style={{ fontSize: 12, letterSpacing: ".06em", marginRight: 8 }}>QUERY</span>{name} ▾</button>
      {open && (
        <div role="menu" className="fmenu" style={{ width: 260 }}>
          <button role="menuitemradio" aria-checked={q.active === "default"} onClick={() => { q.pick("default"); setOpen(false); }}>{q.active === "default" ? "✓ " : ""}Default query</button>
          {(q.saved.data ?? []).map((x) => (
            <div key={x.id} className="qrow">
              <button role="menuitemradio" aria-checked={q.active === x.id} style={{ flex: 1 }} onClick={() => { q.pick(x.id); setOpen(false); }}>{q.active === x.id ? "✓ " : ""}{x.name}</button>
              <button className="qdel" aria-label={`Delete query ${x.name}`} title="Delete this query" onClick={() => q.remove(x)}>×</button>
            </div>))}
          <div style={{ borderTop: "1px solid var(--line)", margin: "6px 0" }} />
          <button role="menuitem" style={{ fontWeight: 600 }} onClick={() => { setOpen(false); q.save(); }}>+ Save current query…</button>
        </div>)}
    </span>
  );
}
