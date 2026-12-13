export type Agents = {
  today_tokens: number; week_tokens: number; total_tokens: number; session_pct: number | null; week_pct: number | null; limit: number;
  by_character: { character: string; tokens: number; sessions: number }[]; by_ticket: { ticket: string; tokens: number; sessions: number }[];
  latest: { at: string; character: string; ticket: string; pr: string | null }[];
};
const TOP = 8;
const n = (v: number) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e4 ? `${Math.round(v / 1000)}k` : v.toLocaleString("en-GB"));  // demo: compact, so big numbers fit beside the bar
const Split = ({ rows, name }: { rows: { tokens: number; sessions: number; [k: string]: any }[]; name: string }) => {
  const max = Math.max(1, ...rows.map((r) => r.tokens));
  return <>{rows.slice(0, TOP).map((r) => (
    <div className="wrow" key={r[name]}>
      <span className="wl rowmain">{r[name]}</span><b className="wn" title={`${r.sessions} sessions`}>{n(r.tokens)}</b>
      <span className="wbar"><span className="wfill" style={{ width: `${(100 * r.tokens) / max}%`, background: "#4F46E5" }} /></span>
    </div>))}</>;
};
const Meter = ({ label, pct, limit }: { label: string; pct: number | null; limit: number }) => (
  <div className="wrow" title={`The job starts no new session once the current session reaches ${limit}%`}>
    <span className="wl rowmain">{label}</span><b className="wn">{pct === null ? "unknown" : `${pct}%`}</b>
    <span className="wbar" style={{ position: "relative" }}>
      <span className="wfill" style={{ width: `${Math.min(100, pct ?? 0)}%`, background: (pct ?? 0) >= limit ? "#B42318" : "#2E7D5B" }} />
      <i aria-label={`Stop at ${limit}%`} style={{ position: "absolute", left: `${limit}%`, top: -2, bottom: -2, width: 2, background: "var(--ink)" }} />
    </span>
  </div>);

/** Tokens the initiative agents used: today and this week, the plan's session and week %, by character and ticket, latest runs. */
export function AgentUsage({ usage }: { usage?: Agents }) {
  if (!usage || usage.latest.length === 0) return <section className="card widget" aria-label="Agent usage"><b>Agent usage</b><div className="k" style={{ padding: "8px 0" }}>No agent runs yet.</div></section>;
  return (
    <section className="card widget" aria-label="Agent usage">
      <b>Agent usage</b>
      <div className="k" style={{ fontSize: 13, margin: "2px 0 8px" }}>{n(usage.today_tokens)} tokens today · {n(usage.week_tokens)} this week</div>
      <Meter label="Session" pct={usage.session_pct} limit={usage.limit} />
      <Meter label="Week" pct={usage.week_pct} limit={usage.limit} />
      <div className="k" style={{ margin: "10px 0 4px" }}>By character</div><Split rows={usage.by_character} name="character" />
      <div className="k" style={{ margin: "10px 0 4px" }}>By ticket</div><Split rows={usage.by_ticket} name="ticket" />
      <div className="k" style={{ margin: "10px 0 4px" }}>Latest runs</div>
      {usage.latest.map((r) => (
        <div className="wrow" key={r.at + r.ticket}>
          <span className="wl rowmain">{r.character} · {r.ticket}</span>
          <span className="k">{new Date(r.at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
          {r.pr ? <a className="lnk" href={r.pr} target="_blank" rel="noreferrer">PR</a> : <span className="k">no PR</span>}
        </div>))}
    </section>);
}
