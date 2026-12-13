import { useState, type ReactNode } from "react";
import { Loading, Page } from "../Shell";
import { month, teamName } from "../format";
import { OrgFilters, useOrgFilter, type Org } from "../OrgFilters";
import { useApi } from "../useApi";
import ExecModal from "../ExecModal";
import { Ic } from "../GroupIcons";
import { Glyph } from "../Glyphs";
import ExecAutomation, { type AutoGroups, type Monthly } from "../ExecAutomation";

export type Data = {
  teams: { team: string; tests: number; pass_pct: number | null; failed: number; open_bugs: number; external: number; fix_pct: number | null; commits: number; ai_commit_pct: number | null; tokens: number }[];
  as_of: string | null;
  cs: { incidents: number; open: number; escape_pct: number | null; escalated: string[]; customers: { customer: string; open: number }[]; kinds: Record<"external" | "internal", { open: number; trend: { week: string; created: number; resolved: number }[] }> };
  health: { score: number | null; parts: { label: string; pct: number | null }[] };
  bugs: { open: number; external: number; escape_pct: number | null; by_team: { team: string; internal: number; external: number }[] };
  ai: { tokens: number; sessions: number; commit_pct: number | null; by_day: { day: string; tokens: number; attributed: number }[]; by_team: { team: string; tokens: number; attributed: number }[]; by_model: { model: string; tokens: number; attributed: number }[]; attributed_pct: number | null; by_ticket: { ticket: string; title: string; tokens: number }[]; by_person: { person: string; tokens: number; attributed: number }[] };
  automation: { tests: number; pass_pct: number | null; last_run: string | null; groups: AutoGroups; monthly: Monthly; pyramid: { type: string; count: number; passed: number; failed: number }[] };
  ci: { runs: number; failed: number; deploy_green_pct: number | null; green_pct: number | null; by_job: { name: string; runs: number; failed: number; green_pct: number | null }[]; weakest: { name: string; repo: string; green_pct: number } | null; latest: string[]; deploys: number };
  prod: { summary: { sites: number; monitors: number; issues: number; alerts_weekly: number[] } | null; uptime_pct: number | null; incidents: number; services: { service: string; status: string; uptime_30d: number; p95_ms: number; incidents_30d: number }[] };
  org: Org; synced_at: string | null;
};

const GREEN = "#2E7D5B", RED = "#B42318", AMBER = "#D9A400", INDIGO = "#4F46E5";
const pct = (n: number | null | undefined) => (n == null ? "–" : `${n}%`);
const tok = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : `${Math.round(n / 1000)}k`);
const tone = (p: number | null, good: number, ok: number) => (p == null ? undefined : p >= good ? GREEN : p >= ok ? AMBER : RED);
// the widgets each KPI tile is made from: clicking a tile highlights them, clicking its number opens the modal
const BELONGS: Record<string, string[]> = { health: ["Automation", "CI runs", "Prod monitoring"], automation: ["Automation"], ci: ["CI runs"], bugs: ["CS Issues"], ai: ["AI usage"], prod: ["Prod monitoring"] };
type S = "good" | "watch" | "act";
const grade = (p: number | null, good: number, ok: number): S | undefined => (p == null ? undefined : p >= good ? "good" : p >= ok ? "watch" : "act");

/** One card: title and a status pill, a big number with one line of meaning, then a picture that fills what is left. */
const Card = ({ title, heading, icon, window, big, bigColor, line, className, lit, onOpen, children }: { title: string; heading?: string; icon: string; window: string; onOpen: () => void; big: ReactNode; bigColor?: string; line: ReactNode; className: string; lit: boolean | null; children?: ReactNode }) => (
  <section className={`card excard ${className}`} aria-label={title} style={{ transition: "opacity .15s, box-shadow .15s", opacity: lit === false ? 0.45 : 1, boxShadow: lit ? `0 0 0 3px ${INDIGO}` : undefined }}>
    <div className="row" style={{ justifyContent: "space-between", flexWrap: "nowrap" }}><b style={{ display: "inline-flex", alignItems: "center", gap: 7 }}><Glyph k={icon} size={17} />{heading ?? title}</b><span className="pill" title="Period of data shown" style={{ background: "#eceafb", color: "#4338ca" }}>{window}</span></div>
    <div><button className="v bignum" title="Click for the numbers behind this" onClick={onOpen} style={{ color: bigColor, lineHeight: 1.1 }}>{big}</button><div className="k" style={{ fontSize: 13, marginTop: 2 }}>{line}</div></div>
    {children}
  </section>
);

