import { useState, type ReactNode } from "react";
import { Loading, Page } from "../Shell";
import { month, teamName } from "../format";
import { OrgFilters, useOrgFilter, type Org } from "../OrgFilters";
import { useApi } from "../useApi";
import ExecModal from "../ExecModal";

export type Data = {
  teams: { team: string; tests: number; pass_pct: number | null; failed: number; open_bugs: number; external: number; fix_pct: number | null; commits: number; ai_commit_pct: number | null; tokens: number }[];
  as_of: string | null;
  cs: { incidents: number; open: number; escape_pct: number | null; escalated: string[]; customers: { customer: string; open: number }[]; kinds: Record<"external" | "internal", { open: number; trend: { week: string; created: number; resolved: number }[] }> };
  health: { score: number | null; parts: { label: string; pct: number | null }[] };
  bugs: { open: number; external: number; escape_pct: number | null; by_team: { team: string; internal: number; external: number }[] };
  ai: { tokens: number; sessions: number; commit_pct: number | null; by_day: { day: string; tokens: number }[]; by_team: { team: string; tokens: number }[]; by_ticket: { ticket: string; title: string; tokens: number }[] };
  automation: { tests: number; pass_pct: number | null; last_run: string | null; pyramid: { type: string; count: number }[] };
  ci: { runs: number; failed: number; deploy_green_pct: number | null; green_pct: number | null; by_job: { name: string; runs: number; failed: number; green_pct: number | null }[]; weakest: { name: string; repo: string; green_pct: number } | null; latest: string[]; deploys: number };
  prod: { summary: { sites: number; monitors: number; issues: number; alerts_weekly: number[] } | null; uptime_pct: number | null; incidents: number; services: { service: string; status: string; uptime_30d: number; p95_ms: number; incidents_30d: number }[] };
  org: Org; synced_at: string | null;
};

const GREEN = "#2E7D5B", RED = "#B42318", AMBER = "#D9A400", INDIGO = "#4F46E5";
const PYRAMID_COLOR: Record<string, string> = { smoke: "#C7C2F5", ui: "#9C95EC", api: "#6E66DE", unit: INDIGO };
const pct = (n: number | null | undefined) => (n == null ? "–" : `${n}%`);
const tok = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : `${Math.round(n / 1000)}k`);
const tone = (p: number | null, good: number, ok: number) => (p == null ? undefined : p >= good ? GREEN : p >= ok ? AMBER : RED);
// the widgets each KPI tile is made from: clicking a tile highlights them
const BELONGS: Record<string, string[]> = { health: ["Automation", "CI runs", "Prod monitoring"], automation: ["Automation"], ci: ["CI runs"], bugs: ["CS Issues"], ai: ["AI usage"], prod: ["Prod monitoring"] };
type S = "good" | "watch" | "act";
const grade = (p: number | null, good: number, ok: number): S | undefined => (p == null ? undefined : p >= good ? "good" : p >= ok ? "watch" : "act");

/** One card: title and a status pill, a big number with one line of meaning, then a picture that fills what is left. */
const Card = ({ title, window, big, bigColor, line, className, lit, onOpen, children }: { title: string; window: string; onOpen: () => void; big: ReactNode; bigColor?: string; line: ReactNode; className: string; lit: boolean | null; children?: ReactNode }) => (
  <section className={`card excard ${className}`} aria-label={title} style={{ transition: "opacity .15s, box-shadow .15s", opacity: lit === false ? 0.45 : 1, boxShadow: lit ? `0 0 0 3px ${INDIGO}` : undefined }}>
    <div className="row" style={{ justifyContent: "space-between", flexWrap: "nowrap" }}><b>{title}</b><span className="pill" title="Period of data shown" style={{ background: "#eceafb", color: "#4338ca" }}>{window}</span></div>
    <div><button className="v bignum" title="Click for the numbers behind this" onClick={onOpen} style={{ color: bigColor, lineHeight: 1.1 }}>{big}</button><div className="k" style={{ fontSize: 13, marginTop: 2 }}>{line}</div></div>
    {children}
  </section>
);

