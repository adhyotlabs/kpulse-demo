import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Loading, Page } from "../Shell";
import { month, statusClass, statusLabel, teamName, usd } from "../format";
import { OrgFilters, useOrgFilter, type Org } from "../OrgFilters";
import { useApi } from "../useApi";

type Data = {
  as_of: string | null; mrr: { value: number | null; goal: number | null; series: { month: string; value: number }[] };
  burn: number | null; costs: number | null; cash: number | null; runway_months: number | null;
  headcount: { total: number }; customers: number; okr_counts: Record<string, number>;
  release: { release: string | null; total: number; done: number; open: number; blocked: number };
  okr_risks: { short: string; status: string }[];
  attention: { level: "red" | "amber"; area: string; text: string; href: string }[];
  health: { score: number | null; parts: { label: string; pct: number | null }[] };
  bugs: { open: number; external: number; escape_pct: number | null; by_team: { team: string; internal: number; external: number }[] };
  ai: { tokens: number; sessions: number; commit_pct: number | null; by_team: { team: string; tokens: number }[]; by_ticket: { ticket: string; title: string; tokens: number }[] };
  automation: { tests: number; pass_pct: number | null; last_run: string | null; pyramid: { type: string; count: number }[] };
  ci: { runs: number; green_pct: number | null; weakest: { name: string; repo: string; green_pct: number } | null; latest: string[]; deploys: number };
  prod: { uptime_pct: number | null; incidents: number; services: { service: string; status: string; uptime_30d: number; p95_ms: number; incidents_30d: number }[] };
  org: Org; synced_at: string | null;
};

const GREEN = "#2E7D5B", RED = "#B42318", AMBER = "#D9A400", INDIGO = "#4F46E5";
const ORDER: [string, string][] = [["done", "#3B3FB6"], ["on_track", "#2E7D5B"], ["at_risk", "#F2B233"], ["off_track", "#A83232"]];
const PYRAMID_COLOR: Record<string, string> = { smoke: "#C7C2F5", ui: "#9C95EC", api: "#6E66DE", unit: INDIGO };
const pct = (n: number | null | undefined) => (n == null ? "–" : `${n}%`);
const tok = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : `${Math.round(n / 1000)}k`);
const tone = (p: number | null, good: number, ok: number) => (p == null ? undefined : p >= good ? GREEN : p >= ok ? AMBER : RED);
type S = "good" | "watch" | "act";
const STATUS: Record<S, [string, string]> = { good: ["On track", "ok"], watch: ["Watch", "risk"], act: ["Act", "off"] };
const grade = (p: number | null, good: number, ok: number): S | undefined => (p == null ? undefined : p >= good ? "good" : p >= ok ? "watch" : "act");

function Spark({ series, goal }: { series: { month: string; value: number }[]; goal: number | null }) {
  if (series.length < 2) return null;
  const vals = series.map((s) => s.value);
  const lo = Math.min(...vals) * 0.97, hi = Math.max(goal ?? 0, ...vals) * 1.02;
  const y = (v: number) => 90 - ((v - lo) / (hi - lo)) * 80;
  const x = (i: number) => (i / (series.length - 1)) * 300;
  return (
    <svg width="100%" viewBox="-8 -8 316 120" role="img" aria-label={`MRR by month: ${series.map((s) => `${month(s.month)} ${usd(s.value)}`).join(", ")}`}>
      {goal && <><line x1="0" y1={y(goal)} x2="300" y2={y(goal)} stroke="#A83232" strokeWidth="1.5" strokeDasharray="5 4" />
        <text x="300" y={y(goal) - 6} textAnchor="end" fontSize="12" fill="#8F2A2A">goal {usd(goal)}</text></>}
      <polyline points={series.map((s, i) => `${x(i)},${y(s.value)}`).join(" ")} fill="none" stroke="#3B3FB6" strokeWidth="2.5" strokeLinejoin="round" />
      <circle cx="300" cy={y(vals[vals.length - 1])} r="4" fill="#3B3FB6" />
      <text x="0" y="110" fontSize="12" fill="#756C64">{month(series[0].month).slice(0, 3)}</text>
      <text x="300" y="110" textAnchor="end" fontSize="12" fill="#756C64">{month(series[series.length - 1].month).slice(0, 3)}</text>
    </svg>
  );
}

