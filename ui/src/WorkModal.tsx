/** A theme, an initiative or an epic opened up: a one-line title, important links, number tiles and widgets of its tickets (Tasks, Bugs, Automation), each groupable;
 *  click a group for the list of tickets. The title, the Open-in-Plane button and every ticket link into Plane.
 *  Boards: KPulse-Theme / KPulse-Initiative / KPulse-Epic. */
import { useEffect, useRef, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { GoLink, itemHref } from "./links";
import { statusClass, statusLabel, teamName, usd } from "./format";
import { planUrl } from "./Plane";
import { Icon } from "./Icons";
import { LinksBar } from "./LinksBar";
import { FlowView } from "./FlowView";
import { CodeWidget, type Code } from "./CodeWidget";
import Playbook from "./Playbook";
import { AutomationWidget, GroupWidget, TicketPanel, drill, usePick, useShow, type Group, type Tk } from "./Widgets";
import { useComments } from "./Comments";
import { useApi } from "./useApi";
import { usePeople } from "./usePeople";

type Roles = { em: string | null; pm: string | null; dev_lead: string | null; qa_lead: string | null };
type EpicRef = { key: string; name: string; team: string; due: string; done: number; total: number; plan_key: string | null };
type InitRef = { key: string; text: string; status: string | null; progress: number | null; due: string; plan_key: string | null };
type Work = { kind: "initiative" | "epic" | "theme"; full_title?: string; initiatives?: InitRef[]; key: string; title: string; due: string; days_left: number; progress: number | null; plan_key: string | null;
  plane: string; today: string; tickets: Tk[]; roles: Roles | null; initiative: { key: string; title: string; theme_no: number | null; quarter: string; theme_key?: string | null; theme_title?: string | null } | null; epics?: EpicRef[]; team?: string;
  teams?: string[]; links?: Record<string, string>; state?: string | null; code: Code[]; theme_plan_key?: string | null; owner?: string; status?: string | null; suggested?: string | null; quarter?: string; theme_no?: number | null; theme_key?: string | null; theme_title?: string | null;
  flow?: string | null; target?: number | null; current?: number | null; unit?: string | null; done?: number; total?: number; note?: string | null };

const themeRef = (x: { theme_key?: string | null; quarter?: string; theme_no?: number | null }) => x.theme_key || `${x.quarter}:${x.theme_no}`;
const themeName = (title: string | null | undefined, no: number | null | undefined) => (no ? `Theme-${no}` : title ?? "Theme");  // a standing theme has no number
const GROUPS: Group[] = ["priority", "assignee", "status", "age"];
const OPEN = (t: Tk) => t.status !== "done";

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
/** Working days (Mon to Fri) from `today` to `due`: negative when due has passed. */
const businessDays = (today: string, due: string) => {
  const a = Date.parse(today), b = Date.parse(due), step = b >= a ? 1 : -1;
  let n = 0;
  for (let t = a; step > 0 ? t < b : t > b; t += step * 86400000) { const d = new Date(step > 0 ? t + 86400000 : t).getUTCDay(); if (d !== 0 && d !== 6) n += step; }
  return n;
};
const dueText = (n: number) => (n === 0 ? "today" : n > 0 ? `in ${n} business day${n === 1 ? "" : "s"}` : `${-n} business day${n === -1 ? "" : "s"} ago`);
const dueDay = (iso: string) => new Date(iso + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/** `embed`: the same view placed inside a page (the Playground chat) instead of over it: collapsible, no backdrop, no Esc. */
export default function WorkModal({ item, onClose, onOpen, embed = false, page, playbookOpen = false }: { item: string; onClose: () => void; onOpen: (item: string) => void; embed?: boolean; page?: string; playbookOpen?: boolean }) {
  const here = useLocation().pathname;
  const href = (it: string) => itemHref(page ?? here, it);  // where the link really goes: this page, or `page` when the panel is embedded elsewhere
  const { data, error } = useApi<Work>(`/api/work/${item}`);
  const { name } = usePeople();
  const picker = usePick("wpick");  // the open ticket list is in the address: `?wpick=Tasks~status~done` or `?wpick=stage~<key>`
  const show = useShow();
  const box = useRef<HTMLDivElement>(null);
  const [playbook, setPlaybook] = useState(playbookOpen);
  const [collapsed, setCollapsed] = useState(embed);  // (the playbook panel shows either way)  // in the Playground the panel starts closed: the chat is the point
  const [flow, setFlow] = useState(false);
  useEffect(() => setFlow(false), [item]);
  const [row, setRow] = useState<HTMLDivElement | null>(null);  // the modal's row: lists open on its right edge
  const codeOpen = !embed && (useSearchParams()[0].get("view") ?? "").startsWith("PRs and Commits~");
  const { on: commenting } = useComments();  // Esc and a click outside belong to comment mode while it is on

  useEffect(() => { if (!embed) box.current?.focus(); }, [item, embed]);
  useEffect(() => {
    if (embed && !flow) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !commenting && !new URLSearchParams(location.search).has("view")) { if (flow) setFlow(false); else if (picker.pick) picker.set(null); else onClose(); } };
    document.addEventListener("keydown", key, true);  // capture: read the address before the open list closes itself
    return () => document.removeEventListener("keydown", key, true);
  });  // re-bound every render: it reads the current address
  const panel = (() => {
    if (!data || !picker.pick) return null;
    return drill(picker.pick, { Tasks: { tickets: data.tickets.filter((t) => t.type !== "Bug" && OPEN(t)), today: data.today }, Bugs: { tickets: data.tickets.filter((t) => t.type === "Bug" && OPEN(t)), today: data.today } }, show);
  })();

  const body = () => {
    if (error) return <div className="error" role="alert" style={{ margin: 28 }}>Couldn't load this: {error}</div>;
    if (!data) return <p className="empty" style={{ margin: 28 }}>Loading…</p>;
    const w = data;
    const tickets = w.tickets;
    const tasks = tickets.filter((t) => t.type !== "Bug"), bugs = tickets.filter((t) => t.type === "Bug");
    const blocked = tasks.filter((t) => t.status === "blocked");
    const teams = w.kind === "epic" ? [w.team!] : w.teams ?? [];
    const target = w.target ? `${w.unit === "usd" ? usd(w.current) : w.current} of ${w.unit === "usd" ? usd(w.target) : w.target}` : null;
    const tile = (k: string, v: string, sub: string, red = false) => (
      <div className="card tile"><div className="k">{k}</div><div className="v" style={red ? { color: "var(--bad)" } : undefined}>{v}</div><div className="k" title={sub}>{sub}</div></div>);
    return (
      <>
        <header className="mhead">
          {embed && <button className="chevb" aria-expanded={!collapsed} aria-label={collapsed ? "Expand" : "Collapse"} title={collapsed ? "Expand" : "Collapse"} onClick={() => setCollapsed(!collapsed)}>{collapsed ? "▸" : "▾"}</button>}
          <div className="tline one">
            {w.kind === "initiative" && !embed && <><span className="part"><Icon name="Theme" size={18} /><GoLink className="crumb" title={`${w.theme_title ?? "Theme"}: see the whole theme`} href={href(`theme/${themeRef(w)}`)} onGo={() => onOpen(`theme/${themeRef(w)}`)}>{themeName(w.theme_title, w.theme_no)}</GoLink></span><span className="sep">|</span></>}
            {w.kind === "epic" && w.initiative && <>
              <span className="part"><Icon name="Theme" size={18} /><GoLink className="crumb" title={`${w.initiative.theme_title ?? "Theme"}: see the whole theme`} href={href(`theme/${themeRef(w.initiative)}`)} onGo={() => onOpen(`theme/${themeRef(w.initiative!)}`)}>{themeName(w.initiative.theme_title, w.initiative.theme_no)}</GoLink></span><span className="sep">|</span>
              <span className="part"><Icon name="Initiatives" size={18} /><GoLink className="crumb" href={href(`initiative/${w.initiative.key}`)} onGo={() => onOpen(`initiative/${w.initiative!.key}`)}>{w.initiative.title}</GoLink></span><span className="sep">|</span></>}
            <span className="part name"><Icon name={w.kind === "initiative" ? "Initiatives" : w.kind === "epic" ? "Epic" : "Theme"} size={20} />
              <h2 id="work-title" title={w.full_title && w.full_title !== w.title ? w.full_title : w.title}>{w.plan_key
                ? <a className="tlink" href={planUrl(w.plane, w.plan_key)} target="_blank" rel="noopener noreferrer" title="Open in Plane">{w.title}</a>
                : w.title}{w.kind === "theme" && w.theme_no ? ` (Theme-${w.theme_no})` : ""}</h2></span>
            {(w.state || w.status) && <span className="part"><span className={`pill ${statusClass(w.status)}`} title="The initiative's state in Plane">{w.state || statusLabel(w.status!)}</span></span>}
            {embed && w.kind === "initiative" && <span className="part"><button className="pill" aria-expanded={playbook} title="The initiative's four phases and what each delivers" onClick={() => setPlaybook(!playbook)} style={{ background: playbook ? "#4338ca" : "#eceafb", color: playbook ? "#fff" : "#4338ca", border: 0, cursor: "pointer", font: "inherit", fontSize: 12, fontWeight: 600 }}>Playbook</button></span>}
          </div>
          <div className="row" style={{ flexWrap: "nowrap" }}>
            {w.suggested && <span className="k" title="KPulse's own read of the tickets and numbers">KPulse thinks: {statusLabel(w.suggested).toLowerCase()}</span>}
            {embed
              ? <button className="btn" onClick={onClose} aria-label="Close" title="Remove from the chat">×</button>
              : <button className="btn iconb" onClick={onClose} aria-label="Close" title="Close (Esc)"><Icon name="Close" size={18} /></button>}
          </div>
        </header>
        {embed && playbook && w.kind === "initiative" && <Playbook initiative={w.key} />}
        {!(embed && collapsed) && <LinksBar links={w.links ?? {}} onFlow={w.flow ? () => setFlow(true) : undefined} />}
        {flow && w.flow && <FlowView code={w.flow} doc={w.links?.Design} onClose={() => setFlow(false)} />}
        {!(embed && collapsed) && <div className="mbody">
          <div className="k" style={{ minHeight: 20 }}>{w.note}</div>
          <div className={"kpis" + (w.kind === "epic" ? "" : " five")}>
            {w.kind !== "epic" && tile("Epics", String(w.epics?.length ?? 0), w.kind === "theme" ? plural(w.initiatives?.length ?? 0, "initiative") : "in this initiative")}
            {tile("Tasks", String(tasks.length), tasks.length ? `${tasks.filter((t) => !OPEN(t)).length} done${blocked.length ? ` · ${blocked.length} blocked` : ""}` : target ?? "none yet")}
            {tile("Teams", String(teams.length), teams.join(", ") || "—")}
            {tile("Bugs", String(bugs.length), bugs.length ? `${bugs.filter(OPEN).length} open` : "none")}
            {tile("Due Dt", dueDay(w.due), dueText(businessDays(w.today, w.due)))}
          </div>
          {/* the same four widgets, the same size, for every theme, initiative and epic; one with nothing to show is simply empty */}
          <div className="widgets">
            <GroupWidget title="Tasks" rows={5} note="open" tickets={tasks.filter(OPEN)} dflt="assignee" groups={tasks.some((t) => t.wave) ? [...GROUPS, "wave"] : GROUPS} today={w.today} picker={picker} />
            <GroupWidget title="Bugs" rows={5} note="open" tickets={bugs.filter(OPEN)} dflt="assignee" groups={GROUPS} today={w.today} picker={picker} />
            <CodeWidget code={w.code} into={embed ? null : row} />
            {w.kind === "theme" ? (
              <section className="card widget" aria-label="Initiatives">
                <div className="row" style={{ marginBottom: 8 }}><b>Initiatives</b><span className="k">{w.initiatives?.length ?? 0}</span></div>
                <div className="wscroll fixedrows" style={{ height: 5 * 28 }}>
                  {(w.initiatives ?? []).map((i) => (
                    <div key={i.key} className="irow">
                      <span style={{ flex: 1, minWidth: 0 }}><GoLink className="lnk" style={{ fontSize: 14 }} href={href(`initiative/${i.key}`)} onGo={() => onOpen(`initiative/${i.key}`)}>{i.text}</GoLink>
                        {i.plan_key && <a className="plane" href={planUrl(w.plane, i.plan_key)} target="_blank" rel="noopener noreferrer" title="Open in Plane" aria-label="Open in Plane">↗</a>}</span>
                      <span className={`pill ${statusClass(i.status)}`}>{i.status ? statusLabel(i.status) : "Planned"}</span>
                      <span className="bar" style={{ width: 60, flex: "none" }}><span style={{ width: `${Math.round((i.progress ?? 0) * 100)}%` }} /></span>
                    </div>))}
                </div>
              </section>) : <AutomationWidget initiative={w.kind === "initiative" ? w.key : undefined} />}
          </div>
        </div>}
        {embed && !collapsed && panel && <TicketPanel inline title={panel.title} tickets={panel.tickets} plane={w.plane} onClose={() => picker.set(null)} />}
      </>
    );
  };

  if (embed) return <div className="modal embed" role="region" aria-labelledby="work-title" ref={box}>{body()}</div>;
  return (
    <div className="mback" onMouseDown={(e) => { if (e.target === e.currentTarget && !commenting) onClose(); }}>
      <div ref={setRow} className={"mrow" + (panel || codeOpen ? " joined" : "")}>
        <div className="modal" role="dialog" aria-modal="true" aria-labelledby="work-title" tabIndex={-1} ref={box}>{body()}</div>
        {panel && data && <TicketPanel side title={panel.title} tickets={panel.tickets} plane={data.plane} onClose={() => picker.set(null)} />}
      </div>
    </div>
  );
}
