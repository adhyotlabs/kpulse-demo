import { useState } from "react";
import { teamName } from "./format";

export type AutoGroups = Record<"type" | "category" | "initiative" | "team", { k: string; total: number; passed: number; failed: number; skipped: number }[]>;
type Layer = { type: string; count: number; passed: number; failed: number };
const GREEN = "#2E7D5B", RED = "#B42318", AMBER = "#D9A400";
// top to bottom: the flakiest, most expensive tests are few; the cheap ones are the wide base
const SHADE: Record<string, string> = { llm: "#DDD9FA", ui: "#C7C2F5", api: "#9C95EC", db: "#6E66DE", unit: "#4F46E5" };
const BY: [keyof AutoGroups, string][] = [["type", "Type"], ["category", "Category"], ["initiative", "Initiative"], ["team", "Team"]];
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const label = (by: keyof AutoGroups, k: string) => by === "team" ? teamName(k) : by === "type" && k.length <= 3 && k !== "llm" ? k.toUpperCase() : by === "type" && k === "llm" ? "LLM" : cap(k.replace(/-/g, " "));
const tone = (p: number) => (p >= 95 ? GREEN : p >= 85 ? AMBER : RED);

/** A true pyramid (triangle cut into bands, labels beside it) and a group-by table with the pass / fail breakup. */
export default function ExecAutomation({ pyramid, groups }: { pyramid: Layer[]; groups: AutoGroups }) {
  const [by, setBy] = useState<keyof AutoGroups>("type");
  const n = pyramid.length, H = 62;
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(250px, 0.9fr) 1.6fr", gap: 28, alignItems: "start" }}>
      <div role="img" aria-label={`Test pyramid: ${pyramid.map((p) => `${p.count} ${p.type}`).join(", ")}`}>
        <div className="k" style={{ fontWeight: 600, fontSize: 12, marginBottom: 6 }}>Test pyramid, by type</div>
        {pyramid.map((p, i) => {
          const top = (50 * i) / n, bot = (50 * (i + 1)) / n, pass = p.count ? Math.round((100 * p.passed) / p.count) : 0;
          return (
            <div key={p.type} style={{ display: "flex", alignItems: "center", gap: 10, height: H }}>
              <div style={{ width: 130, height: H - 2, flex: "none", background: SHADE[p.type], clipPath: `polygon(${50 - top}% 0, ${50 + top}% 0, ${50 + bot}% 100%, ${50 - bot}% 100%)` }} />
              <div style={{ fontSize: 13, lineHeight: 1.25 }}><b>{label("type", p.type)}</b> <span style={{ fontSize: 16, fontWeight: 700 }}>{p.count}</span>
                <div className="k" style={{ fontSize: 11 }}><span style={{ color: tone(pass), fontWeight: 600 }}>{pass}% pass</span> · {p.failed} failed</div></div>
            </div>);
        })}
      </div>
      <div>
        <div className="row" style={{ gap: 6, marginBottom: 6, flexWrap: "nowrap" }}>
          <span className="k" style={{ fontSize: 12, fontWeight: 600 }}>By</span>
          {BY.map(([k, l]) => <button key={k} aria-pressed={by === k} onClick={() => setBy(k)} style={{ border: "1px solid var(--line)", borderRadius: 999, font: "inherit", fontSize: 12, padding: "2px 10px", cursor: "pointer", background: by === k ? "#4F46E5" : "#fff", color: by === k ? "#fff" : "inherit" }}>{l}</button>)}
        </div>
        <table className="itable" style={{ width: "100%" }}>
          <thead><tr><th style={{ textAlign: "left" }}>{BY.find(([k]) => k === by)![1]}</th>{["Tests", "Passed", "Failed", "Pass %"].map((h) => <th key={h} style={{ textAlign: "right" }}>{h}</th>)}</tr></thead>
          <tbody>{groups[by].map((r) => {
            const pass = r.total ? Math.round((100 * r.passed) / r.total) : 0;
            return (
              <tr key={r.k}><td>{label(by, r.k)}</td><td style={{ textAlign: "right" }}>{r.total}</td><td style={{ textAlign: "right", color: GREEN }}>{r.passed}</td>
                <td style={{ textAlign: "right", color: r.failed ? RED : undefined }}>{r.failed || "–"}</td><td style={{ textAlign: "right" }}><b style={{ color: tone(pass) }}>{pass}%</b></td></tr>);
          })}</tbody>
        </table>
      </div>
    </div>
  );
}
