import { useState, type ReactNode } from "react";
import { teamName } from "./format";
import { Ic } from "./GroupIcons";

export type AutoGroups = Record<"type" | "category" | "initiative" | "team", { k: string; total: number; passed: number; failed: number; skipped: number }[]>;
type Layer = { type: string; count: number; passed: number; failed: number };
const GREEN = "#2E7D5B", RED = "#B42318", AMBER = "#D9A400";
// top to bottom: the flakiest, most expensive tests are few; the cheap ones are the wide base
const SHADE: Record<string, [string, string]> = { llm: ["#E9E6FC", "#D3CEF8"], ui: ["#D3CEF8", "#B5AEF1"], api: ["#A9A2EE", "#8A82E6"], db: ["#7B72E0", "#5F56D6"], unit: ["#5B52DA", "#4338CA"] };
const SIDE: Record<string, string> = { llm: "#B9B2F0", ui: "#988FE6", api: "#6C63D8", db: "#4B41C4", unit: "#352DA0" };
// one icon per type, drawn on a 24-unit grid
const ICON: Record<string, ReactNode> = {
  llm: <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 15l.7 1.8L21.5 17.5l-1.8.7L19 20l-.7-1.8-1.8-.7 1.8-.7z" />,
  ui: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 9h18M7 6.5h.01M10 6.5h.01" /></>,
  api: <path d="M8 3H6a2 2 0 0 0-2 2v4a2 2 0 0 1-2 2 2 2 0 0 1 2 2v4a2 2 0 0 0 2 2h2M16 3h2a2 2 0 0 1 2 2v4a2 2 0 0 0 2 2 2 2 0 0 0-2 2v4a2 2 0 0 1-2 2h-2" />,
  db: <><ellipse cx="12" cy="6" rx="8" ry="3" /><path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" /></>,
  unit: <path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3M7.5 15h9" />,
};
const BY: [keyof AutoGroups, string][] = [["type", "Type"], ["category", "Category"], ["initiative", "Initiative"], ["team", "Team"]];
const ICON_OF: Record<string, string> = { type: "type", category: "category", initiative: "target", team: "team" };
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const label = (by: keyof AutoGroups, k: string) => by === "team" ? teamName(k) : by === "type" && k.length <= 3 && k !== "llm" ? k.toUpperCase() : by === "type" && k === "llm" ? "LLM" : cap(k.replace(/-/g, " "));
const tone = (p: number) => (p >= 95 ? GREEN : p >= 85 ? AMBER : RED);