/** One card: title and a status pill, a big number with one line of meaning, then a picture that fills what is left. */
const Card = ({ title, status, big, bigColor, line, className, children }: { title: string; status?: S; big: ReactNode; bigColor?: string; line: ReactNode; className: string; children?: ReactNode }) => (
  <section className={`card excard ${className}`} aria-label={title}>
    <div className="row" style={{ justifyContent: "space-between", flexWrap: "nowrap" }}><b>{title}</b>{status && <span className={`pill ${STATUS[status][1]}`}>{STATUS[status][0]}</span>}</div>
    <div><div className="v" style={{ color: bigColor, lineHeight: 1.1 }}>{big}</div><div className="k" style={{ fontSize: 13, marginTop: 2 }}>{line}</div></div>
    {children}
  </section>
);

const Meter = ({ value, of, color = INDIGO, rest = "#EDE8E0" }: { value: number; of: number; color?: string; rest?: string }) => (
  <span className="wbar" style={{ height: 12, flex: "none", display: "block", background: rest }}><span className="wfill" style={{ width: `${Math.min(100, (100 * value) / Math.max(1, of))}%`, background: color }} /></span>
);

/** A label, a number and a bar underneath: reads at a glance in a narrow column. */
const Mini = ({ label, text, value, max, segs }: { label: string; text: string; value: number; max: number; segs?: [number, string][] }) => (
  <div>
    <div className="row" style={{ justifyContent: "space-between", flexWrap: "nowrap", fontSize: 14 }}><span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{label}</span><b>{text}</b></div>
    <span className="wbar" style={{ display: "block", height: 8 }}><span className="wfill" style={{ width: `${(100 * value) / Math.max(1, max)}%` }}>
      {(segs ?? [[value, INDIGO]]).filter(([n]) => n > 0).map(([n, c], i) => <span key={i} style={{ flex: n, background: c }} />)}</span></span>
  </div>
);

const Tile = ({ label, value, sub, color, title }: { label: string; value: ReactNode; sub: string; color?: string; title?: string }) => (
  <div className="card tile" title={title}><div className="k">{label}</div><div className="v" style={{ color }}>{value}</div><div className="k" style={{ fontSize: 13 }}>{sub}</div></div>
);

