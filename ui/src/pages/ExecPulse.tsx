import type { ReactNode } from "react";
import { Loading, Page } from "../Shell";
import { month, statusClass, statusLabel, teamName, usd } from "../format";
import { OrgFilters, useOrgFilter, type Org } from "../OrgFilters";
import { useApi } from "../useApi";

type Team = { team: string; tokens: number };
type Data = {
  as_of: string | null; mrr: { value: number | null; goal: number | null; series: { month: string; value: number }[] };
  burn: number | null; costs: number | null; cash: number | null; runway_months: number | null;
  headcount: { total: number }; customers: number; okr_counts: Record<string, number>;
  delivery: { release: string | null; open: number; blocked: number };
  health: { score: number | null; parts: { label: string; pct: number | null }[] };
  bugs: { open: number; external: number; escape_pct: number | null; by_team: { team: string; internal: number; external: number }[] };
  ai: { tokens: number; sessions: number; commit_pct: number | null; by_team: Team[]; by_ticket: { ticket: string; title: string; tokens: number }[] };
  automation: { tests: number; pass_pct: number | null; last_run: string | null; pyramid: { type: string; count: number }[] };
  ci: { runs: number; green_pct: number | null; by_job: { name: string; runs: number; green_pct: number | null }[]; latest: string[]; deploys: number; deploy_green_pct: number | null };
  prod: { uptime_pct: number | null; incidents: number; services: { service: string; status: string; uptime_30d: number; p95_ms: number; incidents_30d: number }[] };
  org: Org; synced_at: string | null;
};

const GREEN = "#2E7D5B", RED = "#B42318", AMBER = "#D9A400", INDIGO = "#4F46E5";
const ORDER: [string, string][] = [["done", "#3B3FB6"], ["on_track", "#2E7D5B"], ["at_risk", "#F2B233"], ["off_track", "#A83232"]];
const PYRAMID_COLOR: Record<string, string> = { smoke: "#C7C2F5", ui: "#9C95EC", api: "#6E66DE", unit: INDIGO };
const pct = (n: number | null | undefined) => (n == null ? "–" : `${n}%`);
const tok = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : `${Math.round(n / 1000)}k`);
const tone = (p: number | null, good: number, ok: number) => (p == null ? undefined : p >= good ? GREEN : p >= ok ? AMBER : RED);

function Spark({ series, goal }: { series: { month: string; value: number }[]; goal: number | null }) {
  if (series.length < 2) return null;
  const vals = series.map((s) => s.value);
  const lo = Math.min(...vals) * 0.97, hi = Math.max(goal ?? 0, ...vals) * 1.02;
  const y = (v: number) => 90 - ((v - lo) / (hi - lo)) * 80;
  const x = (i: number) => (i / (series.length - 1)) * 300;
  const label = series.map((s) => `${month(s.month)}: ${usd(s.value)}`).join(", ");
  return (
    <svg width="100%" viewBox="-8 -8 316 120" role="img" aria-label={`MRR by month: ${label}${goal ? `. Goal ${usd(goal)}` : ""}`}>
      {goal && <><line x1="0" y1={y(goal)} x2="300" y2={y(goal)} stroke="#A83232" strokeWidth="1.5" strokeDasharray="5 4" />
        <text x="300" y={y(goal) - 6} textAnchor="end" fontSize="12" fill="#8F2A2A">goal {usd(goal)}</text></>}
      <polyline points={series.map((s, i) => `${x(i)},${y(s.value)}`).join(" ")} fill="none" stroke="#3B3FB6" strokeWidth="2.5" strokeLinejoin="round" />
      <circle cx="300" cy={y(vals[vals.length - 1])} r="4" fill="#3B3FB6" />
      <text x="0" y="110" fontSize="12" fill="#756C64">{month(series[0].month).slice(0, 3)}</text>
      <text x="300" y="110" textAnchor="end" fontSize="12" fill="#756C64">{month(series[series.length - 1].month).slice(0, 3)}</text>
    </svg>
  );
}

const Card = ({ title, note, children }: { title: string; note?: string; children: ReactNode }) => (
  <section className="card" aria-label={title} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
    <div className="row" style={{ justifyContent: "space-between", flexWrap: "nowrap" }}><b>{title}</b>{note && <span className="k" style={{ fontSize: 12 }}>{note}</span>}</div>
    {children}
  </section>
);

