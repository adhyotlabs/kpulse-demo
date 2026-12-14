import { useState, type ReactNode } from "react";
import { teamName } from "./format";
import { Ic } from "./GroupIcons";
import { usePeople } from "./usePeople";
import { COLORS, Glyph, PATHS, TYPE_LABEL, hasGlyph } from "./Glyphs";

export type Monthly = { months: string[]; smoke: number[]; regression: number[] };
type GroupRows = { k: string; total: number; passed: number; failed: number; skipped: number }[];
export type AutoGroups = Record<"type" | "category" | "initiative" | "team", GroupRows> & { owner?: GroupRows };
type Layer = { type: string; count: number; passed: number; failed: number };
const GREEN = "#2E7D5B", RED = "#B42318", AMBER = "#D9A400";
const COLOR = COLORS;  // one colour per type, shared with every other place the type is shown
const mix = (hex: string, to: number, amt: number) => "#" + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - amt) + to * amt).toString(16).padStart(2, "0")).join("");
const light = (c: string) => mix(c, 255, 0.22), dark = (c: string) => mix(c, 0, 0.3);
const BY: [keyof AutoGroups, string][] = [["owner", "Team member"], ["type", "Type"], ["category", "Category"], ["initiative", "Initiative"], ["team", "Team"]];
const ICON_OF: Record<string, string> = { month: "time", type: "type", category: "category", initiative: "target", team: "team", owner: "person" };
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const label = (by: keyof AutoGroups, k: string, who?: (u: string) => string) => by === "owner" ? (who ? who(k) : k) : by === "team" ? teamName(k) : by === "type" && k in TYPE_LABEL ? TYPE_LABEL[k] : cap(k.replace(/-/g, " "));
const tone = (p: number) => (p >= 95 ? GREEN : p >= 85 ? AMBER : RED);

/** Cumulative tests automated per month as one stacked area chart (Regression underneath, Smoke on top); hover a month for the breakup. */
function Trend({ m }: { m: Monthly }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 400, H = 190, L = 34, R = 10, T = 10, B = 22, n = m.months.length;
  const lab = (s: string) => new Date(`${s}-01T00:00:00`).toLocaleString("en", { month: "short" });
  const tot = m.months.map((_, i) => m.regression[i] + m.smoke[i]), top = Math.ceil(Math.max(...tot) / 100) * 100 || 1;
  const x = (i: number) => L + ((W - L - R) * i) / (n - 1), y = (v: number) => T + (H - T - B) * (1 - v / top);
  const line = (vs: number[]) => vs.map((v, i) => `${x(i)},${y(v)}`).join(" ");
  const area = (hi: number[], lo: number[]) => `${line(hi)} ${[...lo.keys()].reverse().map((i) => `${x(i)},${y(lo[i])}`).join(" ")}`;
  const zero = m.months.map(() => 0);
  const h = hover;
  return (
    <div style={{ position: "relative" }}>
      <div className="row" style={{ gap: 14, fontSize: 12, marginBottom: 2 }}>
        <span><i style={{ display: "inline-block", width: 10, height: 10, borderRadius: 2, background: COLORS.regression, marginRight: 5 }} />Regression</span>
        <span><i style={{ display: "inline-block", width: 10, height: 10, borderRadius: 2, background: COLORS.smoke, marginRight: 5 }} />Smoke</span>
        <span className="k" style={{ marginLeft: "auto" }}>{tot[0]} → <b style={{ color: "var(--ink)" }}>{tot[n - 1]}</b> tests</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`Tests automated, cumulative, by month: ${m.months.map((s, i) => `${lab(s)} ${m.smoke[i]} smoke, ${m.regression[i]} regression`).join("; ")}`} onMouseLeave={() => setHover(null)}>
        {[0, 0.5, 1].map((f) => <g key={f}><line x1={L} x2={W - R} y1={y(top * f)} y2={y(top * f)} stroke="#EAE4DC" /><text x={L - 5} y={y(top * f) + 3} fontSize="10" textAnchor="end" fill="#8A8178">{Math.round(top * f)}</text></g>)}
        <polygon points={area(m.regression, zero)} fill={COLORS.regression} fillOpacity="0.28" />
        <polyline points={line(m.regression)} fill="none" stroke={COLORS.regression} strokeWidth="2" strokeLinejoin="round" />
        <polygon points={area(tot, m.regression)} fill={COLORS.smoke} fillOpacity="0.45" />
        <polyline points={line(tot)} fill="none" stroke={COLORS.smoke} strokeWidth="2" strokeLinejoin="round" />
        {h != null && <line x1={x(h)} x2={x(h)} y1={T} y2={H - B} stroke="#8A8178" strokeDasharray="3 3" />}
        {m.months.map((s, i) => <g key={s}>
          <circle cx={x(i)} cy={y(m.regression[i])} r={h === i ? 4.5 : 3} fill={COLORS.regression} /><circle cx={x(i)} cy={y(tot[i])} r={h === i ? 4.5 : 3} fill={COLORS.smoke} />
          <text x={x(i)} y={H - 6} fontSize="10" textAnchor="middle" fill="#8A8178">{lab(s)}</text>
          <rect x={x(i) - (W - L - R) / (n - 1) / 2} y={T} width={(W - L - R) / (n - 1)} height={H - T - B} fill="transparent" tabIndex={0} aria-label={`${lab(s)}: ${m.smoke[i]} smoke, ${m.regression[i]} regression`}
            onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} /></g>)}
      </svg>
      {h != null && (
        <div role="status" style={{ position: "absolute", top: 26, left: `${Math.min(62, Math.max(0, (100 * x(h)) / W - 14))}%`, background: "#2A2420", color: "#fff", borderRadius: 8, padding: "6px 10px", fontSize: 12, pointerEvents: "none", whiteSpace: "nowrap" }}>
          <b>{lab(m.months[h])}</b><br />Smoke {m.smoke[h]}<br />Regression {m.regression[h]}<br />Total {tot[h]}
        </div>)}
    </div>
  );
}