/** A label, a number and a bar underneath: reads at a glance in a narrow column. */
const Mini = ({ label, text, value, max, segs }: { label: string; text: string; value: number; max: number; segs?: [number, string][] }) => (
  <div>
    <div className="row" style={{ justifyContent: "space-between", flexWrap: "nowrap", fontSize: 14 }}><span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{label}</span><b>{text}</b></div>
    <span className="wbar" style={{ display: "block", height: 8 }}><span className="wfill" style={{ width: `${(100 * value) / Math.max(1, max)}%` }}>
      {(segs ?? [[value, INDIGO]]).filter(([n]) => n > 0).map(([n, c], i) => <span key={i} style={{ flex: n, background: c }} />)}</span></span>
  </div>
);

const Tile = ({ label, value, sub, color, title, on, onClick }: { label: string; value: ReactNode; sub: string; color?: string; title?: string; on: boolean; onClick: () => void }) => (
  <button className="card tile tilebtn" title={title ?? "Click for the numbers behind this"} aria-pressed={on} onClick={onClick} style={{ boxShadow: on ? `0 0 0 3px ${INDIGO}` : undefined }}>
    <div className="k">{label}</div><div className="v" style={{ color }}>{value}</div><div className="k" style={{ fontSize: 13 }}>{sub}</div>
  </button>
);

