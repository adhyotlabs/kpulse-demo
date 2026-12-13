import { useState } from "react";
import { Ic } from "./GroupIcons";
import { teamName } from "./format";

type Row = { k: string; usd: number };
export type Aws = { month: string | null; total: number; previous: number | null; series: { month: string; usd: number }[]; by: Record<"category" | "owner" | "service", Row[]> };

const DIMS = [["category", "Type", "category"], ["owner", "Owner", "team"], ["service", "Service", "service"]] as const;
const COLOR: Record<string, string> = { compute: "#4F46E5", storage: "#2E7D5B", network: "#D9A400" };
const ROWS = 5;  // the same fixed window as the Agent usage widget beside it
const k$ = (n: number) => `$${(n / 1000).toFixed(1)}k`;
const monthName = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString("en-GB", { month: "long", year: "numeric" });

/** AWS spend for the latest closed month: group by type (compute, storage, network), owning team or AWS service. */
export function AwsSpend({ aws }: { aws?: Aws }) {
  const [dim, setDim] = useState<keyof Aws["by"]>("category");
  if (!aws || !aws.month) return null;
  const rows = aws.by[dim], max = Math.max(1, ...rows.map((r) => r.usd));
  const delta = aws.previous ? Math.round((100 * (aws.total - aws.previous)) / aws.previous) : null;
  return (
    <section className="card widget" aria-label="AWS spend" style={{ alignSelf: "start" }}>
      <div className="row" style={{ marginBottom: 8, flexWrap: "nowrap" }}>
        <b>AWS spend</b><span title="The latest closed month" style={{ fontSize: 12, fontWeight: 600, color: "#2E7D5B", background: "#E3F1E9", borderRadius: 10, padding: "1px 8px", alignSelf: "center" }}>{monthName(aws.month)}</span>
        <span className="seg" role="group" aria-label="Group AWS spend by">
          {DIMS.map(([id, label, icon]) => <button key={id} aria-pressed={dim === id} aria-label={label} title={`Group by ${label.toLowerCase()}`} onClick={() => setDim(id)}><Ic n={icon} /></button>)}
        </span>
      </div>
      <div className="k" style={{ fontSize: 13, margin: "-2px 0 8px" }}>{delta == null ? "Fictional demo data" : `${delta >= 0 ? "+" : ""}${delta}% vs the month before · fictional demo data`}</div>
      <div className="wscroll fixedrows" style={{ height: ROWS * 28 }}>
        {rows.map((r) => (
          <div className="wrow" key={r.k} style={{ cursor: "default" }}>
            <span className="wl rowmain" style={{ textTransform: dim === "category" ? "capitalize" : undefined }}>{dim === "owner" ? teamName(r.k) : r.k}</span>
            <b className="wn" style={{ width: 48 }}>{k$(r.usd)}</b>
            <span className="wbar"><span className="wfill" style={{ width: `${(100 * r.usd) / max}%`, background: dim === "category" ? COLOR[r.k] : "#4F46E5" }} /></span>
          </div>))}
      </div>
      <div className="row" style={{ borderTop: "1px solid var(--line-2)", marginTop: 10, paddingTop: 8, flexWrap: "nowrap" }}>
        <span className="k">Total AWS spend</span><b style={{ marginLeft: "auto" }}>{k$(aws.total)}</b>
      </div>
    </section>
  );
}