/** The test results, grouped by type / category / initiative / team, with pass / fail / skipped bars and a total. Used on Executive Pulse and on Dashboards. */
export function ResultsPanel({ groups, initial = "type", fit = false, monthly }: { groups: AutoGroups; initial?: keyof AutoGroups | "month"; fit?: boolean; monthly?: Monthly }) {  // fit: only as tall as its rows (My Status); otherwise six rows tall so the widget never changes height
  const [by, setBy] = useState<keyof AutoGroups | "month">(initial);
  const { name } = usePeople();
  return (
      <div>
        <div className="row" style={{ marginBottom: 8, flexWrap: "nowrap" }}>
          <span className="k" style={{ fontSize: 12, fontWeight: 600 }}>{by === "month" ? "Tests automated, cumulative" : `Tests by ${BY.find(([k]) => k === by)![1].toLowerCase()}`}</span>
          <span className="seg" role="group" aria-label="Group tests by">
            {([...(monthly ? [["month", "Month"]] : []), ...BY.filter(([k]) => groups[k])] as [keyof AutoGroups | "month", string][]).map(([k, l]) => <button key={k} aria-pressed={by === k} aria-label={l} title={l} onClick={() => setBy(k)}><Ic n={ICON_OF[k]} /></button>)}
          </span>
        </div>
        {by === "month" && monthly ? <Trend m={monthly} /> : (() => {
          const rows = groups[by as keyof AutoGroups] ?? [], max = Math.max(1, ...rows.map((g) => g.total));
          return (<>
            <div className="wscroll fixedrows" style={{ height: (fit ? rows.length : 6) * 34 }}>
              {rows.map((r) => (
                <div className="wrow" key={r.k} style={{ cursor: "default", height: 34 }} title={`${r.passed} passed, ${r.failed} failed, ${r.skipped} skipped`}>
                  <span className="wl rowmain" style={{ width: 130, display: "inline-flex", alignItems: "center", gap: 6 }}>{hasGlyph(r.k) && (by === "type" || by === "category") ? <Glyph k={r.k} /> : <span style={{ color: "#8A8178", display: "inline-flex" }}><Ic n={ICON_OF[by as string]} /></span>}{label(by as keyof AutoGroups, r.k, name)}</span>
                  <b className="wn" style={{ width: 44 }}>{r.total}</b>
                  <span className="wbar" style={{ height: 10 }}><span className="wfill" style={{ width: `${(100 * r.total) / max}%` }}>
                    {([[r.passed, GREEN], [r.failed, RED], [r.skipped, AMBER]] as [number, string][]).filter(([n]) => n > 0).map(([n, c], i) => <span key={i} style={{ flex: n, background: c }} />)}</span></span>
                </div>))}
            </div>
            <div className="wlegend"><span>Bars show the result:</span><span><i style={{ background: GREEN }} />Passed</span><span><i style={{ background: RED }} />Failed</span><span><i style={{ background: AMBER }} />Skipped</span></div>
            <div className="row" style={{ borderTop: "1px solid var(--line-2)", marginTop: 10, paddingTop: 8, flexWrap: "nowrap" }}>
              <span className="k">Total test results</span><b style={{ marginLeft: "auto" }}>{rows.reduce((n, r) => n + r.total, 0)}</b>
            </div></>);
        })()}
      </div>
  );
}

