import { useState } from "react";
import { teamName } from "./format";

type Row = { k: string; usd: number };
export type Aws = { month: string | null; total: number; previous: number | null; series: { month: string; usd: number }[]; by: Record<"category" | "owner" | "service", Row[]> };

const DIMS: [keyof Aws["by"], string][] = [["category", "Type"], ["owner", "Owner"], ["service", "Service"]];
const COLOR: Record<string, string> = { compute: "#4F46E5", storage: "#2E7D5B", network: "#D9A400" };
const k$ = (n: number) => `$${(n / 1000).toFixed(1)}k`;
const monthName = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString("en-GB", { month: "long", year: "numeric" });

/** AWS spend for the latest closed month: by type (compute, storage, network), owning team or AWS service, with a six-month trend. */
export function AwsSpend({ aws }: { aws?: Aws }) {
  const [dim, setDim] = useState<keyof Aws["by"]>("category");
  if (!aws || !aws.month) return null;
  const rows = aws.by[dim], max = Math.max(1, ...rows.map((r) => r.usd));
  const delta = aws.previous ? Math.round((100 * (aws.total - aws.previous)) / aws.previous) : null;
  const top = Math.max(...aws.series.map((s) => s.usd));
  return (
    <section className="card widget" aria-label="AWS spend" style={{ alignSelf: "start" }}>
      <div className="row" style={{ marginBottom: 8, flexWrap: "nowrap" }}>
        <b>AWS spend</b><span title="The latest closed month" style={{ fontSize: 12, fontWeight: 600, color: "#2E7D5B", background: "#E3F1E9", borderRadius: 10, padding: "1px 8px", alignSelf: "center" }}>{monthName(aws.month)}</span>
        <span className="seg" role="group" aria-label="Group AWS spend by" style={{ gap: 2 }}>
          {DIMS.map(([id, label]) => <button key={id} aria-pressed={dim === id} title={`Group by ${label.toLowerCase()}`} onClick={() => setDim(id)} style={{ width: "auto", padding: "0 8px", fontSize: 12 }}>{label}</button>)}
        </span>
      </div>
      <div className="row" style={{ alignItems: "flex-end", justifyContent: "space-between", gap: 12, marginBottom: 6 }}>
        <div><div className="v">{k$(aws.total)}</div>
          <div className="k" style={{ fontSize: 13 }}>{delta == null ? "" : `${delta >= 0 ? "+" : ""}${delta}% vs the month before`}</div></div>
            </div>
      {rows.map((r) => (
        <div key={r.k} style={{ display: "flex", alignItems: "center", gap: 10, padding: "3px 0" }}>
          <span className="wl" style={{ width: 110, flex: "none", textTransform: dim === "category" ? "capitalize" : undefined }}>{dim === "owner" ? teamName(r.k) : r.k}</span>
          <span className="wbar"><span className="wfill" style={{ width: `${(100 * r.usd) / max}%`, background: dim === "category" ? COLOR[r.k] : "#4F46E5" }} /></span>
          <b className="wn" style={{ minWidth: 48, textAlign: "right" }}>{k$(r.usd)}</b>
        </div>))}
      <div className="k" style={{ fontWeight: 600, fontSize: 12, margin: "12px 0 4px" }}>Last six months</div>
      <div role="img" aria-label={`Monthly AWS spend: ${aws.series.map((s) => `${monthName(s.month)} ${k$(s.usd)}`).join(", ")}`} style={{ display: "flex", alignItems: "flex-end", gap: 8, height: 96 }}>
        {aws.series.map((s) => (
          <div key={s.month} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-end", height: "100%", gap: 3 }}>
            <span className="k" style={{ fontSize: 11 }}>{k$(s.usd)}</span>
            <span style={{ width: "100%", height: `${(100 * s.usd) / top * 0.6}%`, background: s.month === aws.month ? "#4F46E5" : "#C7C2F5", borderRadius: 3 }} />
            <span className="k" style={{ fontSize: 11 }}>{new Date(`${s.month}-01T00:00:00`).toLocaleDateString("en-GB", { month: "short" })}</span>
          </div>))}
      </div>
      <div className="k" style={{ fontSize: 12, borderTop: "1px solid var(--line-2)", marginTop: 8, paddingTop: 8 }}>Fictional demo data. Owner is the team that runs the service.</div>
    </section>
  );
}
