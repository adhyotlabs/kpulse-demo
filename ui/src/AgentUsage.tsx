import { useState } from "react";
import { Ic } from "./GroupIcons";

export type Agents = {
  today_tokens: number; week_tokens: number; total_tokens: number; session_pct: number | null; week_pct: number | null; limit: number;
  by_character: { character: string; tokens: number; sessions: number }[]; by_ticket: { ticket: string; tokens: number; sessions: number }[];
  latest: { at: string; character: string; ticket: string; pr: string | null }[];
};
const ROWS = 5;  // a fixed window, like the other widgets: the list scrolls instead of making the widget longer
const n = (v: number) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e4 ? `${Math.round(v / 1000)}k` : v.toLocaleString("en-GB"));
const GROUPS = [["character", "Character", "person"], ["ticket", "Ticket", "type"], ["latest", "Latest runs", "time"]] as const;
const when = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/** Tokens the initiative agents used. Group by character or ticket, or see the latest runs; the plan's session and week % sit in the subtitle. */
export function AgentUsage({ usage }: { usage?: Agents }) {
  const [g, setG] = useState<(typeof GROUPS)[number][0]>("character");
  if (!usage || usage.latest.length === 0) return <section className="card widget" aria-label="Agent usage"><b>Agent usage</b><div className="k" style={{ padding: "8px 0" }}>No agent runs yet.</div></section>;
  const rows = g === "character" ? usage.by_character.map((r) => ({ label: r.character, tokens: r.tokens, tip: `${r.sessions} sessions` })) : usage.by_ticket.map((r) => ({ label: r.ticket, tokens: r.tokens, tip: `${r.sessions} sessions` }));
  const max = Math.max(1, ...rows.map((r) => r.tokens));
  return (
    <section className="card widget" aria-label="Agent usage" style={{ alignSelf: "start" }}>
      <div className="row" style={{ marginBottom: 8, flexWrap: "nowrap" }}>
        <b>Agent usage</b>
        <span className="seg" role="group" aria-label="Group agent usage by">
          {GROUPS.map(([id, label, icon]) => <button key={id} aria-pressed={g === id} aria-label={label} title={id === "latest" ? "Latest runs" : `Group by ${label.toLowerCase()}`} onClick={() => setG(id)}><Ic n={icon} /></button>)}
        </span>
      </div>
      <div className="k" style={{ fontSize: 13, margin: "-2px 0 8px" }} title={`The job starts no new session once the current session reaches ${usage.limit}%`}>
        {n(usage.today_tokens)} today · {n(usage.week_tokens)} this week · session {usage.session_pct ?? "?"}% · week {usage.week_pct ?? "?"}%</div>
      <div className="wscroll fixedrows" style={{ height: ROWS * 28 }}>
        {g === "latest"
          ? usage.latest.map((r) => (
            <div className="wrow" key={r.at + r.ticket} style={{ cursor: "default" }}>
              <span className="wl rowmain" style={{ width: "auto", flex: 1 }}>{r.character} · {r.ticket}</span>
              <span className="k">{when(r.at)}</span>
              {r.pr ? <a className="lnk" href={r.pr} target="_blank" rel="noreferrer">PR</a> : <span className="k">no PR</span>}
            </div>))
          : rows.map((r) => (
            <div className="wrow" key={r.label} style={{ cursor: "default" }} title={r.tip}>
              <span className="wl rowmain">{r.label}</span><b className="wn" style={{ width: 40 }}>{n(r.tokens)}</b>
              <span className="wbar"><span className="wfill" style={{ width: `${(100 * r.tokens) / max}%`, background: "#4F46E5" }} /></span>
            </div>))}
      </div>
      <div className="row" style={{ borderTop: "1px solid var(--line-2)", marginTop: 10, paddingTop: 8, flexWrap: "nowrap" }}>
        <span className="k">Total tokens</span><b style={{ marginLeft: "auto" }}>{n(usage.total_tokens)}</b>
      </div>
    </section>);
}
