import { useState } from "react";
import { Glyph } from "./Glyphs";

type D = { name: string; status: "done" | "in_progress" | "todo"; by?: string; note?: string; pg?: boolean };  // pg: drafted in Playground
const PHASES = ["Ingest", "Test", "Automate", "Release"] as const;

/** An initiative's playbook: four phases, the deliverables recorded in each, so an engineer sees what is left before release.
 *  The demo has a worked example for the Kestrel initiative; any other initiative starts with the standard list, nothing done. */
const KESTREL: Record<(typeof PHASES)[number], D[]> = {
  Ingest: [{ name: "Customer report and repro (CORE-41)", status: "done", by: "Anand", note: "Kestrel Finance, duplicate assets after CSV import" },
    { name: "Repos and product docs ingested as context", status: "done", by: "KPulse", note: "service-vm-api, the CSV format doc, API explorer", pg: true },
    { name: "Root-cause summary", status: "done", by: "Kunal", note: "Rows without a stable id are inserted twice on retry", pg: true }],
  Test: [{ name: "Test plan", status: "done", by: "Kunal", note: "12 cases: retries, large files, non-ASCII names", pg: true },
    { name: "Test data set (3 CSV files)", status: "done", by: "Pooja" },
    { name: "Exploratory run on staging", status: "in_progress", by: "Pooja", note: "2 of 3 files done" }],
  Automate: [{ name: "Regression tests for duplicate rows", status: "in_progress", by: "Kunal", note: "6 of 12 written, 5 passing", pg: true },
    { name: "API contract test for /imports", status: "todo", by: "Uday" },
    { name: "Add the suite to the nightly run", status: "todo", by: "Pooja" }],
  Release: [{ name: "Release notes entry", status: "todo", by: "Anand" }, { name: "Rollout and rollback plan", status: "todo", by: "Nikhil" }, { name: "Customer follow-up to Kestrel Finance", status: "todo", by: "Anand" }],
};
const STANDARD: typeof KESTREL = {
  Ingest: [{ name: "Requirement and repro", status: "todo" }, { name: "Repos and docs ingested as context", status: "todo" }],
  Test: [{ name: "Test plan", status: "todo" }, { name: "Test data", status: "todo" }],
  Automate: [{ name: "Automated tests written", status: "todo" }, { name: "Suite added to the nightly run", status: "todo" }],
  Release: [{ name: "Release notes", status: "todo" }, { name: "Rollout and rollback plan", status: "todo" }],
};
const phaseState = (ds: D[]) => (ds.every((d) => d.status === "done") ? "done" : ds.some((d) => d.status !== "todo") ? "in_progress" : "todo");
const LABEL = { done: "Done", in_progress: "In progress", todo: "Not started" };

export const playbookOf = (key: string) => (key === "2026-Q4-1-2" ? KESTREL : STANDARD);

export default function Playbook({ initiative }: { initiative: string }) {
  const book = playbookOf(initiative);
  const first = PHASES.find((p) => phaseState(book[p]) !== "done") ?? PHASES[0];
  const [tab, setTab] = useState<(typeof PHASES)[number]>(first);
  const list = book[tab];
  const doneN = PHASES.filter((p) => phaseState(book[p]) === "done").length;
  return (
    <div className="card" style={{ margin: "0 16px 12px", padding: "10px 14px" }} aria-label="Playbook">
      <div className="row" style={{ justifyContent: "space-between", flexWrap: "nowrap", marginBottom: 6 }}>
        <span className="k" style={{ fontSize: 12 }}>The initiative in four phases; what each phase delivers is recorded here and updated as the work moves.</span>
        <span className="k" style={{ fontSize: 12, whiteSpace: "nowrap" }}>{doneN} of 4 phases done</span>
      </div>
      <div role="tablist" className="row" style={{ gap: 6, flexWrap: "nowrap", marginBottom: 8 }}>
        {PHASES.map((p, i) => {
          const s = phaseState(book[p]);
          return (
            <button key={p} role="tab" aria-selected={tab === p} onClick={() => setTab(p)} className="btn" style={{ minHeight: 32, fontSize: 14, display: "inline-flex", alignItems: "center", gap: 6, fontWeight: tab === p ? 600 : 400, background: tab === p ? "#eceafb" : undefined, borderColor: tab === p ? "#4338ca" : undefined }}>
              <Glyph k={s === "done" ? "passed" : s} size={13} />{i + 1}. {p}
            </button>);
        })}
      </div>
      {list.map((d) => (
        <div key={d.name} className="prow" style={{ whiteSpace: "nowrap", padding: "4px 0" }}>
          <Glyph k={d.status === "done" ? "passed" : d.status} size={14} />
          <div style={{ flex: 1, minWidth: 0, display: "flex", gap: 8, alignItems: "baseline", overflow: "hidden" }}>
            <span style={{ fontSize: 14, flex: "0 1 auto", overflow: "hidden", textOverflow: "ellipsis" }}>{d.name}</span>
            {d.note && <span className="k" style={{ fontSize: 12, flex: "1 1 0", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>{d.note}</span>}
          </div>
          {d.pg && <span className="pill sm" style={{ background: "#eceafb", color: "#4338ca" }} title="Drafted in Playground">Playground</span>}
          {d.by && <span className="k" style={{ fontSize: 12 }}>{d.by}</span>}
          <span className={`pill sm ${d.status === "done" ? "done" : d.status === "in_progress" ? "prog" : "idle"}`}>{LABEL[d.status]}</span>
        </div>))}
      <div className="k" style={{ fontSize: 12, marginTop: 6 }}>Ask Playground to draft a deliverable (for example the test plan); saving it moves the phase on.</div>
    </div>
  );
}
