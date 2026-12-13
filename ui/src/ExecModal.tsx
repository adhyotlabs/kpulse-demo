import { useEffect, type ReactNode } from "react";
import { teamName } from "./format";
import type { Data } from "./pages/ExecPulse";
import { TYPE_LABEL, WithGlyph } from "./Glyphs";

const GREEN = "#2E7D5B", RED = "#B42318", AMBER = "#D9A400";
const tone = (p: number | null | undefined, good: number, ok: number) => (p == null ? undefined : p >= good ? GREEN : p >= ok ? AMBER : RED);
const pc = (n: number | null | undefined) => (n == null ? "–" : `${n}%`);
const tok = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : `${Math.round(n / 1000)}k`);

const Table = ({ head, rows }: { head: string[]; rows: ReactNode[][] }) => (
  <table className="itable" style={{ width: "100%" }}>
    <thead><tr>{head.map((h, i) => <th key={h} style={{ textAlign: i ? "right" : "left" }}>{h}</th>)}</tr></thead>
    <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} style={{ textAlign: j ? "right" : "left" }}>{c}</td>)}</tr>)}</tbody>
  </table>
);
const C = ({ v, c }: { v: ReactNode; c?: string }) => <b style={{ color: c }}>{v}</b>;

export default function ExecModal({ id, data, onClose }: { id: string; data: Data; onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  const { teams, health, bugs, cs, ai, automation: au, ci, prod } = data;
  const note = (t: string) => <p className="k" style={{ margin: 0, fontSize: 13 }}>{t}</p>;
  const byTeam = (head: string[], row: (t: Data["teams"][number]) => ReactNode[]) => <Table head={["Team", ...head]} rows={teams.map((t) => [teamName(t.team), ...row(t)])} />;
  const BODY: Record<string, [string, string, ReactNode]> = {
    health: [`Health score ${health.score ?? "–"}`, "How the score is built, and how each team is doing", <>
      <Table head={["Part", "Now", "What it measures"]} rows={health.parts.map((p) => [p.label, <C v={pc(p.pct)} c={tone(p.pct, 90, 75)} />,
        p.label === "Test pass" ? `Latest nightly run, ${au.tests} tests` : p.label === "CI green" ? `${ci.runs} CI runs, last 30 days` : `Average of ${prod.services.length} services, 30 days`])} />
      {note(`The score is the plain average of these three (${health.score ?? "–"}). CI and prod are shared by every team, so only the rest is split by team below.`)}
      <h3 style={{ margin: "6px 0 0" }}>By team</h3>
      {byTeam(["Test pass", "Open bugs", "Bugs fixed, 60d", "AI commits"], (t) => [<C v={pc(t.pass_pct)} c={tone(t.pass_pct, 95, 85)} />, t.open_bugs, <C v={pc(t.fix_pct)} c={tone(t.fix_pct, 85, 70)} />, pc(t.ai_commit_pct)])}</>],
    automation: [`Automation pass ${pc(au.pass_pct)}`, `${au.tests} tests in the latest run, by team`, <>
      {byTeam(["Tests", "Pass", "Failed"], (t) => [t.tests, <C v={pc(t.pass_pct)} c={tone(t.pass_pct, 95, 85)} />, t.failed || "–"])}
      <p className="k" style={{ margin: 0, fontSize: 13, display: "flex", flexWrap: "wrap", gap: "4px 14px" }}>By type: {au.pyramid.map((p) => <WithGlyph key={p.type} k={p.type} size={14}>{TYPE_LABEL[p.type] ?? p.type} {p.count}</WithGlyph>)}</p></>],
    bugs: [`Bugs open: ${cs.kinds.internal.open} internal, ${cs.kinds.external.open} external`, "Customer-reported bugs still open, and open bugs by team", <>
      <Table head={["Customer", "Open bugs", ""]} rows={cs.customers.map((c) => [c.customer, c.open, c.open >= 2 ? <C v="escalated" c={RED} /> : ""])} />
      <h3 style={{ margin: "6px 0 0" }}>By team</h3>
      {byTeam(["Open bugs", "Customer-reported", "Bugs fixed, 60d"], (t) => [t.open_bugs, t.external ? <C v={t.external} c={RED} /> : "–", <C v={pc(t.fix_pct)} c={tone(t.fix_pct, 85, 70)} />])}
      {note(`${bugs.open} bugs open in all, defect escape rate ${pc(bugs.escape_pct)} over 60 days.`)}</>],
    ai: [`AI-assisted commits ${pc(ai.commit_pct)}`, "Commits and AI tokens by team, last 30 days", <>
      {byTeam(["Commits", "AI-assisted", "AI tokens"], (t) => [t.commits, pc(t.ai_commit_pct), t.tokens ? tok(t.tokens) : "–"])}
      <h3 style={{ margin: "6px 0 0" }}>Top tickets by tokens</h3>
      <Table head={["Ticket", "Tokens"]} rows={ai.by_ticket.map((t) => [`${t.ticket}${t.title ? ` · ${t.title}` : ""}`, tok(t.tokens)])} /></>],
    prod: [`Prod uptime ${prod.uptime_pct ?? "–"}%`, `${prod.incidents} incidents in 30 days, by service`, 
      <Table head={["Service", "Status", "Uptime 30d", "p95", "Incidents"]} rows={prod.services.map((s) => [s.service, <C v={s.status} c={s.status === "up" ? GREEN : AMBER} />, <C v={`${s.uptime_30d}%`} c={tone(s.uptime_30d, 99.9, 99.5)} />, `${s.p95_ms} ms`, s.incidents_30d || "–"])} />],
    ci: [`CI runs ${pc(ci.green_pct)} green`, `${ci.runs} runs and ${ci.deploys} staging deploys, last 30 days, by job`,
      <Table head={["Job", "Runs", "Green"]} rows={ci.by_job.map((j) => [j.name, j.runs, <C v={pc(j.green_pct)} c={tone(j.green_pct, 90, 75)} />])} />],
  };
  const [title, sub, body] = BODY[id];
  return (
    <div className="mback" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} style={{ flexBasis: 760, minHeight: 0 }}>
        <div className="mhead">
          <div style={{ flex: 1 }}><h2 style={{ margin: 0 }}>{title}</h2><div className="k">{sub}</div></div>
          <button className="btn" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <div className="mbody">{body}</div>
      </div>
    </div>
  );
}
