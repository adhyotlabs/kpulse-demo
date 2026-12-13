import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import FilterBar from "../FilterBar";
import { FIELDS, makeFilter, themeName, type Quarter, type Row } from "../filters";
import { Loading, Page, useMe } from "../Shell";
import { del, post } from "../api";
import { ago, teamName } from "../format";
import { linkify } from "../Plane";
import { QueryMenu, useQueryState } from "../QueryMenu";
import { useApi } from "../useApi";
import { usePeople } from "../usePeople";
import WorkModal from "../WorkModal";
import { AutomationWidget, GroupWidget, TicketPanel, drill, makeShow, usePick, type Group, type Tk } from "../Widgets";

type DTk = Tk & { kind: "task" | "bug"; initiative: string; theme_no: number | null; quarter: string };
type Dash = { today: string; tickets: DTk[]; plane: string };
type Init = { quarters: Quarter[]; rows: Row[]; plane: string; synced_at: string | null };
type Note = { id: number; person: string; text: string; at: string };
type Dim = "themes" | "initiatives" | "epics" | "teams" | "bugs";
type Ex = Record<Dim, Set<string>>;
const PRIORITIES = ["urgent", "high", "medium", "low", "none"];
const GROUPS: Group[] = ["priority", "assignee", "status", "age", "team", "epic"];
const themeKey = (r: { quarter: string; theme_no: number | null }) => `${r.quarter}:${r.theme_no}`;

