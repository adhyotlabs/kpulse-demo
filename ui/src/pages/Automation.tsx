import { useEffect, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { createPortal } from "react-dom";
import { GoLink } from "../links";
import { AgentUsage, Agents } from "../AgentUsage";
import { Aws, AwsSpend } from "../AwsSpend";
import { ListPanel } from "../ListPanel";
import { Icon } from "../Icons";
import { Loading, Page } from "../Shell";
import { teamName } from "../format";
import { useApi } from "../useApi";
import { usePeople } from "../usePeople";

type Test = { name: string; outcome: string; service?: string };
type Run = { env?: string; run: number; conclusion: string; started: string; seconds: number | null; url: string; passed: number; failed: number; skipped: number; tests: Test[] };
type Row = { placeholder?: boolean; run_url?: string; em?: string; name: string; team?: string; service?: string; type?: string; category?: string; owner?: string; automated_by?: string; initiative?: string; month: string; outcome: string };
type PR = { key: string; title: string; repo: string; author: string; state: string; ci: string; team: string };
type Commit = { repo: string; author: string; ai: boolean; day: string; sha: string; team: string };
type Build = { at: string; version: string; url: string };
type Kpi = { deploys: number; green_pct: number | null; pass_pct: number | null; pass_tests: number; automated: number; release_seconds: number | null };
type Job = { runs: { result: string; at: string; url: string; event: string }[]; name: string; repo: string; file: string; crons: string[]; last: { result: string; at: string; url: string; event: string } | null };
type Auto = {
  last: Run | null; runs: Run[]; pass_rate: number | null; tests: number; types: Record<string, number>;
  growth: { month: string; added: number; total: number }[];
  teams: { team: string; smoke?: number; regression?: number; total: number }[];
  services: { service: string; passed: number; failed: number; skipped: number }[];
  prs: { open: number; merged: number; ci_passing: number; ci_total: number; failing: { key: string; title: string; author: string }[] };
  commits: { total: number; ai: number };
  synced_at: string | null; agents?: Agents; aws?: Aws;
  deploys: Record<string, number>; deploy_rows: { site: string; service: string; at: string; version: string; ok: boolean; seconds: number | null; url: string; event: string; title: string }[]; prod_services: string[]; gitea: string; service_info: Record<string, { main: Build | null; tag: Build | null; deploys: number; green_pct: number | null }>; kpi: Kpi; jobs: Job[]; rows: Row[]; pr_rows: PR[]; commit_rows: Commit[];
  org: { director: string; name: string; ems: { em: string; name: string; teams: string[] }[] }[];
};
const GREEN = "#2E7D5B", RED = "#B42318", GREY = "#9A9A9A", INDIGO = "#4F46E5", AMBER = "#D9A400", BLUE = "#3B5BA9", VIOLET = "#7A5CC4", PALE = "#D8D2C8";
const pct = (n: number, of: number) => (of ? `${Math.round((100 * n) / of)}%` : "–");
const day = (s: string) => new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const month = (m: string) => (m ? new Date(m + "-01").toLocaleDateString("en-GB", { month: "short", year: "numeric" }) : "Unknown");
const cap = (v: string) => (v ? v[0].toUpperCase() + v.slice(1).replace(/_/g, " ") : "None");
const TOP = 8, ALL = "\u0000all";  // ALL: the modal opened from the Total line, every item
const ALLTOKEN = "*all";  // how ALL is written in the address

const OUTCOME: Seg[] = [{ k: "passed", label: "Passed", color: GREEN }, { k: "failed", label: "Failed", color: RED }, { k: "error", label: "Error", color: RED }, { k: "skipped", label: "Skipped", color: AMBER }, { k: "not_run", label: "Not run", color: PALE }];
const CI: Seg[] = [{ k: "success", label: "CI green", color: GREEN }, { k: "failure", label: "CI failing", color: RED }, { k: "error", label: "CI error", color: RED }, { k: "pending", label: "Pending", color: AMBER }, { k: "none", label: "No CI", color: PALE }];

type Seg = { k: string; label: string; color: string };
type Dim<T> = { id: string; label: string; icon: React.ReactNode; of: (t: T) => string; show?: (v: string) => string; order?: (a: string, b: string) => number };

const P = (d: React.ReactNode) => d;
const ICONS: Record<string, React.ReactNode> = {
  service: P(<><path d="M10 2l7 4-7 4-7-4z" /><path d="M3 10l7 4 7-4" /><path d="M3 14l7 4 7-4" /></>),
  team: P(<><circle cx="7" cy="7" r="2.8" /><path d="M2 16c.5-2.6 2.4-4 5-4s4.5 1.4 5 4" /><circle cx="14" cy="8" r="2.3" /><path d="M13 12.3c2.6-.2 4.4 1 5 3.7" /></>),
  type: P(<><path d="M3 3h7l7 7-7 7-7-7z" /><circle cx="7" cy="7" r="1" fill="currentColor" /></>),
  category: P(<><path d="M4 17V3" /><path d="M4 4h9l-2 3 2 3H4" /></>),
  person: P(<><circle cx="10" cy="7" r="3" /><path d="M4 17c.8-3 3-4.5 6-4.5s5.2 1.5 6 4.5" /></>),
  time: P(<><circle cx="10" cy="10" r="7" /><path d="M10 6v4.3l3 1.7" /></>),
  repo: P(<><circle cx="6" cy="4.5" r="1.8" /><circle cx="6" cy="15.5" r="1.8" /><circle cx="14" cy="8" r="1.8" /><path d="M6 6.3v7.4M14 9.8c0 3-8 1.5-8 4" /></>),
  state: P(<><circle cx="10" cy="10" r="7" /><path d="M6.5 10.2l2.4 2.4 4.6-4.8" /></>),
  target: P(<><circle cx="10" cy="10" r="7" /><circle cx="10" cy="10" r="3.4" /></>),
};
const Ic = ({ n }: { n: string }) => <svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[n]}</svg>;