/** A true pyramid (triangle cut into bands, labels beside it) and a group-by table with the pass / fail breakup. */
export default function ExecAutomation({ pyramid, groups }: { pyramid: Layer[]; groups: AutoGroups }) {
  const [by, setBy] = useState<keyof AutoGroups>("type");
  const n = pyramid.length, H = 62, W = 270;
  const A = [128, 6], B = [8, H * n - 8], C = [214, H * n - 8], D = [262, H * n - 40];  // apex, front-left, front-right and right-back corners: a pyramid seen from a corner
  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 28, alignItems: "start" }}>
      <div>
        <div className="row" style={{ marginBottom: 8, flexWrap: "nowrap" }}>
          <span className="k" style={{ fontSize: 12, fontWeight: 600 }}>Tests by {BY.find(([k]) => k === by)![1].toLowerCase()}</span>
          <span className="seg" role="group" aria-label="Group tests by">
            {BY.map(([k, l]) => <button key={k} aria-pressed={by === k} aria-label={l} title={l} onClick={() => setBy(k)}><Ic n={ICON_OF[k]} /></button>)}
          </span>
        </div>
        <table className="itable" style={{ width: "100%" }}>
          <thead><tr><th style={{ textAlign: "left" }}>{BY.find(([k]) => k === by)![1]}</th><th style={{ textAlign: "left", width: "30%" }}>Tests</th>{["Passed", "Failed"].map((h) => <th key={h} style={{ textAlign: "right" }}>{h}</th>)}<th style={{ textAlign: "left", width: "26%" }}>Pass rate</th></tr></thead>
          <tbody>{groups[by].map((r) => {
            const pass = r.total ? Math.round((100 * r.passed) / r.total) : 0, max = Math.max(1, ...groups[by].map((g) => g.total));
            return (
              <tr key={r.k}><td>{label(by, r.k)}</td>
                <td><div style={{ display: "flex", alignItems: "center", gap: 8 }}><span className="wbar" style={{ flex: 1, height: 8 }}><span className="wfill" style={{ width: `${(100 * r.total) / max}%`, background: "#4F46E5" }} /></span><b style={{ minWidth: 30, textAlign: "right" }}>{r.total}</b></div></td>
                <td style={{ textAlign: "right", color: GREEN }}>{r.passed}</td><td style={{ textAlign: "right", color: r.failed ? RED : undefined }}>{r.failed || "–"}</td>
                <td><div style={{ display: "flex", alignItems: "center", gap: 8 }} title={`${r.passed} passed, ${r.failed} failed, ${r.skipped} skipped`}>
                  <span style={{ flex: 1, height: 8, borderRadius: 4, overflow: "hidden", display: "flex", background: "#EDE8E0" }}>
                    <span style={{ flex: r.passed, background: GREEN }} /><span style={{ flex: r.failed, background: RED }} /><span style={{ flex: r.skipped, background: "#CFC8BC" }} /></span>
                  <b style={{ color: tone(pass), minWidth: 34, textAlign: "right" }}>{pass}%</b></div></td></tr>);
          })}</tbody>
        </table>
      </div>
      <div role="img" aria-label={`Test pyramid: ${pyramid.map((p) => `${p.count} ${p.type}`).join(", ")}`}>
        <div className="k" style={{ fontWeight: 600, fontSize: 12, marginBottom: 6 }}>Test pyramid, by type</div>
        <div style={{ display: "flex", alignItems: "flex-start" }}>
          <svg width={W} height={H * n} viewBox={`0 0 ${W} ${H * n}`} style={{ flex: "none", overflow: "visible" }}>
            <ellipse cx={W / 2 + 10} cy={H * n - 4} rx={W / 2 - 4} ry={7} fill="rgba(60,50,120,.14)" />
            {pyramid.map((p, i) => {
              const t0 = i / n, t1 = (i + 1) / n, at = (to: number[], t: number) => [A[0] + t * (to[0] - A[0]), A[1] + t * (to[1] - A[1])];
              const [p0, q0, p1, q1, r0, r1] = [at(B, t0), at(C, t0), at(B, t1), at(C, t1), at(D, t0), at(D, t1)];
              const front = [p0, q0, q1, p1].map((x) => x.join(",")).join(" "), side = [q0, r0, r1, q1].map((x) => x.join(",")).join(" ");
              const cx = (p0[0] + q0[0] + p1[0] + q1[0]) / 4, cy = (p0[1] + q0[1] + p1[1] + q1[1]) / 4, w = q1[0] - p1[0], sz = Math.min(26, w * 0.34);
              return (
                <g key={p.type}>
                  <defs><linearGradient id={`g-${p.type}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={SHADE[p.type][0]} /><stop offset="1" stopColor={SHADE[p.type][1]} /></linearGradient></defs>
                  <polygon points={front} fill={`url(#g-${p.type})`} stroke="#fff" strokeWidth={2} strokeLinejoin="round" />
                  <polygon points={side} fill={SIDE[p.type]} stroke="#fff" strokeWidth={2} strokeLinejoin="round" />
                  <g transform={`translate(${cx - sz / 2} ${cy - sz / 2 + 2}) scale(${sz / 24})`} fill="none" stroke={p.type === "llm" || p.type === "ui" ? "#3B33A8" : "#fff"} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><title>{label("type", p.type)}</title>{ICON[p.type]}</g>
                </g>);
            })}
          </svg>
          <div style={{ flex: 1, minWidth: 0 }}>
            {pyramid.map((p) => {
              const pass = p.count ? Math.round((100 * p.passed) / p.count) : 0;
              return (
                <div key={p.type} style={{ display: "flex", alignItems: "center", height: H }}>
                  <div style={{ flex: 1, minWidth: 8, borderTop: "1px dashed #CFC8BC", margin: "0 8px" }} />
                  <div style={{ width: 118, flex: "none", fontSize: 13, lineHeight: 1.25 }}><b style={{ fontSize: 15 }}>{label("type", p.type)}</b> <span style={{ fontWeight: 700 }}>{p.count}</span>
                    <div className="k" style={{ fontSize: 11 }}><span style={{ color: tone(pass), fontWeight: 600 }}>{pass}% pass</span> · {p.failed} failed</div></div>
                </div>);
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
