import { ResultsPanel, type AutoGroups } from "./ExecAutomation";
import { Glyph } from "./Glyphs";
import { useApi } from "./useApi";
/** The group-by widget and the ticket side panel, shared by the initiative/epic modal and the Dashboards page. */
import { useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { GoLink } from "./links";
import { AGE_BUCKETS, PRIORITY_KEYS, PRIORITY_LABEL, ageBucket, barColor, priorityOf } from "./colors";
import { statusClass, statusLabel, teamName } from "./format";
import { TicketKey } from "./Plane";
import { usePeople } from "./usePeople";
import { ListPanel } from "./ListPanel";

export type Tk = { key: string; title: string; status: string; assignee: string | null; priority: string | null; sprint: string | null;
  epic: string | null; team: string; type: string; created: string | null; wave?: number };
export type Group = "priority" | "assignee" | "status" | "age" | "team" | "epic" | "wave";
export const GROUP_LABEL: Record<Group, string> = { priority: "Priority", assignee: "Assignee", status: "Status", age: "Age", team: "Team", epic: "Epic", wave: "Wave" };
const ICON: Record<Group, React.ReactNode> = {
  priority: <><path d="M4 17V3" /><path d="M4 4h9l-2 3 2 3H4" /></>,
  assignee: <><circle cx="10" cy="7" r="3" /><path d="M4 17c.8-3 3-4.5 6-4.5s5.2 1.5 6 4.5" /></>,
  status: <><circle cx="10" cy="10" r="7" /><path d="M6.5 10.2l2.4 2.4 4.6-4.8" /></>,
  age: <><circle cx="10" cy="10" r="7" /><path d="M10 6v4.3l3 1.7" /></>,
  team: <><circle cx="7" cy="7" r="2.8" /><path d="M2 16c.5-2.6 2.4-4 5-4s4.5 1.4 5 4" /><circle cx="14" cy="8" r="2.3" /><path d="M13 12.3c2.6-.2 4.4 1 5 3.7" /></>,
  epic: <><path d="M10 2l7 4-7 4-7-4z" /><path d="M3 10l7 4 7-4" /></>,
  wave: <><path d="M2 7c2-2.4 4-2.4 6 0s4 2.4 6 0 3-2 4-1" /><path d="M2 13c2-2.4 4-2.4 6 0s4 2.4 6 0 3-2 4-1" /></>,
};
const GroupIcon = ({ g }: { g: Group }) => (
  <svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" >{ICON[g]}</svg>);
const STATUS_ORDER = ["done", "in_review", "in_qa", "in_progress", "blocked", "todo"];
const PRIORITY_ORDER = ["urgent", "high", "medium", "low", "none"];
const TOP = 8;  // rows a widget shows before "N others"

export const REST = "*more";  // the "N others" row
export const TOTAL = "*total";  // the Total row: every ticket in the widget

/** How a widget's tickets fall into groups: how many in each, who is in each, and the order the rows show.
 *  Pure, so a link's address can rebuild the list of tickets its row opens. */
export function grouped(tickets: Tk[], g: Group, today: string) {
  const label = (t: Tk) => g === "status" ? t.status : g === "assignee" ? (t.assignee ?? "") : g === "priority" ? (t.priority ?? "none") : g === "age" ? ageBucket(t.created, t.status, today)
    : g === "team" ? t.team : g === "wave" ? String(t.wave ?? "") : (t.epic ?? "");
  const n: Record<string, number> = {};
  const by: Record<string, Tk[]> = {};
  tickets.forEach((t) => { const k = label(t); n[k] = (n[k] ?? 0) + 1; (by[k] ??= []).push(t); });
  const order = (a: string, b: string) => g === "status" ? STATUS_ORDER.indexOf(a) - STATUS_ORDER.indexOf(b)
    : g === "priority" ? PRIORITY_ORDER.indexOf(a) - PRIORITY_ORDER.indexOf(b) : g === "age" ? AGE_BUCKETS.indexOf(a) - AGE_BUCKETS.indexOf(b)
    : g === "wave" ? Number(a || 99) - Number(b || 99) : n[b] - n[a] || a.localeCompare(b);
  const keys = Object.keys(n).sort(order);
  return { label, n, by, keys, rest: keys.slice(TOP) };
}

/** What a group's name reads as on screen (a person's full name, a team's title...). */
export function useShow(epicName?: (k: string | null) => string) {
  return makeShow(usePeople().name, epicName);
}
/** The same, for a page that has its own `name` already (and calls its hooks before a loading guard). */
export function makeShow(name: (u?: string | null) => string, epicName?: (k: string | null) => string) {
  return (g: Group, v: string) => g === "status" ? statusLabel(v) : g === "assignee" ? (v ? name(v) : "Unassigned") : g === "priority" ? v[0].toUpperCase() + v.slice(1)
    : g === "age" ? v : g === "team" ? teamName(v) : g === "wave" ? (v ? `Wave ${v}` : "Not ranked") : (epicName ? epicName(v || null) : v);
}

/** The panel state lives in the address (`?pick=Tasks~status~done`), so a row is a real link: it can be shared, reloaded, and followed by an AI colleague. */
export function usePick(param: string) {
  const [sp, setSp] = useSearchParams();
  const { pathname } = useLocation();
  const set = (v: string | null) => setSp((p) => { const n = new URLSearchParams(p); if (v) { n.set(param, v); n.delete("view"); } else n.delete(param); return n; });
  const href = (v: string) => { const n = new URLSearchParams(sp); n.set(param, v); n.delete("view"); return `${pathname}?${n}`; };
  return { pick: sp.get(param), set, href };
}
export type PickState = ReturnType<typeof usePick>;

/** The ticket list a `widget~group~value` address opens, or null when it names nothing that exists (an old link). */
export function drill(token: string | null, widgets: Record<string, { tickets: Tk[]; today: string }>, show: (g: Group, v: string) => string): { title: string; tickets: Tk[] } | null {
  if (!token) return null;
  const [w, g, v] = token.split("~") as [string, Group, string | undefined];
  const src = widgets[w];
  if (!src || !(g in GROUP_LABEL) || v === undefined) return null;
  const gr = grouped(src.tickets, g, src.today), what = w.toLowerCase();
  if (v === TOTAL) return src.tickets.length ? { title: `${src.tickets.length} ${what}`, tickets: src.tickets } : null;
  if (v === REST) {
    const list = src.tickets.filter((t) => gr.rest.includes(gr.label(t)));
    return list.length ? { title: `${list.length} more ${what} · ${GROUP_LABEL[g]}`, tickets: list } : null;
  }
  return v in gr.n ? { title: `${gr.n[v]} ${what} · ${GROUP_LABEL[g]}: ${show(g, v)}`, tickets: gr.by[v] } : null;
}

export function GroupWidget({ title, note, rows, tickets, dflt, groups, today, epicName, picker }: {
  title: string; note?: string; rows?: number; tickets: Tk[]; dflt: Group;  /* rows: show this many, scroll for the rest */ groups: Group[]; today: string; epicName?: (k: string | null) => string; picker: PickState;
}) {
  const showFor = useShow(epicName);
  const [g, setG] = useState<Group>(dflt);
  const { n, by, keys, rest } = grouped(tickets, g, today);
  const show = (v: string) => showFor(g, v);
  const token = (v: string) => `${title}~${g}~${v}`;
  /** The bar's colours: how many of the group's tickets sit at each priority, so a long bar full of red reads as "important". */
  const fill = (k: string) => g === "priority"
    ? [<span key={k} style={{ flex: 1, background: barColor("priority", k) }} />]
    : PRIORITY_KEYS.map((p) => [p, by[k].filter((t) => priorityOf(t.priority) === p).length] as const).filter(([, c]) => c)
        .map(([p, c]) => <span key={p} style={{ flex: c, background: barColor("priority", p) }} title={`${c} ${PRIORITY_LABEL[p].toLowerCase()}`} />);
  const max = Math.max(1, ...Object.values(n));
  const restCount = rest.reduce((m, k) => m + n[k], 0);
  return (
    <section className="card widget" aria-label={title}>
      <div className="row" style={{ marginBottom: 8, flexWrap: "nowrap" }}>
        <b>{title}</b><span className="k">{tickets.length}{note ? ` ${note}` : ""}</span>
        <span className="seg" role="group" aria-label={`Group ${title} by`}>
          {groups.map((x) => <button key={x} aria-pressed={x === g} aria-label={GROUP_LABEL[x]} title={`Group by ${GROUP_LABEL[x].toLowerCase()}`} onClick={() => setG(x)}><GroupIcon g={x} /></button>)}
        </span>
      </div>
      <div className={rows ? "wscroll fixedrows" : undefined} style={rows ? { height: rows * 28 } : undefined}>
      {keys.length === 0 && <div className="k" style={{ padding: "8px 0" }}>None</div>}
      {(rows ? keys : keys.slice(0, TOP)).map((k) => (
        <GoLink key={k} className="wrow" href={picker.href(token(k))} onGo={() => picker.set(token(k))}>
          <span className="wl" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>{(g === "status" || g === "priority") && <Glyph k={k} />}{show(k)}</span>
          <b className="wn">{n[k]}</b>
          <span className="wbar"><span className="wfill" style={{ width: `${(100 * n[k]) / max}%` }}>{fill(k)}</span></span>
          <span className="k">›</span>
        </GoLink>
      ))}
      {!rows && rest.length > 0 && (
        <GoLink className="wrow" href={picker.href(token(REST))} onGo={() => picker.set(token(REST))}>
          <span className="wl">{rest.length} others</span><b className="wn">{restCount}</b><span className="wbar" /><span className="k">›</span>
        </GoLink>)}
      </div>
      {g !== "priority" && tickets.length > 0 && (
        <div className="wlegend" aria-label="Bar colours show priority">Bars show priority:
          {PRIORITY_KEYS.map((p) => <span key={p}><i style={{ background: barColor("priority", p) }} />{PRIORITY_LABEL[p]}</span>)}</div>)}
      {rows && (
        <div className="row" style={{ borderTop: "1px solid var(--line-2)", marginTop: 8, paddingTop: 6, flexWrap: "nowrap" }}>
          <span className="k">Total {title.toLowerCase()}{note ? ` ${note}` : ""}</span>
          <GoLink style={{ marginLeft: "auto", color: "var(--ink)", fontWeight: 700, textDecoration: "none" }} title="See every ticket" href={picker.href(token(TOTAL))} onGo={() => picker.set(token(TOTAL))}>{tickets.length}</GoLink>
        </div>)}
    </section>
  );
}

/** The ticket list for a clicked group. `side`: beside a modal, not over it; `inline`: under an embedded view; `fixed`: pinned to the window edge (Dashboards). */
export function TicketPanel({ tickets, plane, ...rest }: { title: string; tickets: Tk[]; plane: string; onClose: () => void; fixed?: boolean; side?: boolean; inline?: boolean }) {
  const { name } = usePeople();
  const who = (t: Tk) => (t.assignee ? name(t.assignee) : "Unassigned");
  return <ListPanel<Tk> {...rest} rows={tickets}
    find={(t) => `${t.key} ${t.title} ${t.priority ?? "none"} ${who(t)} ${statusLabel(t.status)}`}
    cols={[{ head: "ID", width: "70px", cell: (t) => <TicketKey k={t.key} plane={plane} /> },
      { head: "Summary", width: "minmax(0, 1fr)", cell: (t) => t.title, tip: (t) => t.title },
      { head: "Priority", width: "52px", cell: (t) => (t.priority && t.priority !== "none" ? t.priority[0].toUpperCase() + t.priority.slice(1) : "—") },
      { head: "Assignee", width: "58px", cell: (t) => (t.assignee ? name(t.assignee).split(" ")[0] : "—"), tip: who },
      { head: "Status", width: "76px", cell: (t) => <span className={`pill sm ${statusClass(t.status)}`}><Glyph k={t.status} size={11} /> {statusLabel(t.status)}</span> }]} />;
}

/** Latest test results by initiative (or team, type, category), from the same data as Executive Pulse. */
export function AutomationWidget({ initiative }: { initiative?: string }) {
  // on an initiative's pop-up: only that initiative's tests; on Dashboards: all of them, by initiative
  const all = useApi<{ automation: { groups: AutoGroups } }>(initiative ? null : "/api/exec");
  const one = useApi<{ total: number; groups: AutoGroups }>(initiative ? `/api/automation/initiative/${initiative}` : null);
  const groups = initiative ? one.data?.groups : all.data?.automation.groups;
  return (
    <section className="card widget" aria-label="Automation">
      <div className="row" style={{ marginBottom: 8, flexWrap: "nowrap" }}>
        <b>Automation</b><span className="pill" title="The latest nightly run" style={{ background: "#eceafb", color: "#4338ca", alignSelf: "center" }}>latest run</span>
      </div>
      {initiative && one.data?.total === 0 ? <p className="k" style={{ margin: 0 }}>No automated tests are linked to this initiative.</p>
        : groups ? <ResultsPanel groups={groups} initial={initiative ? "type" : "initiative"} /> : <p className="k" style={{ margin: 0 }}>Loading…</p>}
    </section>
  );
}