/** A KPI tile: clicking the tile lights up the widgets it is made from; clicking its number opens the numbers behind it. */
const Tile = ({ label, value, sub, color, title, on, onClick, onOpen }: { label: string; value: ReactNode; sub: string; color?: string; title?: string; on: boolean; onClick: () => void; onOpen: () => void }) => (
  <div className="card tile tilebtn" role="button" tabIndex={0} title={title ?? "Click to highlight its widgets"} aria-pressed={on} onClick={onClick}
    onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) onClick(); }} style={{ boxShadow: on ? `0 0 0 3px ${INDIGO}` : undefined, cursor: "pointer" }}>
    <div className="k">{label}</div>
    <button className="v bignum" title="Click for the numbers behind this" onClick={(e) => { e.stopPropagation(); onOpen(); }} style={{ color }}>{value}</button>
    <div className="k" style={{ fontSize: 13 }}>{sub}</div>
  </div>
);

export default function ExecPulse() {
  const f = useOrgFilter();
  const [tile, setTile] = useState<string | null>(null);
  const [aiBy, setAiBy] = useState<"team" | "ticket" | "person" | "model">("team");
  const [kind, setKind] = useState<"external" | "internal">("external");  // which bugs the bugs tile and the CS Issues widget show
  const [modal, setModal] = useState<string | null>(null);
  const pick = (id: string) => { setTile(id); setModal(id); };  // the number: open the modal (and keep the widgets lit behind it)
  const mark = (id: string) => setTile((t) => (t === id ? null : id));  // the tile: just light up its widgets
  const lit = (title: string) => (tile ? BELONGS[tile].includes(title) : null);
  const { data, error } = useApi<Data>(`/api/exec?${f.query}`);
  if (!data) return <Page title="Executive Pulse" wide><Loading error={error} /></Page>;
  const { bugs, cs, ai, automation: au, ci, prod, health } = data;
  const bad = prod.services.filter((s) => s.status !== "up").length;
  const k = cs.kinds[kind], ext = kind === "external";
  const maxTrend = Math.max(1, ...k.trend.flatMap((t) => [t.created, t.resolved]));
  const maxDay = Math.max(1, ...ai.by_day.map((d) => d.tokens));
  return (
    <Page title="Executive Pulse" wide>
      <OrgFilters org={data.org} f={f} />
      <div className="dtiles" aria-label="Key numbers">
        <Tile on={tile === "health"} onClick={() => mark("health")} onOpen={() => pick("health")} label="Health score" value={health.score ?? "–"} color={tone(health.score, 85, 70)} sub="of 100" title={`The average of: ${health.parts.map((p) => `${p.label} ${pct(p.pct)}`).join(", ")}`} />
        <Tile on={tile === "automation"} onClick={() => mark("automation")} onOpen={() => pick("automation")} label="Automation pass" value={pct(au.pass_pct)} color={tone(au.pass_pct, 95, 85)} sub={`of ${au.tests} tests, latest run`} />
        <div className="card tile tilebtn" role="button" tabIndex={0} aria-pressed={tile === "bugs"} onClick={() => mark("bugs")} onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) mark("bugs"); }} style={{ boxShadow: tile === "bugs" ? `0 0 0 3px ${INDIGO}` : undefined, cursor: "pointer" }}>
          <div className="row" style={{ justifyContent: "space-between", flexWrap: "nowrap" }}>
            <span className="k">{ext ? "External bugs" : "Internal bugs"}</span>
            <span role="group" aria-label="Bug type" style={{ display: "inline-flex", border: "1px solid var(--line)", borderRadius: 999, overflow: "hidden" }}>
              {(["external", "internal"] as const).map((x) => <button key={x} aria-pressed={kind === x} onClick={() => setKind(x)} style={{ border: 0, font: "inherit", fontSize: 11, padding: "2px 8px", cursor: "pointer", background: kind === x ? INDIGO : "transparent", color: kind === x ? "#fff" : "inherit" }}>{x === "external" ? "Ext" : "Int"}</button>)}
            </span>
          </div>
          <button className="v bignum" title="Click for the numbers behind this" onClick={(e) => { e.stopPropagation(); pick("bugs"); }} style={{ color: ext && k.open ? RED : undefined }}>{k.open}</button>
          <div className="k" style={{ fontSize: 13 }}>{cs.kinds.internal.open} internal · {cs.kinds.external.open} external, open</div>
        </div>
        <Tile on={tile === "ai"} onClick={() => mark("ai")} onOpen={() => pick("ai")} label="AI attribution" value={pct(ai.commit_pct)} sub="of commits are attributed, last 30 days" />
        <Tile on={tile === "prod"} onClick={() => mark("prod")} onOpen={() => pick("prod")} label="Prod uptime" value={prod.uptime_pct == null ? "–" : `${prod.uptime_pct}%`} color={tone(prod.uptime_pct, 99.9, 99.5)} sub={`${prod.incidents} incidents in 30 days`} />
      </div>
      <div className="exgrid">
        <Card className="ex4 exr1" title="CS Issues" heading={ext ? "CS Issues" : "Internal Issues"} icon="bug" onOpen={() => pick("bugs")} lit={lit("CS Issues")} window="60d" big={`${k.open} open`} line={ext ? "customer-reported bugs, incidents and escalations" : "bugs found by our own teams, and incidents"}>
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
        <Card className="ex4 exr1" title="CI runs" icon="ci" onOpen={() => pick("ci")} lit={lit("CI runs")} window="30d" big={`${ci.runs} runs`} line={ci.runs ? `${ci.deploys} staging deploys, ${pct(ci.deploy_green_pct)} green, last 30 days` : "last 30 days"}>
          {!ci.runs ? <div className="k" style={{ padding: "24px 0" }}>No CI jobs belong to the teams selected.</div> : (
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
          )}