export default function ExecPulse() {
  const f = useOrgFilter();
  const [tile, setTile] = useState<string | null>(null);
  const [kind, setKind] = useState<"external" | "internal">("external");  // which bugs the bugs tile and the CS Issues widget show
  const pick = (id: string) => {
    setTile(id);
  };
  const lit = (title: string) => (tile ? BELONGS[tile].includes(title) : null);
  const { data, error } = useApi<Data>(`/api/exec?${f.query}`);
  if (!data) return <Page title="Executive Pulse" wide><Loading error={error} /></Page>;
  const { bugs, cs, ai, automation: au, ci, prod, health } = data;
  const bad = prod.services.filter((s) => s.status !== "up").length;
  const k = cs.kinds[kind], ext = kind === "external";
  const maxTrend = Math.max(1, ...k.trend.flatMap((t) => [t.created, t.resolved])), maxPy = Math.max(1, ...au.pyramid.map((p) => p.count));
  const maxDay = Math.max(1, ...ai.by_day.map((d) => d.tokens)), maxAi = Math.max(1, ...ai.by_team.map((t) => t.tokens)), maxTk = Math.max(1, ...ai.by_ticket.map((t) => t.tokens));
  return (
    <Page title="Executive Pulse" wide>
      <OrgFilters org={data.org} f={f} />
      <div className="dtiles" aria-label="Key numbers">
        <Tile on={tile === "health"} onClick={() => pick("health")} label="Health score" value={health.score ?? "–"} color={tone(health.score, 85, 70)} sub="of 100" title={`The average of: ${health.parts.map((p) => `${p.label} ${pct(p.pct)}`).join(", ")}`} />
        <Tile on={tile === "automation"} onClick={() => pick("automation")} label="Automation pass" value={pct(au.pass_pct)} color={tone(au.pass_pct, 95, 85)} sub={`of ${au.tests} tests, latest run`} />
        <div className="card tile tilebtn" style={{ boxShadow: tile === "bugs" ? `0 0 0 3px ${INDIGO}` : undefined, cursor: "default" }}>
          <div className="row" style={{ justifyContent: "space-between", flexWrap: "nowrap" }}>
            <span className="k">{ext ? "External bugs" : "Internal bugs"}</span>
            <span role="group" aria-label="Bug type" style={{ display: "inline-flex", border: "1px solid var(--line)", borderRadius: 999, overflow: "hidden" }}>
              {(["external", "internal"] as const).map((x) => <button key={x} aria-pressed={kind === x} onClick={() => setKind(x)} style={{ border: 0, font: "inherit", fontSize: 11, padding: "2px 8px", cursor: "pointer", background: kind === x ? INDIGO : "transparent", color: kind === x ? "#fff" : "inherit" }}>{x === "external" ? "Ext" : "Int"}</button>)}
            </span>
          </div>
          <button className="v bignum" title="Click for the numbers behind this" onClick={() => pick("bugs")} style={{ color: ext && k.open ? RED : undefined }}>{k.open}</button>
          <div className="k" style={{ fontSize: 13 }}>{cs.kinds.internal.open} internal · {cs.kinds.external.open} external, open</div>
        </div>
        <Tile on={tile === "ai"} onClick={() => pick("ai")} label="AI-assisted commits" value={pct(ai.commit_pct)} sub="of commits, last 30 days" />
        <Tile on={tile === "prod"} onClick={() => pick("prod")} label="Prod uptime" value={prod.uptime_pct == null ? "–" : `${prod.uptime_pct}%`} color={tone(prod.uptime_pct, 99.9, 99.5)} sub={`${prod.incidents} incidents in 30 days`} />
      </div>
      <div className="exgrid">
        <Card className="ex4" title="CS Issues" onOpen={() => pick("bugs")} lit={lit("CS Issues")} window="60d" big={`${k.open} open`} line={ext ? "customer-reported bugs, incidents and escalations" : "bugs found by our own teams, and incidents"}>
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 14, minHeight: 0 }}>
            <div className="fill" style={{ justifyContent: "space-evenly" }}>
              {([["Incidents", "last 30 days", String(cs.incidents), cs.incidents > 3 ? AMBER : undefined], [ext ? "Open customer bugs" : "Open internal bugs", ext ? "reported by customers" : "found internally", String(k.open), undefined],
                 ["Defect escape rate", "last 60 days", pct(cs.escape_pct), tone(cs.escape_pct == null ? null : 100 - cs.escape_pct, 90, 75)],
                 (ext ? ["Customers, 2+ escalations", cs.escalated.join(", ") || "none", String(cs.escalated.length), cs.escalated.length ? RED : undefined]
                  : ["Share of open bugs", `${cs.kinds.external.open} more came from customers`, `${Math.round((100 * k.open) / Math.max(1, cs.kinds.external.open + k.open))}%`, undefined])] as [string, string, string, string | undefined][]).map(([l, sub, v, c]) => (
                <div key={l} style={{ display: "flex", alignItems: "baseline", gap: 10, padding: "6px 0", borderBottom: "1px solid var(--line-2)" }}>
                  <span style={{ fontSize: 14 }}>{l}</span><span className="k" style={{ fontSize: 12, flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{sub}</span>
                  <b style={{ fontSize: 18, color: c }}>{v}</b>
                </div>))}
            </div>
            <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
              <div className="k" style={{ fontWeight: 600, fontSize: 12 }}>Created vs resolved, last 8 weeks (by week)</div>
              <div role="img" aria-label={`Created vs resolved: ${k.trend.map((t) => `week of ${t.week} ${t.created} created, ${t.resolved} resolved`).join("; ")}`}
                style={{ flex: 1, minHeight: 110, display: "flex", alignItems: "stretch", gap: 4, paddingTop: 6 }}>
                {k.trend.map((t) => (
                  <div key={t.week} title={`Week of ${t.week}: ${t.created} created, ${t.resolved} resolved`} style={{ flex: 1, display: "flex", flexDirection: "column" }}>
                    <div style={{ flex: 1, display: "flex", alignItems: "flex-end", justifyContent: "center", gap: 3 }}>
                      {([[t.created, AMBER], [t.resolved, GREEN]] as [number, string][]).map(([n, c], i) => (
                        <div key={i} style={{ flex: 1, maxWidth: 14, height: "100%", display: "flex", flexDirection: "column", justifyContent: "flex-end", alignItems: "center" }}>
                          <b style={{ fontSize: 9 }}>{n}</b><span style={{ width: "100%", height: `${(75 * n) / maxTrend}%`, minHeight: 2, background: c, borderRadius: "3px 3px 0 0" }} /></div>))}
                    </div>
                    <div className="k" style={{ textAlign: "center", fontSize: 9, marginTop: 3 }}>{new Date(t.week + "T00:00").toLocaleDateString("en", { month: "short", day: "numeric" })}</div>
                  </div>))}
              </div>
              <div className="wlegend" style={{ paddingTop: 4 }}><span><i style={{ background: AMBER }} />Created</span><span><i style={{ background: GREEN }} />Resolved</span></div>
            </div>
          </div>
        </Card>
        <Card className="ex4" title="CI runs" onOpen={() => pick("ci")} lit={lit("CI runs")} window="30d" big={`${ci.runs} runs`} line={`${ci.deploys} staging deploys, ${pct(ci.deploy_green_pct)} green, last 30 days`}>
          <div className="fill" style={{ justifyContent: "flex-start", gap: 14 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 22 }}>
              <div role="img" aria-label={`${ci.runs - ci.failed} of ${ci.runs} runs green, ${ci.failed} failed`}
                style={{ width: 124, height: 124, flex: "none", borderRadius: "50%", background: `conic-gradient(${GREEN} 0 ${ci.green_pct ?? 0}%, ${RED} ${ci.green_pct ?? 0}% 100%)`, display: "grid", placeItems: "center" }}>
                <div style={{ width: 78, height: 78, borderRadius: "50%", background: "#fff", display: "grid", placeItems: "center", textAlign: "center", lineHeight: 1.1 }}>
                  <div><b style={{ fontSize: 18 }}>{pct(ci.green_pct)}</b><div className="k" style={{ fontSize: 10 }}>green</div></div></div></div>
              <div className="fill" style={{ gap: 8 }}>
                <div><b style={{ fontSize: 22, color: RED }}>{pct(ci.green_pct == null ? null : 100 - ci.green_pct)}</b> <span className="k">failed</span></div>
                <div><b style={{ fontSize: 22 }}>{ci.failed}</b> <span className="k">failed runs</span></div>
                <div className="k" style={{ fontSize: 12 }}>from any CI/CD failure</div>
              </div>
            </div>
            <div>
              <div className="k" style={{ fontWeight: 600, fontSize: 12, marginBottom: 4 }}>Top failing services</div>
              {[...ci.by_job].sort((a, b) => b.failed - a.failed).slice(0, 2).map((j) => (
                <div key={j.name} style={{ display: "flex", alignItems: "baseline", gap: 10, padding: "6px 0", borderTop: "1px solid var(--line-2)" }}>
                  <span style={{ flex: 1, fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{j.name}</span>
                  <span className="k" style={{ fontSize: 12 }}>{j.failed} of {j.runs} runs</span><b style={{ color: RED }}>{pct(j.green_pct == null ? null : 100 - j.green_pct)}</b>
                </div>))}
            </div>
          </div>
        </Card>
        <Card className="ex4" title="Prod monitoring" onOpen={() => pick("prod")} lit={lit("Prod monitoring")} window="30d" big={`${prod.services.length - bad} of ${prod.services.length} healthy`}
          line={`${prod.uptime_pct ?? "–"}% uptime · ${prod.incidents} incidents, last 30 days`}>
          {prod.summary && (() => {
            const m = prod.summary, w = m.alerts_weekly, last = w[w.length - 1] ?? 0, before = w[w.length - 2], maxW = Math.max(1, ...w);
            const delta = before ? Math.round((100 * (last - before)) / before) : null;
            const box = (label: string, v: ReactNode, sub: ReactNode, extra?: ReactNode) => (
              <div style={{ background: "var(--line-2)", borderRadius: 10, padding: "10px 12px", minWidth: 0 }}>
                <div className="k" style={{ fontSize: 12 }}>{label}</div><div style={{ fontFamily: "var(--font-display)", fontSize: 24, fontWeight: 600, lineHeight: 1.15 }}>{v}</div>
                <div className="k" style={{ fontSize: 11 }}>{sub}</div>{extra}
              </div>);
            return (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                {box("Sites", m.sites, "monitored")}
                {box("Monitors", m.monitors, `across all ${m.sites} sites`)}
                {box("Issues", m.issues, "found by the runs, 30 days")}
                {box("Alerts", last, <>to on-call, last week{delta != null && <b style={{ color: delta > 0 ? RED : GREEN }}> {delta > 0 ? "▲" : "▼"} {Math.abs(delta)}%</b>}</>,
                  <div role="img" aria-label={`Alerts per week, oldest first: ${w.join(", ")}`} style={{ display: "flex", alignItems: "flex-end", gap: 3, height: 22, marginTop: 4 }}>
                    {w.map((n, i) => <span key={i} title={`${n} alerts`} style={{ flex: 1, height: `${(100 * n) / maxW}%`, background: i === w.length - 1 ? INDIGO : "#C7C2F5", borderRadius: 2 }} />)}</div>)}
              </div>);
          })()}
          <div className="fill" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", alignContent: "space-evenly", gap: "8px 12px" }}>
            {prod.services.map((s) => (
              <div key={s.service} title={`${s.status} · p95 ${s.p95_ms} ms`} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, minWidth: 0 }}>
                <span style={{ width: 10, height: 10, borderRadius: 5, background: s.status === "up" ? GREEN : AMBER, flex: "none" }} />
                <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.service}</span><b>{s.uptime_30d}%</b>
              </div>))}
          </div>
        </Card>
        <Card className="ex8" title="AI usage" onOpen={() => pick("ai")} window="30d" lit={lit("AI usage")} big={tok(ai.tokens)} line={`tokens in ${ai.sessions} sessions, last 30 days · ${pct(ai.commit_pct)} of commits AI-assisted`}>
          <div className="k" style={{ fontWeight: 600, fontSize: 12 }}>Tokens per day, last 14 days</div>
          <div role="img" aria-label={`Tokens per day: ${ai.by_day.map((d) => `${d.day} ${tok(d.tokens)}`).join(", ")}`} style={{ flex: 1, minHeight: 60, display: "flex", alignItems: "flex-end", gap: 4 }}>
            {ai.by_day.map((d) => <span key={d.day} title={`${d.day}: ${tok(d.tokens)}`} style={{ flex: 1, height: `${Math.max(3, (100 * d.tokens) / maxDay)}%`, background: d.tokens ? INDIGO : "#EDE8E0", borderRadius: "2px 2px 0 0" }} />)}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 18 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}><div className="k" style={{ fontWeight: 600, fontSize: 12 }}>By team</div>
              {ai.by_team.slice(0, 4).map((t) => <Mini key={t.team} label={teamName(t.team)} text={tok(t.tokens)} value={t.tokens} max={maxAi} />)}</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}><div className="k" style={{ fontWeight: 600, fontSize: 12 }}>By ticket</div>
              {ai.by_ticket.slice(0, 4).map((t) => <Mini key={t.ticket} label={t.ticket} text={tok(t.tokens)} value={t.tokens} max={maxTk} />)}</div>
          </div>
        </Card>
        <Card className="ex4" title="Automation" onOpen={() => pick("automation")} lit={lit("Automation")} window="latest run" big={`${pct(au.pass_pct)} passing`} bigColor={tone(au.pass_pct, 95, 85)} line={`${au.tests} tests · wide base, narrow top`}>
          <div className="fill" role="img" aria-label={`Test pyramid: ${au.pyramid.map((p) => `${p.count} ${p.type}`).join(", ")}`} style={{ alignItems: "center", justifyContent: "stretch" }}>
            {au.pyramid.map((p) => (
              <div key={p.type} style={{ flex: 1, width: `${30 + (70 * p.count) / maxPy}%`, background: PYRAMID_COLOR[p.type], color: p.type === "smoke" || p.type === "ui" ? "#22206B" : "#fff", borderRadius: 4, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 600, fontSize: 14, minHeight: 34 }}>
                {p.type === "ui" || p.type === "api" ? p.type.toUpperCase() : p.type[0].toUpperCase() + p.type.slice(1)} · {p.count}</div>))}
          </div>
        </Card>
      </div>
      {tile && <ExecModal id={tile} data={data} onClose={() => setTile(null)} />}
    </Page>
  );
}