export default function ExecPulse() {
  const f = useOrgFilter();
  const { data, error } = useApi<Data>(`/api/exec?${f.query}`);
  if (!data) return <Page title="Executive Pulse" wide><Loading error={error} /></Page>;
  const { bugs, ai, automation: au, ci, prod, health, release, attention } = data;
  const okr = data.okr_counts, okrTotal = Object.values(okr).reduce((a, b) => a + b, 0), okrGood = (okr.done ?? 0) + (okr.on_track ?? 0);
  const gap = data.mrr.goal && data.mrr.value ? data.mrr.goal - data.mrr.value : null;
  const bad = prod.services.filter((s) => s.status !== "up").length;
  const maxBug = Math.max(1, ...bugs.by_team.map((t) => t.internal + t.external)), maxPy = Math.max(1, ...au.pyramid.map((p) => p.count));
  const maxAi = Math.max(1, ...ai.by_team.map((t) => t.tokens)), maxTk = Math.max(1, ...ai.by_ticket.map((t) => t.tokens));
  return (
    <Page title="Executive Pulse" wide intro={`Finance as of the end of ${month(data.as_of)} · demo snapshot.`}>
      <OrgFilters org={data.org} f={f} note="Narrows tests, bugs, AI usage and commits; finance, CI and prod stay company-wide" />
      <section className="card" aria-label="Needs attention">
        <b>Needs attention</b>
        {attention.length === 0 ? <p className="k" style={{ margin: "8px 0 0" }}>Nothing needs your attention right now.</p> : (
          <div className="exattn" style={{ marginTop: 8 }}>
            {attention.map((a, i) => {
              const inner = <><span className="k" style={{ width: 62, flex: "none", fontWeight: 700, textTransform: "uppercase", fontSize: 11, letterSpacing: ".04em" }}>{a.area}</span><span>{a.text}</span></>;
              const style = { borderLeftColor: a.level === "red" ? RED : AMBER };
              return a.href ? <Link key={i} to={a.href} style={style}>{inner}</Link> : <div key={i} style={style}>{inner}</div>;
            })}
          </div>)}
      </section>
      <div className="dtiles" style={{ marginTop: 16 }} aria-label="Key numbers">
        <Tile label="Health score" value={health.score ?? "–"} color={tone(health.score, 85, 70)} sub="of 100" title={`The average of: ${health.parts.map((p) => `${p.label} ${pct(p.pct)}`).join(", ")}`} />
        <Tile label="Automation pass" value={pct(au.pass_pct)} color={tone(au.pass_pct, 95, 85)} sub={`of ${au.tests} tests, latest run`} />
        <Tile label="External bugs" value={bugs.external} color={bugs.external ? RED : GREEN} sub="customer-reported, open" />
        <Tile label="AI-assisted commits" value={pct(ai.commit_pct)} sub="of commits, last 30 days" />
        <Tile label="Prod uptime" value={prod.uptime_pct == null ? "–" : `${prod.uptime_pct}%`} color={tone(prod.uptime_pct, 99.9, 99.5)} sub={`${prod.incidents} incidents in 30 days`} />
      </div>
      <div className="exgrid">
        <Card className="ex4" title="Bugs" status={bugs.external ? "act" : bugs.open > 10 ? "watch" : "good"} big={`${bugs.external} external`} bigColor={bugs.external ? RED : undefined}
          line={`${bugs.open} open · ${pct(bugs.escape_pct)} of recent bugs escaped`}>
          <div className="fill">{bugs.by_team.slice(0, 4).map((t) => <Mini key={t.team} label={teamName(t.team)} text={String(t.internal + t.external)} value={t.internal + t.external} max={maxBug} segs={[[t.internal, INDIGO], [t.external, RED]]} />)}</div>
          <div className="wlegend"><span><i style={{ background: INDIGO }} />Internal</span><span><i style={{ background: RED }} />External</span></div>
        </Card>
        <Card className="ex4" title="Automation" status={grade(au.pass_pct, 95, 85)} big={`${pct(au.pass_pct)} passing`} bigColor={tone(au.pass_pct, 95, 85)} line={`${au.tests} tests · wide base, narrow top`}>
          <div className="fill" role="img" aria-label={`Test pyramid: ${au.pyramid.map((p) => `${p.count} ${p.type}`).join(", ")}`} style={{ alignItems: "center", justifyContent: "stretch" }}>
            {au.pyramid.map((p) => (
              <div key={p.type} style={{ flex: 1, width: `${30 + (70 * p.count) / maxPy}%`, background: PYRAMID_COLOR[p.type], color: p.type === "smoke" || p.type === "ui" ? "#22206B" : "#fff", borderRadius: 4, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 600, fontSize: 14, minHeight: 34 }}>
                {p.type === "ui" || p.type === "api" ? p.type.toUpperCase() : p.type[0].toUpperCase() + p.type.slice(1)} · {p.count}</div>))}
          </div>
        </Card>
        <Card className="ex4" title="CI runs" status={grade(ci.green_pct, 90, 75)} big={`${pct(ci.green_pct)} green`} bigColor={tone(ci.green_pct, 90, 75)} line={`${ci.runs} runs · ${ci.deploys} staging deploys, last 30 days`}>
          <div className="fill">
            <div role="img" aria-label="Latest CI runs, oldest first" style={{ display: "grid", gridTemplateColumns: "repeat(12, 1fr)", gap: 4 }}>
              {ci.latest.map((r, i) => <span key={i} title={r} style={{ aspectRatio: "1", borderRadius: 3, background: r === "success" ? GREEN : RED }} />)}</div>
            {ci.weakest && <div className="k" style={{ fontSize: 13 }}>Weakest: <b style={{ color: "var(--ink)" }}>{ci.weakest.repo} · {ci.weakest.name}</b>, green in {ci.weakest.green_pct}% of runs</div>}
          </div>
        </Card>
        <Card className="ex4" title="AI usage" big={tok(ai.tokens)} line={`tokens in ${ai.sessions} sessions, last 30 days · ${pct(ai.commit_pct)} of commits AI-assisted`}>
          <div className="fill" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 18, justifyContent: "stretch", alignContent: "space-evenly" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}><div className="k" style={{ fontWeight: 600, fontSize: 12 }}>By team</div>
              {ai.by_team.slice(0, 4).map((t) => <Mini key={t.team} label={teamName(t.team)} text={tok(t.tokens)} value={t.tokens} max={maxAi} />)}</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}><div className="k" style={{ fontWeight: 600, fontSize: 12 }}>By ticket</div>
              {ai.by_ticket.slice(0, 4).map((t) => <Mini key={t.ticket} label={t.ticket} text={tok(t.tokens)} value={t.tokens} max={maxTk} />)}</div>
          </div>
        </Card>
        <Card className="ex4" title="Prod monitoring" status={prod.uptime_pct != null && prod.uptime_pct < 99.5 ? "act" : bad ? "watch" : "good"} big={`${prod.services.length - bad} of ${prod.services.length} healthy`}
          line={`${prod.uptime_pct ?? "–"}% uptime · ${prod.incidents} incidents, last 30 days`}>
          <div className="fill" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", alignContent: "space-evenly", gap: "8px 12px" }}>
            {prod.services.map((s) => (
              <div key={s.service} title={`${s.status} · p95 ${s.p95_ms} ms`} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, minWidth: 0 }}>
                <span style={{ width: 10, height: 10, borderRadius: 5, background: s.status === "up" ? GREEN : AMBER, flex: "none" }} />
                <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.service}</span><b>{s.uptime_30d}%</b>
              </div>))}
          </div>
        </Card>
        <Card className="ex4" title="MRR" status={gap == null || gap <= 0 ? "good" : data.mrr.value! / data.mrr.goal! >= 0.8 ? "watch" : "act"} big={usd(data.mrr.value)}
          line={gap != null && gap > 0 ? `${usd(gap)} short of the ${usd(data.mrr.goal)} goal · ${data.customers} customers` : `${data.customers} customers`}>
          <div className="fill">
            {data.mrr.goal && data.mrr.value ? <Meter value={data.mrr.value} of={data.mrr.goal} color="#3B3FB6" /> : null}
            <Spark series={data.mrr.series} goal={data.mrr.goal} />
          </div>
        </Card>
          <Card className="ex4" title="Cash and runway" status={grade(data.runway_months, 18, 12)} big={data.runway_months != null ? `${data.runway_months} months` : "–"} bigColor={tone(data.runway_months, 18, 12)}
            line={`${usd(data.cash)} cash · net burn ${usd(data.burn)} a month`}>
            <div className="fill"><Mini label="Revenue" text={usd(data.mrr.value)} value={data.mrr.value ?? 0} max={data.costs ?? 1} segs={[[1, GREEN]]} /><Mini label="Costs" text={usd(data.costs)} value={data.costs ?? 0} max={data.costs ?? 1} segs={[[1, RED]]} /></div>
          </Card>
          <Card className="ex4" title="OKR health" status={(okr.off_track ?? 0) >= 3 ? "act" : (okr.off_track || okr.at_risk) ? "watch" : "good"} big={`${okrGood} of ${okrTotal} on track`} line="this quarter's objectives">
            <div className="fill">
              <div role="img" aria-label={ORDER.map(([s]) => `${okr[s] ?? 0} ${statusLabel(s)}`).join(", ")} style={{ display: "flex", height: 12, borderRadius: 6, overflow: "hidden", gap: 2 }}>
                {ORDER.filter(([s]) => okr[s]).map(([s, c]) => <span key={s} style={{ flex: okr[s], background: c }} />)}</div>
              {data.okr_risks.slice(0, 2).map((r) => <div key={r.short} className="row" style={{ flexWrap: "nowrap", fontSize: 13 }}><span className={`pill ${statusClass(r.status)}`} style={{ flex: "none" }}>{statusLabel(r.status)}</span><span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.short}</span></div>)}
            </div>
          </Card>
          <Card className="ex4" title="Next release" status={release.blocked ? "watch" : "good"} big={release.release ?? "–"} line={`${release.done} of ${release.total} tickets done · ${release.blocked} blocked`}>
            <div className="fill"><Meter value={release.done} of={release.total} color={GREEN} />
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, textAlign: "center" }}>
                {([["Done", release.done, GREEN], ["Open", release.open - release.blocked, undefined], ["Blocked", release.blocked, release.blocked ? RED : undefined]] as [string, number, string | undefined][]).map(([l, n, c]) =>
                  <div key={l}><div className="v" style={{ fontSize: 22, color: c }}>{n}</div><div className="k" style={{ fontSize: 12 }}>{l}</div></div>)}
              </div>
            </div>
          </Card>
      </div>
    </Page>
  );
}