/** A row of a bar list: label, a bar (optionally stacked), a number. */
const BarRow = ({ label, value, max, segs, text }: { label: string; value: number; max: number; segs?: [number, string][]; text?: string }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "3px 0" }}>
    <span className="wl" style={{ width: 110, flex: "none", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={label}>{label}</span>
    <span className="wbar"><span className="wfill" style={{ width: `${(100 * value) / Math.max(1, max)}%` }}>
      {(segs ?? [[value, INDIGO]]).filter(([n]) => n > 0).map(([n, c], i) => <span key={i} style={{ flex: n, background: c }} />)}</span></span>
    <b className="wn" style={{ minWidth: 34, textAlign: "right" }}>{text ?? value}</b>
  </div>
);

const Big = ({ children, color }: { children: ReactNode; color?: string }) => <div className="v" style={{ color, margin: "2px 0" }}>{children}</div>;
const Tile = ({ label, value, sub, color, title }: { label: string; value: ReactNode; sub: string; color?: string; title?: string }) => (
  <div className="card tile" title={title}><div className="k">{label}</div><div className="v" style={{ color }}>{value}</div><div className="k" style={{ fontSize: 13 }}>{sub}</div></div>
);

export default function ExecPulse() {
  const f = useOrgFilter();
  const { data, error } = useApi<Data>(`/api/exec?${f.query}`);
  if (!data) return <Page title="Executive Pulse"><Loading error={error} /></Page>;
  const { bugs, ai, automation: au, ci, prod, health } = data;
  const okrTotal = Object.values(data.okr_counts).reduce((a, b) => a + b, 0);
  const short = data.mrr.goal && data.mrr.value ? data.mrr.goal - data.mrr.value : null;
  const maxBug = Math.max(1, ...bugs.by_team.map((t) => t.internal + t.external));
  const maxTeam = Math.max(1, ...ai.by_team.map((t) => t.tokens)), maxTick = Math.max(1, ...ai.by_ticket.map((t) => t.tokens));
  const maxPy = Math.max(1, ...au.pyramid.map((p) => p.count));
  return (
    <Page title="Executive Pulse" wide intro={`The numbers that matter. Finance as of the end of ${month(data.as_of)} · demo snapshot.`}>
      <OrgFilters org={data.org} f={f} note="Narrows tests, bugs, AI usage and commits; finance, CI and prod stay company-wide" />
      <div className="dtiles" aria-label="Key numbers">
        <Tile label="Health score" value={health.score ?? "–"} color={tone(health.score, 85, 70)} sub="of 100" title={`The average of: ${health.parts.map((p) => `${p.label} ${pct(p.pct)}`).join(", ")}`} />
        <Tile label="Automation pass" value={pct(au.pass_pct)} color={tone(au.pass_pct, 95, 85)} sub={`of ${au.tests} tests, latest run`} />
        <Tile label="External bugs" value={bugs.external} color={bugs.external ? RED : GREEN} sub={`open · ${pct(bugs.escape_pct)} of recent bugs escaped`} />
        <Tile label="AI-assisted commits" value={pct(ai.commit_pct)} sub={`${tok(ai.tokens)} tokens in ${ai.sessions} sessions, 30d`} />
        <Tile label="Prod uptime" value={prod.uptime_pct == null ? "–" : `${prod.uptime_pct}%`} color={tone(prod.uptime_pct, 99.9, 99.5)} sub={`${prod.incidents} incidents in 30 days`} />
      </div>
      <div className="grid3" style={{ marginTop: 16 }}>
        <Card title="Bugs" note="open, by team">
          <div className="row" style={{ alignItems: "baseline", gap: 14 }}>
            <Big>{bugs.open}</Big><span className="k">open · {bugs.external} external</span>
            <span className="pill off" style={{ marginLeft: "auto" }} title="Share of the last 90 days' bugs that customers reported">Escape rate {pct(bugs.escape_pct)}</span>
          </div>
          {bugs.by_team.map((t) => <BarRow key={t.team} label={teamName(t.team)} value={t.internal + t.external} max={maxBug} segs={[[t.internal, INDIGO], [t.external, RED]]} />)}
          <div className="wlegend">Bars: <span><i style={{ background: INDIGO }} />Internal</span><span><i style={{ background: RED }} />External (customer-reported)</span></div>
        </Card>
        <Card title="AI usage" note="last 30 days">
          <div className="row" style={{ alignItems: "baseline", gap: 14 }}><Big>{tok(ai.tokens)}</Big><span className="k">tokens · {ai.sessions} sessions</span></div>
          <div className="k" style={{ fontWeight: 600, fontSize: 12 }}>By team</div>
          {ai.by_team.map((t) => <BarRow key={t.team} label={teamName(t.team)} value={t.tokens} max={maxTeam} text={tok(t.tokens)} />)}
          <div className="k" style={{ fontWeight: 600, fontSize: 12, marginTop: 4 }}>Top tickets</div>
          {ai.by_ticket.slice(0, 3).map((t) => <BarRow key={t.ticket} label={t.ticket} value={t.tokens} max={maxTick} text={tok(t.tokens)} />)}
        </Card>
        <Card title="Automation" note={`${au.tests} tests · ${pct(au.pass_pct)} passing`}>
          <div role="img" aria-label={`Test pyramid: ${au.pyramid.map((p) => `${p.count} ${p.type}`).join(", ")}`} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, padding: "6px 0" }}>
            {au.pyramid.map((p) => (
              <div key={p.type} style={{ width: `${28 + (72 * p.count) / maxPy}%`, background: PYRAMID_COLOR[p.type], color: p.type === "smoke" || p.type === "ui" ? "#22206B" : "#fff", borderRadius: 4, textAlign: "center", padding: "6px 0", fontSize: 13, fontWeight: 600 }}>
                {p.type === "ui" || p.type === "api" ? p.type.toUpperCase() : p.type[0].toUpperCase() + p.type.slice(1)} · {p.count}</div>))}
          </div>
          <div className="k" style={{ fontSize: 12 }}>The pyramid: many fast unit tests, fewer API and UI tests, a handful of smoke checks.</div>
        </Card>
        <Card title="CI runs" note="last 30 days">
          <div className="row" style={{ alignItems: "baseline", gap: 14 }}><Big color={tone(ci.green_pct, 90, 75)}>{pct(ci.green_pct)}</Big><span className="k">green of {ci.runs} runs · {ci.deploys} staging deploys</span></div>
          <div role="img" aria-label="Latest CI runs, oldest first" style={{ display: "flex", gap: 3, flexWrap: "wrap" }}>
            {ci.latest.map((r, i) => <span key={i} title={r} style={{ width: 14, height: 14, borderRadius: 3, background: r === "success" ? GREEN : RED }} />)}</div>
          {ci.by_job.map((j) => <BarRow key={j.name} label={j.name.split(" · ")[0]} value={j.green_pct ?? 0} max={100} text={pct(j.green_pct)} segs={[[j.green_pct ?? 0, GREEN], [100 - (j.green_pct ?? 0), "#E8B4AE"]]} />)}
        </Card>
        <Card title="Prod monitoring" note="30 days">
          {prod.services.map((s) => (
            <div key={s.service} style={{ display: "flex", alignItems: "center", gap: 10, padding: "3px 0", fontSize: 14 }}>
              <span aria-label={s.status} title={s.status} style={{ width: 10, height: 10, borderRadius: 5, background: s.status === "up" ? GREEN : AMBER, flex: "none" }} />
              <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.service}</span>
              <span className="k" style={{ width: 62, textAlign: "right" }}>{s.uptime_30d}%</span>
              <span className="k" style={{ width: 62, textAlign: "right" }}>{s.p95_ms} ms</span>
              <span className="k" style={{ width: 24, textAlign: "right" }} title="Incidents">{s.incidents_30d}</span>
            </div>))}
          <div className="k" style={{ fontSize: 12 }}>Uptime · p95 latency · incidents</div>
        </Card>
        <Card title="MRR" note={short != null && short > 0 ? `${usd(short)} short of goal` : undefined}>
          <div className="row" style={{ alignItems: "baseline", gap: 14 }}><Big>{usd(data.mrr.value)}</Big>{data.mrr.goal && <span className="k">goal {usd(data.mrr.goal)} this quarter</span>}</div>
          <Spark series={data.mrr.series} goal={data.mrr.goal} />
          <div className="k" style={{ fontSize: 13 }}>{data.customers} customers · {data.headcount.total} people</div>
        </Card>
        <Card title="Cash and runway">
          <Big>{usd(data.cash)}</Big>
          <div className="k">{data.runway_months != null ? `About ${data.runway_months} months at last month's burn` : "—"}</div>
          <div className="k">Net burn {usd(data.burn)} last month · costs {usd(data.costs)}, revenue {usd(data.mrr.value)}</div>
        </Card>
        <Card title="OKR health this quarter">
          <div role="img" aria-label={ORDER.map(([s]) => `${data.okr_counts[s] ?? 0} ${statusLabel(s)}`).join(", ")} style={{ display: "flex", height: 14, borderRadius: 6, overflow: "hidden", gap: 2, margin: "12px 0" }}>
            {ORDER.filter(([s]) => data.okr_counts[s]).map(([s, c]) => <span key={s} style={{ flex: data.okr_counts[s], background: c }} />)}
          </div>
          <div className="row">{ORDER.filter(([s]) => data.okr_counts[s]).map(([s]) => <span key={s} className={`pill ${statusClass(s)}`}>{data.okr_counts[s]} {statusLabel(s).toLowerCase()}</span>)}</div>
          {okrTotal === 0 && <p className="empty">No OKRs this quarter.</p>}
        </Card>
        <Card title="Next release">
          <Big>{data.delivery.release ?? "—"}</Big>
          <div className="k">{data.delivery.open} tickets open · {data.delivery.blocked} blocked</div>
        </Card>
      </div>
    </Page>
  );
}
