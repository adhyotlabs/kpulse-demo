import { Loading, Page } from "../Shell";
import { ago, month, statusClass, statusLabel, usd } from "../format";
import { useApi } from "../useApi";

type Data = { as_of: string | null; mrr: { value: number | null; goal: number | null; series: { month: string; value: number }[] };
  burn: number | null; costs: number | null; cash: number | null; runway_months: number | null;
  headcount: { total: number; by_company: Record<string, number> }; customers: number; okr_counts: Record<string, number>;
  delivery: { release: string | null; open: number; blocked: number }; ai_rollout: { teams_with_ai: number; teams: string[]; teams_total: number };
  synced_at: string | null };

const ORDER: [string, string][] = [["done", "#3B3FB6"], ["on_track", "#2E7D5B"], ["at_risk", "#F2B233"], ["off_track", "#A83232"]];

function Spark({ series, goal }: { series: { month: string; value: number }[]; goal: number | null }) {
  if (series.length < 2) return null;
  const vals = series.map((s) => s.value);
  const lo = Math.min(...vals) * 0.97, hi = Math.max(goal ?? 0, ...vals) * 1.02;
  const y = (v: number) => 90 - ((v - lo) / (hi - lo)) * 80;
  const x = (i: number) => (i / (series.length - 1)) * 300;
  const label = series.map((s) => `${month(s.month)}: ${usd(s.value)}`).join(", ");
  return (
    <svg width="300" height="104" viewBox="-8 -8 316 120" role="img" aria-label={`MRR by month: ${label}${goal ? `. Goal ${usd(goal)}` : ""}`}>
      {goal && <><line x1="0" y1={y(goal)} x2="300" y2={y(goal)} stroke="#A83232" strokeWidth="1.5" strokeDasharray="5 4" />
        <text x="300" y={y(goal) - 6} textAnchor="end" fontSize="12" fill="#8F2A2A">goal {usd(goal)}</text></>}
      <polyline points={series.map((s, i) => `${x(i)},${y(s.value)}`).join(" ")} fill="none" stroke="#3B3FB6" strokeWidth="2.5" strokeLinejoin="round" />
      <circle cx="300" cy={y(vals[vals.length - 1])} r="4" fill="#3B3FB6" />
      <text x="0" y="110" fontSize="12" fill="#756C64">{month(series[0].month).slice(0, 3)}</text>
      <text x="300" y="110" textAnchor="end" fontSize="12" fill="#756C64">{month(series[series.length - 1].month).slice(0, 3)}</text>
    </svg>
  );
}

export default function ExecPulse() {
  const { data, error } = useApi<Data>("/api/exec");
  if (!data) return <Page title="Executive Pulse"><Loading error={error} /></Page>;
  const okrTotal = Object.values(data.okr_counts).reduce((a, b) => a + b, 0);
  const short = data.mrr.goal && data.mrr.value ? data.mrr.goal - data.mrr.value : null;
  return (
    <Page title="Executive Pulse" intro={`The numbers that matter. Finance as of the end of ${month(data.as_of)} · ${ago(data.synced_at)}.`}>
      <div className="grid3">
        <section className="card" style={{ gridColumn: "span 2" }} aria-labelledby="w-mrr">
          <div id="w-mrr" className="k" style={{ fontWeight: 600 }}>MRR</div>
          <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-end" }}>
            <div><div className="v">{usd(data.mrr.value)}</div>
              {data.mrr.goal && <div className="k">Goal {usd(data.mrr.goal)} this quarter</div>}
              {short != null && short > 0 && <span className="pill off" style={{ marginTop: 6 }}>{usd(short)} short</span>}</div>
            <Spark series={data.mrr.series} goal={data.mrr.goal} />
          </div>
        </section>
        <W title="Cash and runway" value={usd(data.cash)} note={data.runway_months != null ? `About ${data.runway_months} months at last month's burn` : "—"} />
        <W title="Net burn" value={usd(data.burn)} note={`Last month · costs ${usd(data.costs)}, revenue ${usd(data.mrr.value)}`} />
        <W title="Headcount" value={String(data.headcount.total)} note={Object.entries(data.headcount.by_company).map(([c, n]) => `${n} in ${c === "us" ? "Kpal Inc. (US)" : "Kpal Technologies (Bengaluru)"}`).join(" · ")} />
        <W title="Customers" value={String(data.customers)} />
        <section className="card" aria-labelledby="w-okr">
          <div id="w-okr" className="k" style={{ fontWeight: 600 }}>OKR health this quarter</div>
          <div role="img" aria-label={ORDER.map(([s]) => `${data.okr_counts[s] ?? 0} ${statusLabel(s)}`).join(", ")} style={{ display: "flex", height: 14, borderRadius: 6, overflow: "hidden", gap: 2, margin: "12px 0" }}>
            {ORDER.filter(([s]) => data.okr_counts[s]).map(([s, c]) => <span key={s} style={{ flex: data.okr_counts[s], background: c }} />)}
          </div>
          <div className="row">{ORDER.filter(([s]) => data.okr_counts[s]).map(([s]) => <span key={s} className={`pill ${statusClass(s)}`}>{data.okr_counts[s]} {statusLabel(s).toLowerCase()}</span>)}</div>
          {okrTotal === 0 && <p className="empty">No OKRs this quarter.</p>}
        </section>
        <W title="Next release" value={data.delivery.release ?? "—"} note={`${data.delivery.open} tickets open · ${data.delivery.blocked} blocked`} />
        <W title="AI rollout" value={`${data.ai_rollout.teams_with_ai} of ${data.ai_rollout.teams_total}`}
          note={`teams with AI-assisted commits in the last 30 days${data.ai_rollout.teams.length ? ` (${data.ai_rollout.teams.join(", ")})` : ""}`} />
        <W title="Service health" value="Not connected yet" note="Comes from the status page and GoAlert" />
      </div>
    </Page>
  );
}

function W({ title, value, note }: { title: string; value: string; note?: string }) {
  return (
    <section className="card">
      <div className="k" style={{ fontWeight: 600 }}>{title}</div>
      <div className="v" style={{ fontSize: value.length > 10 ? 20 : 32, margin: "6px 0" }}>{value}</div>
      {note && <div className="k">{note}</div>}
    </section>
  );
}
