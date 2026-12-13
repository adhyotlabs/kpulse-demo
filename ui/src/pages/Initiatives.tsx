import { Fragment, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import FilterBar from "../FilterBar";
import { FIELDS, OPEN_ONLY, makeFilter, teamCell, themeItem, themeName, type Epic, type Quarter, type Roles, type Row } from "../filters";
import { Loading, Page } from "../Shell";
import { pct, statusClass, statusLabel, teamName } from "../format";
import { planUrl } from "../Plane";
import { GoLink, itemHref } from "../links";
import { QueryMenu, useQueryState } from "../QueryMenu";
import { useApi } from "../useApi";
import { usePeople } from "../usePeople";
import WorkModal from "../WorkModal";

type Data = { quarters: Quarter[]; rows: Row[]; days_left: number | null; synced_at: string | null; plane: string };

const BAR = { done: "#3B3FB6", on_track: "#2E7D5B", at_risk: "#B07A00", off_track: "#A83232" } as Record<string, string>;
const SEVERITY = ["off_track", "at_risk", "on_track", "done", "planned"];  // the order "Status" sorts by

type SortKey = "theme" | "initiative" | "team" | "em" | "pm" | "dev_lead" | "qa_lead" | "due" | "status";
const COLUMNS: [SortKey, string][] = [["theme", "Theme"], ["initiative", "Initiative"], ["team", "Team"], ["em", "EM"], ["pm", "PM"],
  ["dev_lead", "Dev Lead"], ["qa_lead", "QA Lead"], ["due", "Due Dt"], ["status", "Status"]];

const dueDay = (iso: string) => new Date(iso + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

export default function Initiatives() {
  const { data, error } = useApi<Data>("/api/initiatives");
  const { name } = usePeople();
  const [open, setOpen] = useState<Set<string>>(new Set());
  const q = useQueryState(() => setOpen(new Set()), OPEN_ONLY);
  const { conds } = q;
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 } | null>(null);
  const [params, setParams] = useSearchParams();
  const item = params.get("item");

  const eng = useMemo(() => (data ? makeFilter(data.rows, data.quarters, name) : null), [data, name]);
  const rowsAll = eng ? eng.rowsFor(conds) : [];
  const epicsShown = (r: Row) => r.epics.filter((e) => eng!.epicOk(conds, e));
  const cmp = (a: Row, b: Row) => {
    if (!sort) return 0;
    const val = (r: Row): string | number => ({ theme: themeName(r).toLowerCase(), initiative: r.text.toLowerCase(), team: teamCell(r.teams).toLowerCase(), em: names(r.roles, "em", true), pm: names(r.roles, "pm", true),
      dev_lead: names(r.roles, "dev_lead", true), qa_lead: names(r.roles, "qa_lead", true), due: r.due, status: SEVERITY.indexOf(r.status ?? "planned") })[sort.key];
    const x = val(a), y = val(b);
    if (x === "" || y === "") return x === y ? 0 : x === "" ? 1 : -1;  // empty cells always last
    return (x < y ? -1 : x > y ? 1 : 0) * sort.dir;
  };
  const rows = sort ? [...rowsAll].sort(cmp) : rowsAll;
  const cur = eng?.cur;

  if (!data || !eng) return <Page title="Initiatives" wide><Loading error={error} /></Page>;

  function names(r: Roles | null, f: keyof Roles, forSort = false) { return r?.[f] ? name(r[f]!) : forSort ? "" : "—"; }
  const open_ = (it: string) => setParams({ item: it });
  const toggle = (k: string) => setOpen((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });
  const sortBy = (key: SortKey) => setSort(!sort || sort.key !== key ? { key, dir: 1 } : sort.dir === 1 ? { key, dir: -1 } : null);
  const withEpics = rows.filter((r) => epicsShown(r).length);

  // the summary tiles
  const by = rows.reduce((m, r) => (r.status ? { ...m, [r.status]: (m[r.status] ?? 0) + 1 } : m), {} as Record<string, number>);
  const tk = rows.reduce((m, r) => ({ total: m.total + r.tickets.total, done: m.done + r.tickets.done, blocked: m.blocked + r.tickets.blocked }), { total: 0, done: 0, blocked: 0 });
  const teamSet = new Set(rows.flatMap((r) => [...r.teams, ...epicsShown(r).map((e) => e.team)]));
  const epicCount = rows.reduce((n, r) => n + epicsShown(r).length, 0);
  const blockedRows = rows.filter((r) => r.tickets.blocked > 0).length;
  const qCond = conds.find((c) => c.field === "quarter" && c.op === "is");
  const showsCurrent = !!qCond && eng.resolveQuarter(qCond.value) === cur?.key && conds.filter((c) => c.field === "quarter").length === 1;
  const statusLine = ["done", "on_track", "at_risk", "off_track"].filter((s) => by[s]).map((s) => `${by[s]} ${statusLabel(s).toLowerCase()}`).join(" · ");
  const tile = (k: string, v: string, sub: string, red = false) => (
    <div className="card tile" key={k}><div className="k">{k}</div><div className="v" style={red ? { color: "var(--bad)" } : undefined}>{v}</div><div className="k" title={sub}>{sub}</div></div>);

  return (
    <Page title="Initiatives" wide>
      <div className="itiles" aria-label="Summary">
        {tile("Initiatives", String(rows.length), statusLine || "none")}
        {tile("Teams", String(teamSet.size), [...teamSet].slice(0, 4).join(", ") + (teamSet.size > 4 ? "…" : "") || "—")}
        {tile("Epics", String(epicCount), epicCount ? `across ${plural(new Set(rows.flatMap((r) => epicsShown(r).map((e) => e.team))).size, "team")}` : "none")}
        {tile("% Done", tk.total ? pct(tk.done / tk.total) : "—", `${tk.done} of ${tk.total} tickets`)}
        {tile("Tasks open", String(tk.total - tk.done), `of ${tk.total} tickets`)}
        {tile("Blocked", String(tk.blocked), blockedRows ? `in ${plural(blockedRows, "initiative")}` : "nothing blocked", tk.blocked > 0)}
      </div>
      <FilterBar conds={conds} setConds={q.setConds} fields={FIELDS} options={eng.options} left={<QueryMenu q={q} />}
        right={<button className="btn" style={{ minHeight: 34, fontSize: 14 }} onClick={q.clear}>Clear</button>} />
      {q.err && <div className="error" role="alert">{q.err}</div>}
      <section className="card" style={{ padding: 0 }} aria-label="Initiatives">
        <div className="row" style={{ padding: "10px 16px", borderBottom: "1px solid var(--line)" }}>
          <b style={{ fontSize: 15 }}>{plural(rows.length, "initiative")}</b><span className="k">· {showsCurrent && data.days_left != null ? `${data.days_left} days left · ` : ""}{data.synced_at ? "synced" : "not synced yet"}</span>
          {withEpics.length > 0 && <button className="btn" style={{ marginLeft: "auto", minHeight: 30, fontSize: 14, padding: "0 10px" }}
            onClick={() => setOpen(open.size ? new Set() : new Set(withEpics.map((r) => r.key)))}>{open.size ? "Collapse all epics" : "Expand all epics"}</button>}
        </div>
        {rows.length === 0 ? <p className="empty" style={{ padding: 20 }}>Nothing matches these filters.</p> : (
          <div className="scroll">
            <table className="itable">
              <colgroup><col style={{ width: 100 }} /><col style={{ width: 270 }} /><col style={{ width: 105 }} /><col style={{ width: 110 }} /><col style={{ width: 125 }} /><col style={{ width: 135 }} /><col style={{ width: 155 }} /><col style={{ width: 70 }} /><col style={{ width: 120 }} /></colgroup>
              <thead><tr>{COLUMNS.map(([k, h]) => (
                <th key={k} scope="col" aria-sort={sort?.key === k ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
                  <button className="sorth" onClick={() => sortBy(k)} title={`Sort by ${h}`}>{h} <span aria-hidden="true" style={{ color: sort?.key === k ? "var(--ink)" : "#A39A90" }}>{sort?.key === k ? (sort.dir === 1 ? "▲" : "▼") : "⇅"}</span></button></th>))}</tr></thead>
              <tbody>
                {rows.map((r) => {
                  const eps = epicsShown(r);
                  const isOpen = open.has(r.key) && eps.length > 0;
                  return (
                    <Fragment key={r.key}>
                      <tr>
                        <td title={r.objective} style={{ fontWeight: 600 }}>
                          <GoLink className="lnk" style={{ fontSize: 14 }} href={itemHref("/initiatives", themeItem(r))} onGo={() => open_(themeItem(r))}>{themeName(r)}</GoLink>
                          {r.theme_plan_key && <a className="plane" href={planUrl(data.plane, r.theme_plan_key)} target="_blank" rel="noopener noreferrer" title="Open the theme in Plane" aria-label="Open the theme in Plane">↗</a>}</td>
                        <td>
                          <div className="icell">
                            {eps.length > 0 ? <button className="chev" aria-expanded={isOpen} aria-label={`${isOpen ? "Hide" : "Show"} ${plural(eps.length, "epic")}`} onClick={() => toggle(r.key)}>{isOpen ? "▾" : "▸"}</button> : <span className="chev" />}
                            <div>
                              <GoLink className="lnk" href={itemHref("/initiatives", `initiative/${r.key}`)} onGo={() => open_(`initiative/${r.key}`)}>{r.text}</GoLink>
                              {r.plan_key && <a className="plane" href={planUrl(data.plane, r.plan_key)} target="_blank" rel="noopener noreferrer" title="Open in Plane" aria-label="Open in Plane">↗</a>}
                              <div className="k" style={{ fontSize: 13 }}>{[r.note, eps.length ? plural(eps.length, "epic") : null].filter(Boolean).join(" · ")}</div>
                            </div>
                          </div>
                        </td>
                        <td className="nw">{teamCell(r.teams)}</td>
                        <td className="nw">{names(r.roles, "em")}</td><td className="nw">{names(r.roles, "pm")}</td>
                        <td className="nw">{names(r.roles, "dev_lead")}</td><td className="nw">{names(r.roles, "qa_lead")}</td>
                        <td className="nw">{dueDay(r.due)}</td>
                        <td>
                          {r.status ? <span className={`pill ${statusClass(r.status)}`}>{statusLabel(r.status)}</span> : <span className="pill idle">Planned</span>}
                          {r.progress != null && r.status !== "done" && <span className="bar" style={{ display: "block", marginTop: 6, width: 80 }}><span style={{ width: `${Math.round(r.progress * 100)}%`, background: BAR[r.status ?? ""] ?? "#3B3FB6" }} /></span>}
                          {r.status === "done" && r.progress != null && <span className="k" style={{ marginLeft: 8 }}>{pct(r.progress)}</span>}
                          {r.suggested && <div className="k" style={{ marginTop: 4, fontSize: 13 }} title="KPulse's own read of the tickets and numbers">KPulse thinks: {statusLabel(r.suggested).toLowerCase()}</div>}
                        </td>
                      </tr>
                      {isOpen && eps.map((e) => (
                        <tr key={e.key} className="epic">
                          <td />
                          <td style={{ paddingLeft: 30 }}><span className="tag">EPIC</span> <GoLink className="lnk" style={{ fontWeight: 400, fontSize: 14 }} href={itemHref("/initiatives", `epic/${e.key}`)} onGo={() => open_(`epic/${e.key}`)}>{e.name}</GoLink>
                            {e.plan_key && <a className="plane" href={planUrl(data.plane, e.plan_key)} target="_blank" rel="noopener noreferrer" title="Open in Plane" aria-label="Open in Plane">↗</a>}</td>
                          <td className="nw">{teamName(e.team)}</td>
                          <td className="nw">{names(e.roles, "em")}</td><td className="nw">{names(e.roles, "pm")}</td>
                          <td className="nw">{names(e.roles, "dev_lead")}</td><td className="nw">{names(e.roles, "qa_lead")}</td>
                          <td className="nw">{dueDay(e.due)}</td>
                          <td><span className="k" style={{ fontSize: 13 }}>{e.done} of {e.total} done</span>
                            <span className="bar" style={{ display: "block", marginTop: 5, width: 80 }}><span style={{ width: `${e.total ? Math.round((100 * e.done) / e.total) : 0}%`, background: "#3B3FB6" }} /></span></td>
                        </tr>))}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {item && <WorkModal key={item} item={item} onClose={() => setParams({})} onOpen={open_} />}
    </Page>
  );
}