/** The same widget as Tasks and Bugs on Dashboards: a count in the title, icons to regroup, a row per group with its count and a stacked bar. */
export function BarWidget<T extends { name?: string }>({ title, period, total, detail, sub, num, cols, items, dims, dflt, segs, seg, what, empty, into, rows }: {
  title: string; period?: string; total: string; sub?: string; detail?: { unit: string; cols: [string, (r: any) => React.ReactNode][]; rows: (items: T[], all: boolean) => any[] }; num?: (rows: T[]) => number; cols: [string, (t: T) => React.ReactNode][]; items: T[]; dims: Dim<T>[]; dflt: string; segs: Seg[]; seg: (t: T) => string; what: string; empty: string; into?: HTMLElement | null; rows?: number;  /* inside a pop-up: the list opens as its right panel */
}) {
  const [g, setG] = useState(dflt), [all, setAll] = useState(false);
  // which list is open is in the address (`?view=<widget>~<group>[~<colour>]`), so every row and colour segment is a real link
  const [sp, setSp] = useSearchParams();
  const { pathname } = useLocation();
  const [vw, vk, vs] = (sp.get("view") ?? "").split("~");
  const open: string | null = vw === title && vk ? (vk === ALLTOKEN ? ALL : vk) : null;
  const only: Seg | null = open != null && vs ? segs.find((sg) => sg.k === vs) ?? null : null;
  const viewValue = (k: string, sg?: Seg) => [title, k === ALL ? ALLTOKEN : k, sg?.k].filter(Boolean).join("~");
  const viewHref = (k: string, sg?: Seg) => { const n = new URLSearchParams(sp); n.set("view", viewValue(k, sg)); n.delete("wpick"); return `${pathname}?${n}`; };
  const goView = (k: string, sg?: Seg) => setSp((p) => { const n = new URLSearchParams(p); n.set("view", viewValue(k, sg)); n.delete("wpick"); return n; });
  const close = () => setSp((p) => { const n = new URLSearchParams(p); n.delete("view"); return n; });
  useEffect(() => { if (open == null) return; const esc = (e: KeyboardEvent) => e.key === "Escape" && close(); document.addEventListener("keydown", esc); return () => document.removeEventListener("keydown", esc); });
  const dim = dims.find((d) => d.id === g) ?? dims[0];
  const by = new Map<string, T[]>();
  items.filter((t) => dim.id === "service" || !(t as { placeholder?: boolean }).placeholder).forEach((t) => { const k = dim.of(t); by.set(k, [...(by.get(k) ?? []), t]); });
  const keys = [...by.keys()].sort(dim.order ?? ((a, b) => by.get(b)!.length - by.get(a)!.length || a.localeCompare(b)));
  const val = (k: string) => (num ? num(by.get(k)!) : by.get(k)!.length);  // what the row's number says, so the bar length agrees with it
  const max = Math.max(1, ...keys.map(val));
  const shown = rows || all ? keys : keys.slice(0, TOP);
  const rowsOf = (k: string) => (k === ALL ? items : by.get(k) ?? []);
  const tableRows = (k: string) => (detail ? detail.rows(shownRows(k), k === ALL && !only) : shownRows(k));
  const shownRows = (k: string) => (only ? rowsOf(k).filter((t) => seg(t) === only.k) : rowsOf(k));
  const used = segs.filter((sg) => items.some((t) => seg(t) === sg.k));
  return (
    <section className="card widget" aria-label={title}>
      <div className="row" style={{ marginBottom: 8, flexWrap: "nowrap" }}>
        <b>{title}</b>{period && <span title="How far back this widget looks" style={{ fontSize: 12, fontWeight: 600, color: GREEN, background: "#E3F1E9", borderRadius: 10, padding: "1px 8px", alignSelf: "center" }}>{period}</span>}
        {dims.length > 1 && <span className="seg" role="group" aria-label={`Group ${title} by`}>
          {dims.map((d) => <button key={d.id} aria-pressed={d.id === dim.id} aria-label={d.label} title={`Group by ${d.label.toLowerCase()}`} onClick={() => { setG(d.id); if (open != null) close(); }}><Ic n={d.icon as string} /></button>)}
        </span>}
      </div>
      {sub && <div className="k" style={{ fontSize: 13, margin: "-2px 0 8px" }}>{sub}</div>}
      <div className={rows ? "wscroll fixedrows" : undefined} style={rows ? { height: rows * 28 } : undefined}>
      {keys.length === 0 && <div className="k" style={{ padding: "8px 0" }}>{empty}</div>}
      {shown.map((k) => {
        const rows = by.get(k)!;
        return (
            <div className="wrow rowlink" key={k}>
              <GoLink className="wl rowmain" aria-haspopup="dialog" href={viewHref(k)} onGo={() => goView(k)}>{dim.show ? dim.show(k) : k}</GoLink>
              <b className="wn" title={num ? "Deployments (to staging and prod) in the last 30 days" : undefined}>{num ? num(rows) : rows.length}</b>
              <span className="wbar"><span className="wfill" style={{ width: `${(100 * val(k)) / max}%` }}>
                {segs.map((sg) => [sg, rows.filter((t) => seg(t) === sg.k).length] as const).filter(([, c]) => c)
                  .map(([sg, c]) => <GoLink key={sg.k} className="wseg" style={{ flex: c, background: sg.color }} title={`${c} ${sg.label.toLowerCase()}: click to see only these`} aria-label={`${c} ${sg.label.toLowerCase()}`} href={viewHref(k, sg)} onGo={() => goView(k, sg)} />)}</span></span>
              <span className="k" aria-hidden="true">›</span>
            </div>);
      })}
      </div>
      {!rows && keys.length > TOP && <button className="lnk2" style={{ alignSelf: "flex-start", margin: "4px 0" }} onClick={() => setAll(!all)}>{all ? "Show fewer" : `${keys.length - TOP} others`}</button>}
      {used.length > 0 && <div className="wlegend" aria-label="Bar colours">Bars show {what}:{used.map((sg) => <span key={sg.k}><i style={{ background: sg.color }} />{sg.label}</span>)}</div>}
      <div className="row" style={{ borderTop: "1px solid var(--line-2)", marginTop: 10, paddingTop: 8, flexWrap: "nowrap" }}>
        <span className="k">{total}</span>
        <GoLink style={{ marginLeft: "auto", color: "var(--ink)", fontWeight: 700, textDecoration: "none" }} aria-haspopup="dialog" title="See every item" href={viewHref(ALL)} onGo={() => goView(ALL)}>{num ? num(items) : items.length}</GoLink>
      </div>
      {into && open != null && (open === ALL || by.has(open)) && createPortal(
        <ListPanel<T> side title={`${title}: ${open === ALL ? "All" : dim.show ? dim.show(open) : open}`} sub={only ? `Only ${only.label.toLowerCase()}` : undefined} rows={shownRows(open)} onClose={close}
          find={(t) => Object.values(t as object).join(" ")}
          cols={cols.map(([h, f], i) => ({ head: h, width: i === 0 ? "minmax(0, 1fr)" : h === "Day" ? "38px" : "60px", cell: f, tip: i === 0 ? (t: T) => t.name ?? "" : undefined }))} />, into)}
      {!into && open != null && (open === ALL || by.has(open)) && (
        <div className="mback" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
          <div className="modal" role="dialog" aria-modal="true" aria-label={title} style={{ minHeight: 0, maxHeight: "86vh", display: "flex", flexDirection: "column" }}>
            <header className="mhead">
              <div style={{ flex: 1, minWidth: 0 }}>
                <h2>{title}: {open === ALL ? "All" : dim.show ? dim.show(open) : open}</h2>
                <span className="k">{tableRows(open).length} {tableRows(open).length === 1 ? (detail?.unit ?? "item") : `${detail?.unit ?? "item"}s`}{only && <> · only {only.label.toLowerCase()} <GoLink className="lnk2" href={viewHref(open)} onGo={() => goView(open)}>Show all {rowsOf(open).length}</GoLink></>}</span>
              </div>
              <button className="btn iconb" onClick={close} aria-label="Close" title="Close (Esc)"><Icon name="Close" size={18} /></button>
            </header>
            <div className="mbody" style={{ overflowY: "auto" }}>
              <table>
                <thead><tr>{(detail?.cols ?? cols).map(([h]) => <th key={h} style={{ textAlign: "left" }}>{h}</th>)}</tr></thead>
                <tbody>{tableRows(open).map((t, i) => <tr key={i}>{(detail?.cols ?? cols).map(([h, f]) => <td key={h} style={detail ? { whiteSpace: "nowrap" } : undefined}>{f(t)}</td>)}</tr>)}</tbody>
              </table>
            </div>
          </div>
        </div>)}
    </section>
  );
}