/** A true pyramid (triangle cut into bands, labels beside it) and a group-by table with the pass / fail breakup. */
export default function ExecAutomation({ pyramid, groups, monthly }: { pyramid: Layer[]; groups: AutoGroups; monthly?: Monthly }) {
  const n = pyramid.length, H = 46, W = 270;
  const A = [128, 6], B = [8, H * n - 8], C = [214, H * n - 8], D = [262, H * n - 40];  // apex, front-left, front-right and right-back corners: a pyramid seen from a corner
  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 28, alignItems: "start" }}>
      <ResultsPanel groups={groups} initial={monthly ? "month" : "type"} monthly={monthly} />
      <div role="img" aria-label={`Test pyramid: ${pyramid.map((p) => `${p.count} ${p.type}`).join(", ")}`}>
        <div className="k" style={{ fontWeight: 600, fontSize: 12, marginBottom: 6 }}>Test pyramid, by type</div>
        <div style={{ display: "flex", alignItems: "flex-start" }}>
          <svg width={W} height={H * n} viewBox={`0 0 ${W} ${H * n}`} style={{ flex: "none", overflow: "visible" }}>
            <ellipse cx={W / 2 + 10} cy={H * n - 4} rx={W / 2 - 4} ry={7} fill="rgba(60,50,120,.14)" />
            {pyramid.map((p, i) => {
              const t0 = i / n, t1 = (i + 1) / n, at = (to: number[], t: number) => [A[0] + t * (to[0] - A[0]), A[1] + t * (to[1] - A[1])];
              const [p0, q0, p1, q1, r0, r1] = [at(B, t0), at(C, t0), at(B, t1), at(C, t1), at(D, t0), at(D, t1)];
              const front = [p0, q0, q1, p1].map((x) => x.join(",")).join(" "), side = [q0, r0, r1, q1].map((x) => x.join(",")).join(" ");
              const cx = (p0[0] + q0[0] + p1[0] + q1[0]) / 4, cy = (p0[1] + q0[1] + p1[1] + q1[1]) / 4, w = q1[0] - p1[0], sz = Math.min(22, w * 0.34);
              return (
                <g key={p.type}>
                  <defs><linearGradient id={`g-${p.type}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={light(COLOR[p.type])} /><stop offset="1" stopColor={COLOR[p.type]} /></linearGradient></defs>
                  <polygon points={front} fill={`url(#g-${p.type})`} stroke="#fff" strokeWidth={2} strokeLinejoin="round" />
                  <polygon points={side} fill={dark(COLOR[p.type])} stroke="#fff" strokeWidth={2} strokeLinejoin="round" />
                  <g transform={`translate(${cx - sz / 2} ${cy - sz / 2 + 2}) scale(${sz / 24})`} fill="none" stroke="#fff" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><title>{label("type", p.type)}</title>{PATHS[p.type]}</g>
                </g>);
            })}
          </svg>
          <div style={{ flex: 1, minWidth: 0 }}>
            {pyramid.map((p) => {
              const pass = p.count ? Math.round((100 * p.passed) / p.count) : 0;
              return (
                <div key={p.type} style={{ display: "flex", alignItems: "center", height: H }}>
                  <div style={{ flex: 1, minWidth: 8, borderTop: "1px dashed #CFC8BC", margin: "0 8px" }} />
                  <div style={{ width: 118, flex: "none", fontSize: 13, lineHeight: 1.25 }}><b style={{ fontSize: 15, display: "inline-flex", alignItems: "center", gap: 5 }}><Glyph k={p.type} size={15} />{label("type", p.type)}</b> <span style={{ fontWeight: 700 }}>{p.count}</span>
                    <div className="k" style={{ fontSize: 11 }}><span style={{ color: tone(pass), fontWeight: 600 }}>{pass}% pass</span> · {p.failed} failed</div></div>
                </div>);
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