export default function Dashboards() {
  const init = useApi<Init>("/api/initiatives");
  const dash = useApi<Dash>("/api/dashboard");
  const notes = useApi<Note[]>("/api/notes?dashboard=main");
  const { name } = usePeople();
  const me = useMe();
  const q = useQueryState(() => setEx(NONE()));
  const [ex, setEx] = useState<Ex>(NONE());
  const [openTile, setOpenTile] = useState<Dim | null>(null);
  const picker = usePick("pick");  // the open ticket list is in the address (`?pick=Tasks~status~done`), so each row is a link
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [params, setParams] = useSearchParams();
  const item = params.get("item");
  const tiles = useRef<HTMLDivElement>(null);

  useEffect(() => {  // a click anywhere else closes the open tile filter
    const away = (e: MouseEvent) => { if (!tiles.current?.contains(e.target as Node)) setOpenTile(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpenTile(null); };
    document.addEventListener("mousedown", away); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, []);

  const eng = useMemo(() => (init.data ? makeFilter(init.data.rows, init.data.quarters, name) : null), [init.data, name]);
  if (!init.data || !dash.data || !eng) return <Page title="Dashboards" wide><Loading error={init.error ?? dash.error} /></Page>;
  const data = dash.data, plane = data.plane;

  // 1. the filter bar picks the initiatives; 2. the tiles switch parts of them off; 3. the widgets show the tickets left
  const rowsF = eng.rowsFor(q.conds);
  const keysF = new Set(rowsF.map((r) => r.key));
  const ticketsF = data.tickets.filter((t) => keysF.has(t.initiative));
  const rowsIn = rowsF.filter((r) => !ex.themes.has(themeKey(r)) && !ex.initiatives.has(r.key));
  const keysIn = new Set(rowsIn.map((r) => r.key));
  const scoped = ticketsF.filter((t) => keysIn.has(t.initiative) && !(t.epic && ex.epics.has(t.epic)) && !ex.teams.has(t.team) && !(t.kind === "bug" && ex.bugs.has(t.priority ?? "none")));
  const bugs = scoped.filter((t) => t.kind === "bug");
  const epicsOf = (rs: Row[]) => [...new Map(rs.flatMap((r) => r.epics).map((e) => [e.key, e])).values()];
  const teamsOf = (rs: Row[]) => [...new Set(rs.flatMap((r) => [...r.teams, ...r.epics.map((e) => e.team)]))].sort();
  const epicName = (k: string | null) => epicsOf(rowsF).find((e) => e.key === k)?.name ?? k ?? "No epic";
  const panel = drill(picker.pick, { Tasks: { tickets: scoped.filter((t) => t.kind === "task"), today: data.today }, Bugs: { tickets: bugs, today: data.today } }, makeShow(name, epicName));

  /** What a tile can switch on and off, with how many tickets each holds. */
  const options = (d: Dim): [string, string, number][] => {
    const count = (f: (t: DTk) => boolean) => ticketsF.filter(f).length;
    if (d === "themes") return [...new Map(rowsF.map((r) => [themeKey(r), r])).values()].map((r) => [themeKey(r), (themeName(r) === r.objective ? r.objective : `${themeName(r)} · ${r.objective}`), count((t) => t.quarter === r.quarter && t.theme_no === r.theme_no)]);
    if (d === "initiatives") return rowsF.map((r) => [r.key, r.text.length > 44 ? r.text.slice(0, 43) + "…" : r.text, count((t) => t.initiative === r.key)]);
    if (d === "epics") return epicsOf(rowsF).map((e) => [e.key, `${e.name} · ${e.team}`, count((t) => t.epic === e.key)]);
    if (d === "teams") return teamsOf(rowsF).map((t) => [t, teamName(t), count((x) => x.team === t)]);
    return PRIORITIES.map((p) => [p, p[0].toUpperCase() + p.slice(1), count((x) => x.kind === "bug" && (x.priority ?? "none") === p)]);
  };
  const toggle = (d: Dim, k: string) => setEx((e) => { const s = new Set(e[d]); s.has(k) ? s.delete(k) : s.add(k); return { ...e, [d]: s }; });
  const setAllOn = (d: Dim, on: boolean) => setEx((e) => ({ ...e, [d]: on ? new Set() : new Set(options(d).map(([k]) => k)) }));
  const tile = (d: Dim, label: string, value: number, of: number, sub: string) => {
    const hidden = ex[d].size;
    return (
      <div className="tilewrap" key={d}>
        <button className="card tile tilebtn" aria-haspopup="dialog" aria-expanded={openTile === d} onClick={() => setOpenTile(openTile === d ? null : d)}>
          <div className="k" style={{ display: "flex" }}>{label}<span style={{ marginLeft: "auto", fontSize: 12 }}>▾</span></div>
          <div className="v">{value}</div>
          <div className="k">{hidden ? `of ${of} · ${hidden} hidden` : sub}</div>
        </button>
        {openTile === d && (
          <div className="tpop" role="dialog" aria-label={`${label} filter`}>
            <div className="row" style={{ fontSize: 13, padding: "2px 6px 6px", flexWrap: "nowrap" }}><span className="k">Show these {label.toLowerCase()}</span>
              <span style={{ marginLeft: "auto" }}><button className="lnk2" onClick={() => setAllOn(d, true)}>All</button> · <button className="lnk2" onClick={() => setAllOn(d, false)}>None</button></span></div>
            <div style={{ maxHeight: 280, overflowY: "auto" }}>
              {options(d).map(([k, l, n]) => (
                <label key={k} className="opt"><input type="checkbox" checked={!ex[d].has(k)} onChange={() => toggle(d, k)} /><span>{l}</span><span className="k" style={{ marginLeft: "auto" }}>{n}</span></label>))}
            </div>
          </div>)}
      </div>
    );
  };
  const urgent = bugs.filter((t) => t.priority === "urgent").length, high = bugs.filter((t) => t.priority === "high").length;
  const add = async () => {
    if (!text.trim()) return;
    setErr("");
    try { await post("/api/notes", { dashboard: "main", text }); setText(""); notes.reload(); } catch (e: any) { setErr("Couldn't save the note: " + (e?.message ?? e)); }
  };
  const remove = async (n: Note) => { try { await del(`/api/notes/${n.id}`); notes.reload(); } catch (e: any) { setErr("Couldn't delete: " + (e?.message ?? e)); } };
  const open_ = (it: string) => setParams({ item: it });

  return (
    <Page title="Dashboards" wide>
      <div className="dtiles" ref={tiles} aria-label="Filters">
        {tile("themes", "Themes", new Set(rowsIn.map(themeKey)).size, new Set(rowsF.map(themeKey)).size, "click to filter")}
        {tile("initiatives", "Initiatives", rowsIn.length, rowsF.length, `of ${rowsF.length}`)}
        {tile("epics", "Epics", epicsOf(rowsIn).filter((e) => !ex.epics.has(e.key) && !ex.teams.has(e.team)).length, epicsOf(rowsF).length, `of ${epicsOf(rowsF).length}`)}
        {tile("teams", "Teams", teamsOf(rowsIn).filter((t) => !ex.teams.has(t)).length, teamsOf(rowsF).length, `${scoped.length} tickets`)}
        {tile("bugs", "Bugs", bugs.length, ticketsF.filter((t) => t.kind === "bug").length, `${urgent} urgent · ${high} high`)}
      </div>

      <FilterBar conds={q.conds} setConds={(c) => { q.setConds(c); setEx(NONE()); }} fields={FIELDS} options={eng.options} left={<QueryMenu q={q} />}
        right={<button className="btn" style={{ minHeight: 34, fontSize: 14 }} onClick={() => { q.clear(); setEx(NONE()); }}>Clear</button>} />
      {q.err && <div className="error" role="alert">{q.err}</div>}
      <div className="widgets equal">
        <GroupWidget title="Tasks" tickets={scoped.filter((t) => t.kind === "task")} dflt="status" groups={GROUPS} today={data.today} epicName={epicName} picker={picker} />
        <GroupWidget title="Bugs" tickets={bugs} dflt="priority" groups={GROUPS} today={data.today} epicName={epicName} picker={picker} />
        <AutomationWidget />
        <section className="card widget" aria-label="Notes">
          <div className="row" style={{ marginBottom: 8 }}><b>Notes</b><span className="k">{notes.data?.length ?? 0}</span><span className="k" style={{ marginLeft: "auto" }}>{ago(init.data.synced_at)}</span></div>
          <textarea value={text} onChange={(e) => setText(e.target.value)} aria-label="New note" placeholder="Add a note for everyone who reads this dashboard…"
            onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) add(); }} />
          <div className="row" style={{ justifyContent: "flex-end", margin: "6px 0" }}>
            <button className="btn primary" style={{ minHeight: 32, fontSize: 14 }} disabled={!text.trim()} onClick={add}>Add note</button></div>
          {err && <div className="error" role="alert">{err}</div>}
          <div className="notes-list">
            {(notes.data ?? []).map((n) => (
              <div key={n.id} className="tk">
                <div className="k row" style={{ flexWrap: "nowrap", fontSize: 13 }}><b style={{ color: "var(--ink)" }}>{name(n.person)}</b> · {new Date(n.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                  {(n.person === me?.username || me?.is_admin) && <button className="lnk2" style={{ marginLeft: "auto" }} onClick={() => remove(n)}>Delete</button>}</div>
                <div style={{ fontSize: 15, marginTop: 2, whiteSpace: "pre-wrap" }}>{linkify(n.text, plane)}</div>
              </div>))}
            {notes.data?.length === 0 && <p className="empty" style={{ margin: 0 }}>No notes yet.</p>}
          </div>
        </section>
      </div>
      {panel && <TicketPanel title={panel.title} tickets={panel.tickets} plane={plane} onClose={() => picker.set(null)} fixed />}
      {item && <WorkModal key={item} item={item} onClose={() => setParams({})} onOpen={open_} />}
    </Page>
  );
}

function NONE(): Ex { return { themes: new Set(), initiatives: new Set(), epics: new Set(), teams: new Set(), bugs: new Set() }; }