</Card>
        <Card className="ex4 exr1" title="Prod monitoring" icon="monitor" onOpen={() => pick("prod")} lit={lit("Prod monitoring")} window="30d" big={prod.services.length ? `${prod.services.length - bad} of ${prod.services.length} healthy` : "No services"}
          line={prod.services.length ? `${prod.uptime_pct ?? "–"}% uptime · ${prod.incidents} ${prod.incidents === 1 ? "incident" : "incidents"}, last 30 days` : "none owned by the teams selected"}>
          {prod.summary && (() => {
            const m = prod.summary, w = m.alerts_weekly, last = w[w.length - 1] ?? 0, before = w[w.length - 2], maxW = Math.max(1, ...w);
            const delta = before ? Math.round((100 * (last - before)) / before) : null;
            const box = (label: string, v: ReactNode, sub: ReactNode, extra?: ReactNode) => (
              <div style={{ background: "var(--line-2)", borderRadius: 8, padding: "6px 10px", minWidth: 0 }}>
                <div className="k" style={{ fontSize: 11 }}>{label}</div><div style={{ fontFamily: "var(--font-display)", fontSize: 20, fontWeight: 600, lineHeight: 1.1 }}>{v}</div>
                <div className="k" style={{ fontSize: 11 }}>{sub}</div>{extra}
              </div>);
            return (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                {box("Sites", m.sites, "monitored")}
                {box("Monitors", m.monitors, `across all ${m.sites} sites`)}
                {box("Issues", m.issues, "found by the runs, 30 days")}
                {box("Alerts", last, <>to on-call, last week{delta != null && <b style={{ color: delta > 0 ? RED : GREEN }}> {delta > 0 ? "▲" : "▼"} {Math.abs(delta)}%</b>}</>,
                  <div role="img" aria-label={`Alerts per week, oldest first: ${w.join(", ")}`} style={{ display: "flex", alignItems: "flex-end", gap: 3, height: 16, marginTop: 3 }}>
                    {w.map((n, i) => <span key={i} title={`${n} alerts`} style={{ flex: 1, height: `${(100 * n) / maxW}%`, background: i === w.length - 1 ? AMBER : "#F0DC8C", borderRadius: 2 }} />)}</div>)}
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
        <Card className="ex8 exr1" title="Automation" icon="automation" onOpen={() => pick("automation")} lit={lit("Automation")} window="latest run" big={`${pct(au.pass_pct)} passing`} bigColor={tone(au.pass_pct, 95, 85)} line={`${au.tests} tests in the latest nightly run, split by type, category, initiative and team`}>
          <ExecAutomation pyramid={au.pyramid} groups={au.groups} monthly={au.monthly} />
        </Card>
        <Card className="ex4 exr1" title="AI usage" icon="ai" onOpen={() => pick("ai")} window="30d" lit={lit("AI usage")} big={tok(ai.tokens)} line={`tokens in ${ai.sessions} sessions, last 30 days · ${pct(ai.commit_pct)} of commits AI-attributed`}>
          <div className="k" style={{ fontWeight: 600, fontSize: 12 }}>Tokens per day, last 14 days</div>
          <div role="img" aria-label={`Tokens per day: ${ai.by_day.map((d) => `${d.day} ${tok(d.tokens)}`).join(", ")}`} style={{ flex: 1, minHeight: 60, display: "flex", alignItems: "flex-end", gap: 4 }}>
            {ai.by_day.map((d) => (
              <span key={d.day} title={`${d.day}: ${tok(d.tokens)}, ${tok(d.attributed)} attributed`} style={{ flex: 1, height: `${Math.max(3, (100 * d.tokens) / maxDay)}%`, display: "flex", flexDirection: "column-reverse", borderRadius: "2px 2px 0 0", overflow: "hidden", background: d.tokens ? undefined : "#EDE8E0" }}>
                {d.attributed > 0 && <span style={{ flex: d.attributed, background: GREEN }} />}{d.tokens - d.attributed > 0 && <span style={{ flex: d.tokens - d.attributed, background: AMBER }} />}
              </span>))}
          </div>
          {(() => {
            const rows: { k: string; label: string; tokens: number; attr: number }[] = aiBy === "team" ? ai.by_team.map((t) => ({ k: t.team, label: teamName(t.team), tokens: t.tokens, attr: t.attributed }))
              : aiBy === "ticket" ? ai.by_ticket.map((t) => ({ k: t.ticket, label: t.ticket, tokens: t.tokens, attr: t.tokens }))
                : aiBy === "model" ? ai.by_model.map((t) => ({ k: t.model, label: t.model, tokens: t.tokens, attr: t.attributed })) : ai.by_person.map((t) => ({ k: t.person, label: t.person, tokens: t.tokens, attr: t.attributed }));
            const max = Math.max(1, ...rows.map((r) => r.tokens));
            return (<>
              <div className="row" style={{ flexWrap: "nowrap" }}>
                <span className="k" style={{ fontWeight: 600, fontSize: 12 }}>Tokens by {aiBy}</span>
                <span className="seg" role="group" aria-label="Group AI usage by">
                  {([["team", "Team", "team"], ["ticket", "Ticket", "type"], ["person", "Person", "person"], ["model", "Model", "service"]] as const).map(([id, l, ic]) => <button key={id} aria-pressed={aiBy === id} aria-label={l} title={`Group by ${l.toLowerCase()}`} onClick={() => setAiBy(id)}><Ic n={ic} /></button>)}
                </span>
              </div>
              <div className="wscroll fixedrows" style={{ height: 5 * 34, flex: "none" }}>
                {rows.map((r) => (
                  <div className="wrow" key={r.k} style={{ cursor: "default", height: 34 }}>
                    <span className="wl rowmain" style={{ width: 130, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={r.label}>{r.label}</span><b className="wn" style={{ width: 44 }}>{tok(r.tokens)}</b>
                    <span className="wbar" style={{ height: 8 }}><span className="wfill" style={{ width: `${(100 * r.tokens) / max}%` }}>{r.attr > 0 && <span style={{ flex: r.attr, background: GREEN }} />}{r.tokens - r.attr > 0 && <span style={{ flex: r.tokens - r.attr, background: AMBER }} />}</span></span>
                  </div>))}
              </div>
              <div className="wlegend" aria-label="Bar colours show AI attribution"><span>Bars show AI attribution:</span><span><i style={{ background: GREEN }} />Attributed to a ticket</span><span><i style={{ background: AMBER }} />Not attributed</span></div></>);
          })()}
        </Card>
      </div>
      {modal && <ExecModal id={modal} data={data} onClose={() => setModal(null)} />}
    </Page>
  );
}