export default function Automation() {
  const { name } = usePeople();
  const [dir, setDir] = useState(""), [em, setEm] = useState(""), [team, setTeam] = useState("");
  const { data: a, error } = useApi<Auto>(`/api/automation?${new URLSearchParams({ director: dir, em, team })}`);
  if (!a) return <Page title="Automation" wide><Loading error={error} /></Page>;
  const l = a.last;
  const dirs = a.org, ems = a.org.filter((d) => !dir || d.director === dir).flatMap((d) => d.ems);
  const teams = ems.filter((e) => !em || e.em === em).flatMap((e) => e.teams).sort();
  const pick = (set: (v: string) => void, ...reset: ((v: string) => void)[]) => (e: React.ChangeEvent<HTMLSelectElement>) => { set(e.target.value); reset.forEach((r) => r("")); };  // a parent change clears the levels under it
  const sel = (label: string, value: string, onChange: (e: React.ChangeEvent<HTMLSelectElement>) => void, opts: [string, string][]) => (
    <label className="k" style={{ display: "flex", alignItems: "center", gap: 6 }}>{label}
      <select value={value} onChange={onChange} style={{ minHeight: 34, fontSize: 14 }}><option value="">All</option>{opts.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>);
  const k = a.kpi, dur = (n: number) => (n >= 3600 ? `${Math.floor(n / 3600)}h ${Math.round((n % 3600) / 60)}m` : n >= 60 ? `${Math.floor(n / 60)}m ${n % 60}s` : `${n}s`);
  const tile = (label: string, v: React.ReactNode, sub: string, color?: string) =>
    <div className="card tile" key={label}><div className="k">{label}</div><div className="v" style={{ color }}>{v}</div><div className="k" style={{ fontSize: 13 }}>{sub}</div></div>;

  const person = (u: string) => (u ? name(u) : "Unknown");
  const dim = <T,>(id: string, label: string, icon: string, of: (t: T) => string, show?: (v: string) => string, order?: (a: string, b: string) => number): Dim<T> => ({ id, label, icon: icon as unknown as React.ReactNode, of, show, order });
  const newest = (x: string, y: string) => y.localeCompare(x);
  const runTests = a.runs.flatMap((r) => r.tests.map((t) => ({ ...t, name: t.name.split("::").pop(), day: r.started.slice(0, 10), team: (t as Row).team, site: r.env ?? "staging", url: r.url, category: (t as Row).category, automated_by: (t as Row).automated_by })));
  type RT = (typeof runTests)[number];
  const owner = (t: Row) => t.automated_by ?? "", dev = (t: Row) => t.owner ?? "";
  const teamD = <T extends { team?: string }>() => dim<T>("team", "Team", "team", (t) => t.team ?? "", (v) => (v ? teamName(v) : "No team"));
  const svcs = (rows: Row[]) => [...new Set(rows.map((r) => r.service ?? ""))];
  const dev_ = <T,>(of: (t: T) => string) => dim<T>("dev", "Dev owner", "person", of, person);
  type PC = { name: string; service: string; dev: string; team: string; kind: string; ci?: string; url: string };
  const prc: PC[] = [
    ...a.pr_rows.map((p) => ({ name: `${p.key} ${p.title}`, service: p.repo, dev: p.author, team: p.team, kind: p.state === "merged" ? "pr_merged" : "pr_open", ci: p.ci, url: `${a.gitea}/kpal/${p.repo}/pulls/${p.key.split("#")[1]}` })),
    ...a.commit_rows.map((c) => ({ name: `Commit ${c.sha.slice(0, 7)}`, service: c.repo, dev: c.author, team: c.team, kind: c.ai ? "commit_ai" : "commit", url: `${a.gitea}/kpal/${c.repo}/commit/${c.sha}` })),
  ];
  const res = (o: string) => <span style={{ color: o === "passed" || o === "success" ? GREEN : o === "failed" || o === "error" || o === "failure" ? RED : undefined }}>{cap(o)}</span>;
  const link = (text: React.ReactNode, href?: string) => (href && href !== "#" ? <a className="lnk" href={href} target="_blank" rel="noreferrer">{text}</a> : text);
  // the service's latest good deploy to staging (a build of main) and latest release to prod (a tag build)
  const build = (sv: string | undefined, ref: "main" | "tag") => { const b = sv ? a.service_info[sv]?.[ref] : null; return b ? link(`${day(b.at)} · ${b.version}`, b.url) : "–"; };
  const short = (n?: string) => (n ?? "").split("::").pop();
  const cron = (c: string) => { const m = c.match(/^(\d+) (\d+) \* \* \*$/); return m ? `Daily at ${m[2].padStart(2, "0")}:${m[1].padStart(2, "0")} UTC` : c; };
  const jobs = a.jobs.flatMap((j) => j.runs.map((r) => ({ name: j.name, repo: j.repo, schedule: j.crons.map(cron).join(", "), ...r }))).sort((x, y) => y.at.localeCompare(x.at));  // one item per run, last 30 days, newest first
  type JB = (typeof jobs)[number];
  // services that run on prod but have no tests still get a row (not while a team filter is on: we can't tell whose they are)
  const untested: Row[] = dir || em || team ? [] : a.prod_services.filter((sv) => !a.rows.some((r) => r.service === sv)).map((sv) => ({ name: "No tests", service: sv, outcome: "no_tests", month: "", placeholder: true }));
  const names = (rows: Row[], f: (t: Row) => string, show: (v: string) => string) => [...new Set(rows.map(f).filter(Boolean))].map(show).join(", ") || "–";
  // the modal lists each deployment to staging (a green or red build of main) of the services in view; the full list has every service that runs on prod
  const svcRows = (rows: Row[], all: boolean) => { const svcs = new Set([...rows.map((t) => t.service ?? ""), ...(all && !(dir || em || team) ? a.prod_services : [])]); return a.deploy_rows.filter((d) => svcs.has(d.service)); };
  type DR = Auto["deploy_rows"][number];
  const clock = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const svcCols: [string, (r: DR) => React.ReactNode][] = [
    ["Service", (r) => link(r.service, r.url)], ["Deployed On", (r) => clock(r.at)], ["Site", (r) => cap(r.site)], ["Change", (r) => <span title={r.title} style={{ display: "block", maxWidth: 340, overflow: "hidden", textOverflow: "ellipsis" }}>{r.title}</span>],
    ["Trigger", (r) => (r.event === "push" ? "Merge" : r.event === "workflow_dispatch" ? "Manual" : cap(r.event))], ["Result", (r) => res(r.ok ? "success" : "failure")], ["Took", (r) => (r.seconds == null ? "–" : dur(r.seconds))],
  ];
  const props = {
    // each service has a QA owner (who automated its tests) and a dev owner; the number is its staging deployments in the last 30 days
    service: { detail: { unit: "deployment", cols: svcCols, rows: svcRows }, cols: [["Service", (t: Row) => t.service ?? "No service"], ["Staging", (t: Row) => build(t.service, "main")], ["Prod release", (t: Row) => build(t.service, "tag")],
        ["Test", (t: Row) => link(short(t.name), t.run_url)], ["Team", (t: Row) => (t.team ? teamName(t.team) : "")], ["QA owner", (t: Row) => person(owner(t))], ["Dev owner", (t: Row) => person(dev(t))], ["Latest", (t: Row) => res(t.outcome)]] as [string, (t: Row) => React.ReactNode][], title: "Service Runs", period: "30d", total: "Total deployments", num: (rows: Row[]) => svcRows(rows, false).length,
      items: [...a.rows, ...untested], dflt: "service", segs: [...OUTCOME, { k: "no_tests", label: "No tests", color: "#BDB5AA" }], seg: (t: Row) => t.outcome, what: "the latest result", empty: "No tests catalogued yet.",
      dims: [dim<Row>("service", "Service", "service", (t) => t.service ?? "No service"), teamD<Row>(), dim<Row>("em", "EM", "category", (t) => t.em ?? "", person),
        dim<Row>("qa", "QA owner", "type", owner, person), dev_<Row>(dev)] },
    runs: { cols: [["Test", (t: RT) => link(short(t.name), t.url)], ["Day", (t: RT) => day(t.day)], ["Site", (t: RT) => t.site], ["Category", (t: RT) => cap(t.category ?? "")], ["QA owner", (t: RT) => person(t.automated_by ?? "")], ["Team", (t: RT) => (t.team ? teamName(t.team) : "")], ["Result", (t: RT) => res(t.outcome)]] as [string, (t: RT) => React.ReactNode][], title: "Automation Runs", period: "30d", total: "Total test results", items: runTests, dflt: "category", segs: OUTCOME, seg: (t: RT) => t.outcome, what: "the result", empty: "No runs yet.",
      dims: [dim<RT>("category", "Category", "category", (t) => t.category ?? "", cap), dim<RT>("site", "Site", "service", (t) => t.site), dim<RT>("qa", "QA owner", "type", (t) => t.automated_by ?? "", person), teamD<RT>()] },
    jobs: { cols: [["Job", (j: JB) => j.name], ["Repo", (j: JB) => j.repo], ["Schedule", (j: JB) => j.schedule], ["Run", (j: JB) => link(day(j.at), j.url)], ["Trigger", (j: JB) => cap(j.event)], ["Result", (j: JB) => res(j.result)]] as [string, (t: JB) => React.ReactNode][],
      title: "CI Jobs", period: "30d", total: "Total job runs", items: jobs, dflt: "job", segs: [{ k: "success", label: "Passed", color: GREEN }, { k: "failure", label: "Failed", color: RED }, { k: "cancelled", label: "Cancelled", color: PALE }], seg: (j: JB) => j.result, what: "the run result", empty: "No scheduled job has run in the last 30 days.",
      dims: [dim<JB>("job", "Job", "service", (j) => j.name), dim<JB>("repo", "Repo", "repo", (j) => j.repo), dim<JB>("result", "Result", "state", (j) => j.result, cap)] },
    prc: { cols: [["Item", (t: PC) => link(t.name, t.url)], ["Kind", (t: PC) => ({ pr_open: "PR, open", pr_merged: "PR, merged", commit_ai: "Commit, AI-assisted", commit: "Commit" })[t.kind]], ["Service", (t: PC) => t.service], ["Dev owner", (t: PC) => person(t.dev)], ["Team", (t: PC) => (t.team ? teamName(t.team) : "")], ["CI / AI", (t: PC) => (t.ci ? res(t.ci) : t.kind === "commit_ai" ? "AI-assisted" : "Not AI-assisted")]] as [string, (t: PC) => React.ReactNode][], title: "PRs and Commits", period: "30d", total: "Total PRs and commits", items: prc, dflt: "service", segs: [{ k: "pr_open", label: "PR open", color: AMBER }, { k: "pr_merged", label: "PR merged", color: GREEN }, { k: "commit_ai", label: "Commit, AI-assisted", color: INDIGO }, { k: "commit", label: "Commit", color: PALE }], seg: (t: PC) => t.kind, what: "kind", empty: "No pull requests or commits in view.",
      dims: [dim<PC>("service", "Service", "service", (t) => t.service), dev_<PC>((t) => t.dev), teamD<PC>()] },
  };
  return (
    <Page title="Automation" wide>
      <div className="dtiles" aria-label="Key numbers">
        {tile("Service Deploys", k.deploys, k.green_pct == null ? "last month" : `last month · ${k.green_pct}% green runs`)}
        {tile("Test Pass %", k.pass_pct == null ? "–" : `${k.pass_pct}%`, `of ${k.pass_tests} tests in the latest run`)}
        {tile("Commits", a.commits.total, `last month · ${pct(a.commits.ai, a.commits.total)} AI-assisted`)}
        {tile("Tests Automated", k.automated, "last month")}
        {tile("Time to Release", k.release_seconds == null ? "–" : dur(k.release_seconds), "average service run to Prod")}
      </div>
      <div className="row" style={{ gap: 18, margin: "14px 0" }} aria-label="Filters">
        {sel("Director", dir, pick(setDir, setEm, setTeam), dirs.map((d) => [d.director, d.name]))}
        {sel("EM", em, pick(setEm, setTeam), ems.map((e) => [e.em, e.name]))}
        {sel("Team", team, pick(setTeam), teams.map((t) => [t, teamName(t)]))}
        {(dir || em || team) && <button className="btn" style={{ minHeight: 34, fontSize: 14 }} onClick={() => { setDir(""); setEm(""); setTeam(""); }}>Clear</button>}
        <span className="k" style={{ marginLeft: "auto" }}>Engineering only</span>
      </div>
      <div className="widgets">
        <BarWidget {...props.service} /><BarWidget {...props.runs} />
        <BarWidget {...props.jobs} /><BarWidget {...props.prc} /><AgentUsage usage={a.agents} /><AwsSpend aws={a.aws} />
      </div>
    </Page>
  );
}
