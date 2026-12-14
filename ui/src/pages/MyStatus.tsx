import { ResultsPanel, type AutoGroups } from "../ExecAutomation";
import { Glyph, TYPE_LABEL, WithGlyph } from "../Glyphs";
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { GoLink, itemHref } from "../links";
import { del, get, patch, post, put } from "../api";
import { Loading, Page, useMe, useViewAs } from "../Shell";
import { day, statusClass, statusLabel, teamName, time } from "../format";
import { TicketKey, linkify, planUrl, usePlane } from "../Plane";
import { useApi } from "../useApi";
import { Icon } from "../Icons";
import { Ic } from "../GroupIcons";
import { usePeople } from "../usePeople";
import type { Tk } from "../Widgets";
import WorkModal from "../WorkModal";

type Person = { username: string; name: string; title: string; team: string; manager: string; joined: string };
type Update = { done: string; next: string; blocked: string; at: string; posted_ok: boolean };
type TeamRow = { team: string; people: number; lead: string | null; companies: Record<string, number> };
type Data = { person: Person; manager: Person | null; team: string; sprint: { name: string; goal: string } | null; is_new: boolean; updates: Update[]; synced_at: string | null };
type Member = { person: Person; ticket: unknown };
type Init = { key: string; text: string; short: string; theme_no: number | null; quarter: string; status: string | null; plan_key: string | null; teams: string[]; why: string[] };
type PR = { repo: string; number: number; title: string; state: string; ci: string | null; ticket: string | null; reviewers: string[]; updated: string | null };
type Run = { repo: string; number: number; title: string; ci: string; ticket: string | null };
type Action = { id: number; person: string; text: string; created_by: string; done: boolean; created_at: string };
type Chat = { connected: boolean; total: number; channels: { name: string; count: number }[]; latest: { channel: string; at: string; text: string; id: string }[] };
type Blocker = { text: string; by: string; at: string };
type Work = { chat: Chat; chat_url: string; initiatives: Init[]; sprint: { name: string } | null; sprint_tickets: Tk[]; attention: (Tk & { reasons: string[] })[]; blockers: { key: string; title: string; assignee: string | null; status: string; age: number; blocks: string }[]; checks: { kind: string; text: string; detail: string }[]; blocked: (Tk & { blocked_by: Blocker | null })[]; prs: PR[];
  ci: { passed: number; failed: number; running: number; total: number; pass_pct: number | null; runs: Run[] }; plane: string; gitea: string;
  automation: { total: number; passed: number; failed: number; skipped: number; pass_pct: number | null; groups: AutoGroups; failing: { name: string; type: string | null }[] } };

const first = (name: string) => name.split(" ")[0];

/** A small filled star after the team manager's name (the pill's tooltip says what it means). */
const ManagerStar = () => (
  <svg width="12" height="12" viewBox="0 0 20 20" role="img" aria-label="Manager of the team" style={{ marginLeft: 5, marginTop: -1 }}>
    <path d="M10 1.6l2.5 5.4 5.9.7-4.4 4 1.2 5.8L10 14.6 4.8 17.5 6 11.7 1.6 7.7l5.9-.7z" fill="currentColor" />
  </svg>);

export default function MyStatus() {
  const { username = "me" } = useParams();
  const nav = useNavigate();
  const me = useMe();
  const { user: viewAs } = useViewAs();
  const target = username === "me" && viewAs ? viewAs : username;  // "me" means whoever you are viewing as
  const { name } = usePeople();
  const [params, setParams] = useSearchParams();
  const item = params.get("item");  // an initiative opened from a widget: the panel opens right here, on this page
  const openItem = (it: string) => setParams((p) => { const n = new URLSearchParams(p); n.set("item", it); return n; });
  const closeItem = () => setParams((p) => { const n = new URLSearchParams(p); n.delete("item"); return n; });
  const { data, error, reload } = useApi<Data>(`/api/status/${target}`);
  const work = useApi<Work>(`/api/people/${target}/work`);
  const teams = useApi<TeamRow[]>("/api/teams");
  const plane = usePlane();
  const [menu, setMenu] = useState(false);
  const team = params.get("team") ?? data?.team ?? "";
  const members = useApi<{ members: Member[] }>(team ? `/api/teams/${encodeURIComponent(team)}` : null);
  if (!data) return <Page title="My Status"><Loading error={error} /></Page>;
  const mine = target === "me" || target === me?.username;
  const p = data.person;

  const chooseTeam = async (t: string) => {
    setMenu(false);
    try {
      const r = await get<{ members: Member[] }>(`/api/teams/${encodeURIComponent(t)}`);
      const lead = teams.data?.find((x) => x.team === t)?.lead;
      const mem = r.members.map((m) => m.person.username);
      const ctx = viewAs ?? me?.username;  // the context you are in: pick the team's page for that person if they are in it
      const who = ctx && mem.includes(ctx) ? (viewAs ? ctx : "me") : mem.includes(lead ?? "") ? lead! : mem[0] ?? "me";
      nav(`/status/${who}?team=${encodeURIComponent(t)}`);
    } catch { /* the menu just closes; the page stays where it was */ }
  };
  const lead = teams.data?.find((t) => t.team === team)?.lead;  // the team's manager: shown first, with a star
  const ctxUser = viewAs ?? me?.username;
  const rank = (u: string) => (u === lead ? 0 : u === ctxUser ? 1 : 2);
  const people = [...(members.data?.members ?? [])].map((m) => m.person).sort((a, b) => rank(a.username) - rank(b.username) || first(a.name).localeCompare(first(b.name)));
  const here = (u: string) => u === target || (target === "me" && u === me?.username);

  return (
    <Page title={mine ? "My Status" : p.name} wide>
      <div className="row" style={{ gap: 8, position: "relative" }}>
        <span className="qmenu">
          <button className="btn" style={{ minHeight: 34, fontWeight: 600, fontSize: 14 }} aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>
            <span className="k" style={{ fontSize: 12, letterSpacing: ".06em", marginRight: 8 }}>TEAM</span>{teamName(team)} ▾</button>
          {menu && (
            <div role="menu" className="fmenu" style={{ width: 260, maxHeight: 360, overflowY: "auto" }}>
              <div className="k" style={{ fontSize: 12, letterSpacing: ".06em", padding: "4px 10px" }}>ALL TEAMS · {teams.data?.length ?? 0}</div>
              {(teams.data ?? []).map((t) => (
                <button key={t.team} role="menuitemradio" aria-checked={team === t.team} style={{ display: "flex" }} onClick={() => chooseTeam(t.team)}>
                  {team === t.team ? "✓ " : ""}{teamName(t.team)}<span className="k" style={{ marginLeft: "auto", fontSize: 13 }}>{t.people}</span></button>))}
            </div>)}
        </span>
        <span className="vr" />
        {people.map((m) => (
          <Link key={m.username} to={`/status/${m.username === me?.username && !viewAs ? "me" : m.username}?team=${encodeURIComponent(team)}`} className="whopill" aria-current={here(m.username)} title={`${m.name} · ${m.title}${m.username === lead ? " · manager of the team" : ""}`}>
            {first(m.name)}{m.username === lead && <ManagerStar />}{m.username === ctxUser ? " (you)" : ""}</Link>))}
      </div>

      {!mine && (
        <div className="row" style={{ alignItems: "baseline" }}>
          <h2 style={{ margin: 0, fontSize: 20 }}>{p.name}</h2><span className="k">{p.title} · {teamName(p.team)}{data.manager ? ` · reports to ${data.manager.name}` : ""}</span>
        </div>)}

      {lead === p.username && team ? <TeamStatus team={team} name={name} plane={plane} onOpen={openItem} />
      : work.data ? <Widgets w={work.data} name={name} plane={plane} onOpen={openItem} who={target} owner={p.username} first={first(p.name)} teams={teams.data ?? []} viewer={viewAs ?? me?.username ?? ""} onChange={work.reload} /> : <Loading error={work.error} />}

            {item && <WorkModal key={item} item={item} onClose={closeItem} onOpen={openItem} />}
    </Page>
  );
}

function Card({ title, n, sub, children, blank = false, span = false, footer, lit }: { lit?: boolean | null; title: string; n?: number | string; sub?: string; children: React.ReactNode; blank?: boolean; span?: boolean; footer?: React.ReactNode }) {
  return (
    <section className={"card widget pcard" + (blank ? " blank" : "")} style={{ ...(span ? { gridColumn: "1 / -1", height: "auto" } : {}), transition: "opacity .15s, box-shadow .15s", opacity: lit === false ? 0.45 : 1, boxShadow: lit ? "0 0 0 3px #4F46E5" : undefined }} aria-label={title}>
      <div className="row" style={{ marginBottom: 6 }}><b>{title}</b>{n !== undefined && <span className="k">{n}</span>}{sub && <span className="k">· {sub}</span>}</div>
      <div className="wscroll">{children}</div>
      {footer && <div className="wfoot">{footer}</div>}
    </section>);
}
const Row = ({ left, sub, right }: { left: React.ReactNode; sub?: React.ReactNode; right?: React.ReactNode }) => (
  <div className="prow" style={{ whiteSpace: "nowrap", padding: "3px 0" }}>
    <div style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "baseline", gap: 8, overflow: "hidden" }}>
      <div style={{ fontSize: 14, flex: "0 1 auto", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>{left}</div>
      {sub && <div className="k" style={{ fontSize: 12, flex: "1 1 0", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>{sub}</div>}
    </div>{right}</div>);
const Pill = ({ s }: { s: string }) => <span className={`pill sm ${statusClass(s)}`}><Glyph k={s} size={11} /> {statusLabel(s)}</span>;
const Empty = ({ children }: { children: React.ReactNode }) => <p className="empty" style={{ margin: "4px 0 0" }}>{children}</p>;
const ciMark = (ci: string | null) => ci === "success" ? <span className="ci ok" title="The CI pipeline passed on this PR">✓ CI passed</span> : ci === "failure" || ci === "error" ? <span className="ci bad" title="The CI pipeline failed on this PR">✗ CI failed</span> : ci ? <span className="ci" title="The CI pipeline is still running">… CI running</span> : null;

function Widgets({ w, name, plane, onOpen, who, owner, first, teams, viewer, onChange }: { onChange: () => void; w: Work; name: (u?: string | null) => string; plane: string; onOpen: (item: string) => void; who: string; owner: string; first: string; teams: TeamRow[]; viewer: string }) {
  const here = useLocation().pathname;
  const tk = (t: Tk) => <><TicketKey k={t.key} plane={plane} arrow={false} /> {t.title}</>;
  const meta = (t: Tk) => `${t.type} · ${t.priority ?? "no priority"}`;
  return (
    <div className="widgets three">
      <Card title="Initiatives" n={w.initiatives.length}>
        {w.initiatives.length === 0 ? <Empty>Not involved in any open initiative.</Empty> : w.initiatives.map((i) => (
          <Row key={i.key} left={<><GoLink className="lnk" style={{ fontSize: 14 }} title={i.text} href={itemHref(here, `initiative/${i.key}`)} onGo={() => onOpen(`initiative/${i.key}`)}>{i.short}</GoLink>
            </>}
            sub={`Theme-${i.theme_no ?? "?"} · ${i.why.join(" · ")}`} right={i.status ? <Pill s={i.status} /> : <span className="pill idle">Planned</span>} />))}
      </Card>
      <Card title="Needs attention" n={w.checks.length + w.attention.length}>
        {w.checks.length + w.attention.length === 0 ? <Empty>Nothing needs attention.</Empty> : <>
          {w.checks.map((c) => <Row key={c.kind + c.text} left={<WithGlyph k={c.kind === "service" ? "failed" : c.kind}>{c.text}</WithGlyph>} sub={c.detail} />)}
          {w.attention.map((t) => <Row key={t.key} left={tk(t)} right={<span style={{ display: "inline-flex", gap: 4 }}>{t.reasons.slice(0, 2).map((r) => <span key={r} className="chipr">{r.replace(/^No update for (\d+) days/, (_, n) => `${statusLabel(t.status)} · ${n}d`)}</span>)}</span>} />)}</>}
      </Card>
      <Card title="Blocked by" n={w.blockers.length}>
        {w.blockers.length === 0 ? <Empty>Nothing is blocking {who === "me" ? "you" : first}.</Empty> : w.blockers.map((t) => (
          <Row key={t.key} left={<><TicketKey k={t.key} plane={plane} arrow={false} /> {t.title}</>} right={<span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}><span className="k" style={{ fontSize: 12 }}>{t.assignee ? name(t.assignee).split(" ")[0] : "Unassigned"} · {t.age}d</span><Pill s={t.status} /></span>} />))}
      </Card>
      <Card title="Sprint tickets" n={w.sprint_tickets.length} sub={w.sprint?.name}>
        {w.sprint_tickets.length === 0 ? <Empty>No tickets in this sprint.</Empty> : w.sprint_tickets.slice(0, 5).map((t) => <Row key={t.key} left={tk(t)} sub={meta(t)} right={<Pill s={t.status} />} />)}
      </Card>
      <Card title="CI runs" n={w.ci.total ? `${w.ci.total} on their PRs` : undefined}>
        {w.ci.total === 0 ? <Empty>No CI results on their PRs yet.</Empty> : <>
          <div className="row" style={{ gap: 10, flexWrap: "nowrap", alignItems: "baseline" }}>
            <div className="v" style={{ fontSize: 34 }}>{w.ci.pass_pct == null ? "—" : `${w.ci.pass_pct}%`}</div><div className="k">pass rate</div>
          </div>
          <div className="k" style={{ fontSize: 12, margin: "0 0 3px" }}>{w.ci.passed} passed · {w.ci.failed} failed · {w.ci.running} running</div>
          <div className="row" style={{ marginBottom: 4 }}>
            <span className="wbar"><span className="wfill" style={{ width: "100%" }}>
              {w.ci.passed > 0 && <span style={{ flex: w.ci.passed, background: "#2E7D5B" }} />}{w.ci.failed > 0 && <span style={{ flex: w.ci.failed, background: "#B42318" }} />}{w.ci.running > 0 && <span style={{ flex: w.ci.running, background: "#9A9A9A" }} />}
            </span></span>
          </div>
          {w.ci.runs.slice(0, 3).map((r) => <Row key={`${r.repo}#${r.number}`} left={<a href={`${w.gitea}/${r.repo}/pulls/${r.number}`} target="_blank" rel="noopener noreferrer"><b>{r.repo}#{r.number}</b></a>} sub={r.title}
            right={<span className={`ci ${r.ci === "success" ? "ok" : r.ci === "failure" || r.ci === "error" ? "bad" : ""}`}>{r.ci === "success" ? "Passed" : r.ci === "failure" || r.ci === "error" ? "Failed" : "Running"}</span>} />)}
        </>}
      </Card>
      <ActionCard key={`${who}:${owner}`} who={who} owner={owner} first={first} teams={teams} viewer={viewer} />
      <Card title="Automation" n={w.automation.total ? `${w.automation.total} tests they own` : undefined} sub={w.automation.total ? "latest run" : undefined}>
        {w.automation.total === 0 ? <Empty>No automated tests are owned by them yet.</Empty> : <>
          <div className="row" style={{ gap: 10, flexWrap: "nowrap", alignItems: "baseline" }}>
            <div className="v" style={{ fontSize: 34 }}>{w.automation.pass_pct == null ? "—" : `${w.automation.pass_pct}%`}</div><div className="k">pass rate</div>
          </div>
          <div className="k" style={{ fontSize: 12, margin: "0 0 4px" }}>{w.automation.passed} passed · {w.automation.failed} failed · {w.automation.skipped} skipped</div>
          <ResultsPanel groups={w.automation.groups} initial="type" fit />
          {w.automation.failing.length > 0 && <div style={{ marginTop: 10 }}>
            <div className="k" style={{ fontWeight: 600, fontSize: 12, marginBottom: 4 }}>Failing now</div>
            {w.automation.failing.map((f) => <div key={f.name} className="row" style={{ flexWrap: "nowrap", padding: "1px 0", borderTop: "1px solid var(--line-2)" }}><span style={{ flex: 1, fontSize: 12, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.name}</span><span className="k" style={{ fontSize: 12, display: "inline-flex", alignItems: "center", gap: 4 }}>{f.type && <Glyph k={f.type} size={13} />}{TYPE_LABEL[f.type ?? ""] ?? f.type}</span></div>)}
          </div>}
        </>}
      </Card>
      <Card title="PRs" n={w.prs.length}>
        {w.prs.length === 0 ? <Empty>No pull requests yet.</Empty> : w.prs.slice(0, 3).map((r) => (
          <Row key={`${r.repo}#${r.number}`} left={<><a href={`${w.gitea}/${r.repo}/pulls/${r.number}`} target="_blank" rel="noopener noreferrer"><b>{r.repo}#{r.number}</b></a> {r.title}</>}
            sub={<>{r.ticket && <><TicketKey k={r.ticket} plane={plane} arrow={false} /> · </>}{r.reviewers.length ? `reviewer ${r.reviewers.map((u) => name(u).split(" ")[0]).join(", ")}` : "no reviewer yet"}</>}
            right={<><span className={`pill ${r.state === "open" ? "prog" : r.state === "merged" ? "done" : "idle"}`}>{r.state[0].toUpperCase() + r.state.slice(1)}</span>{ciMark(r.ci)}</>} />))}
      </Card>
      <Card title="Mattermost" sub="last 7 days">
        <Messages chat={w.chat} url={w.chat_url} />
      </Card>
    </div>
  );
}

/** A blocked ticket and what is blocking it. Nothing in Plane says why a ticket is blocked, so anyone can write it here. */
function BlockedRow({ t, tk, name, plane, onChange }: { plane: string; t: Work["blocked"][number]; tk: React.ReactNode; name: (u?: string | null) => string; onChange: () => void }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(t.blocked_by?.text ?? "");
  const [err, setErr] = useState("");
  const save = async () => {
    setErr("");
    try { text.trim() ? await put(`/api/blockers/${t.key}`, { text }) : await del(`/api/blockers/${t.key}`); setEditing(false); onChange(); }
    catch { setErr("Couldn't save that."); }
  };
  return (
    <div className="prow" style={{ display: "block" }}>
      <div className="row" style={{ flexWrap: "nowrap" }}><div style={{ flex: 1, minWidth: 0, fontSize: 15 }}>{tk}</div><Pill s="blocked" /></div>
      {editing ? (
        <div className="row" style={{ flexWrap: "nowrap", gap: 6, marginTop: 6 }}>
          <input type="text" autoFocus aria-label={`What is blocking ${t.key}`} value={text} maxLength={300} placeholder="What is blocking it? (a ticket, a person, a decision)" style={{ flex: 1, minWidth: 0 }}
            onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") save(); if (e.key === "Escape") setEditing(false); }} />
          <button className="btn primary" style={{ minHeight: 32, fontSize: 14 }} onClick={save}>Save</button>
          <button className="btn" style={{ minHeight: 32, fontSize: 14 }} onClick={() => { setEditing(false); setText(t.blocked_by?.text ?? ""); }}>Cancel</button>
        </div>
      ) : t.blocked_by ? (
        <div className="bnote"><b>Blocked by:</b> {linkify(t.blocked_by.text, plane)} <span className="k">· {name(t.blocked_by.by).split(" ")[0]} · {day(t.blocked_by.at)}</span>
          <button className="lnk2" style={{ marginLeft: 6 }} onClick={() => setEditing(true)}>Edit</button></div>
      ) : (
        <div className="bnote none">Not recorded yet · <button className="lnk2" onClick={() => setEditing(true)}>Add what is blocking this</button></div>)}
      {err && <div className="error" role="alert" style={{ marginTop: 6 }}>{err}</div>}
    </div>
  );
}

const channelBar = (count: number, max: number) => <span className="wbar"><span className="wfill" style={{ width: `${(100 * count) / max}%` }}><span style={{ flex: 1, background: "var(--ink)" }} /></span></span>;

function Messages({ chat, url }: { chat: Chat; url: string }) {
  if (!chat.connected) return <p className="k" style={{ margin: 0, padding: "18px 0", lineHeight: 1.5 }}>Not connected yet.<br />KPulse's chat account isn't set up here, so there are no messages to count.</p>;
  if (chat.total === 0) return <Empty>No messages in the team channels in the last 7 days.</Empty>;
  const max = Math.max(...chat.channels.map((c) => c.count));
  return (
    <>
      <div style={{ fontSize: 14, marginBottom: 6 }}><b>{chat.total} message{chat.total === 1 ? "" : "s"}</b> in {chat.channels.length} channel{chat.channels.length === 1 ? "" : "s"}</div>
      {chat.channels.map((c) => (
        <div key={c.name} className="row" style={{ flexWrap: "nowrap", gap: 8, padding: "3px 0", fontSize: 14 }}>
          <span style={{ width: 110, flex: "none", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>#{c.name}</span><b style={{ width: 22, textAlign: "right" }}>{c.count}</b>{channelBar(c.count, max)}
        </div>))}
      <div className="k" style={{ fontSize: 12, letterSpacing: ".06em", margin: "10px 0 2px" }}>LATEST</div>
      {chat.latest.map((m) => (
        <div key={m.id} className="prow" style={{ display: "block" }}>
          <div className="k" style={{ fontSize: 13 }}>#{m.channel} · {day(m.at)} {time(m.at)}</div>
          <div style={{ fontSize: 14 }}>{m.text}</div>
        </div>))}
      <div className="k" style={{ fontSize: 12, marginTop: 8 }}>Counts and excerpts from the team channels, not an AI summary.</div>
    </>
  );
}

/** Things for this person to do. Anyone can add one, for this person or for a teammate or another team's manager; the person it is for,
 *  whoever added it, or an admin can tick or remove it. The add row sits at the bottom of the card. */
function ActionCard({ who, owner, first, teams, viewer }: { who: string; owner: string; first: string; teams: TeamRow[]; viewer: string }) {
  const me = useMe();
  const { name, people } = usePeople();
  const { data, reload } = useApi<Action[]>(`/api/actions?person=${who}`);
  const [text, setText] = useState("");
  const [target, setTarget] = useState(owner);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const myTeam = people.find((p) => p.username === viewer)?.team;
  const mates = people.filter((p) => p.team && p.team === myTeam).sort((a, b) => a.name.localeCompare(b.name));
  const leadMap = new Map<string, string[]>();  // one entry per manager, even when they lead several teams
  teams.filter((t) => t.lead && t.team !== myTeam && !mates.some((p) => p.username === t.lead)).forEach((t) => leadMap.set(t.lead!, [...(leadMap.get(t.lead!) ?? []), teamName(t.team)]));
  const leads = [...leadMap].map(([u, ts]) => ({ u, teams: ts }));
  const listed = (u: string) => mates.some((p) => p.username === u) || leads.some((l) => l.u === u);
  const run = async (f: () => Promise<unknown>) => { setErr(""); setOk(""); try { await f(); reload(); } catch (e: any) { setErr(e?.status === 403 ? "Only the person it's for, whoever added it, or an admin can change it." : "Couldn't save that."); } };
  const add = () => text.trim() && run(async () => {
    await post("/api/actions", { person: target, text });
    setText("");
    if (target !== owner) setOk(`Added for ${name(target)}.`);
  });
  const open = (data ?? []).filter((a) => !a.done).length;
  const can = (a: Action) => !!me && (me.is_admin || me.username === a.person || me.username === a.created_by);
  const label = (u: string) => (u === viewer ? "Me" : name(u).split(" ")[0]);
  return (
    <Card title="Action items" n={data ? `${open} open` : undefined} footer={<>
      {err && <div className="error" role="alert" style={{ marginBottom: 6 }}>{err}</div>}
      {ok && <div className="k" role="status" style={{ marginBottom: 6, fontSize: 13 }}>{ok}</div>}
      <div className="row" style={{ flexWrap: "nowrap", gap: 6 }}>
        <label className="row" style={{ flexWrap: "nowrap", gap: 4, flex: "none" }}><span title="Assign to" aria-hidden="true" style={{ display: "inline-flex", color: "var(--muted)" }}><Icon name="My Status" size={17} /></span>
          <select aria-label="Assign to" value={target} onChange={(e) => setTarget(e.target.value)} style={{ maxWidth: 130, padding: "6px 8px", fontSize: 14 }}>
            {!listed(owner) && <option value={owner}>{label(owner)}</option>}
            <optgroup label="My team">{mates.map((p) => <option key={p.username} value={p.username}>{label(p.username)}</option>)}</optgroup>
            {leads.length > 0 && <optgroup label="Managers of other teams">{leads.map((l) => <option key={l.u} value={l.u}>{name(l.u)} · {l.teams.join(", ")}</option>)}</optgroup>}
          </select></label>
        <input type="text" aria-label="New action item" value={text} placeholder={target === owner ? `Add an action item for ${first}…` : `Add an action item for ${name(target).split(" ")[0]}…`}
          style={{ flex: 1, minWidth: 0 }} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") add(); }} />
        <button className="btn primary" style={{ minHeight: 34, fontSize: 14 }} disabled={!text.trim()} onClick={add}>Add</button>
      </div></>}>
      {(data ?? []).length === 0 ? <Empty>No action items.</Empty> : (data ?? []).map((a) => (
        <div key={a.id} className="prow" style={{ alignItems: "flex-start" }}>
          <input type="checkbox" aria-label={`Mark done: ${a.text}`} checked={a.done} disabled={!can(a)} style={{ marginTop: 3, width: 16, height: 16 }}
            onChange={(e) => run(() => patch(`/api/actions/${a.id}`, { done: e.target.checked }))} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 15, textDecoration: a.done ? "line-through" : undefined, color: a.done ? "var(--muted)" : undefined }}>{a.text}</div>
            <div className="k" style={{ fontSize: 13 }}>Added by {name(a.created_by)} · {day(a.created_at)}</div>
          </div>
          {can(a) && <button className="lnk2" aria-label={`Remove: ${a.text}`} onClick={() => run(() => del(`/api/actions/${a.id}`))}>×</button>}
        </div>))}
    </Card>
  );
}

function UpdateForm({ team, onPosted, posted }: { team: string; onPosted: () => void; posted?: Update }) {
  const [f, setF] = useState({ done: "", next: "", blocked: "" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const today = posted && new Date(posted.at).toDateString() === new Date().toDateString();
  const send = async () => {
    setBusy(true);
    try {
      const r = await post<{ posted_ok: boolean }>("/api/updates", f);
      setMsg(!team ? "Saved." : r.posted_ok ? `Posted to #team-${team.toLowerCase()}.` : "Saved. Chat didn't answer, so it isn't posted there yet.");
      setF({ done: "", next: "", blocked: "" });
      onPosted();
    } catch { setMsg("Write at least one of done, next or blocked."); } finally { setBusy(false); }
  };
  return (
    <section className="card">
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 10 }}>
        <h2 style={{ margin: 0 }}>Today's update</h2>
        <span className={`pill ${today ? "ok" : "idle"}`}>{today ? "Posted today" : "Not posted yet"}</span>
      </div>
      <form className="stack" style={{ gap: 10 }} onSubmit={(e) => { e.preventDefault(); send(); }}>
        {([["done", "What you finished since the last update"], ["next", "What you'll do today"], ["blocked", "Anything stopping you? Say it early."]] as const).map(([k, ph]) => (
          <label key={k} className="k" style={{ display: "flex", flexDirection: "column", gap: 4 }}>{k[0].toUpperCase() + k.slice(1)}
            <textarea value={f[k]} placeholder={ph} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>
        ))}
        <div className="row"><button className="btn primary" disabled={busy}>{team ? `Post to #team-${team.toLowerCase()}` : "Save update"}</button>{msg && <span className="k" role="status">{msg}</span>}</div>
      </form>
    </section>
  );
}

type Over = { lead: string | null; sprint: { name: string } | null; totals: { total: number; done: number; blocked: number; qa_ready: number };
  members: { person: Person; total: number; done: number; blocked: number; qa: number; qa_tickets: Li[]; tickets: Li[]; now: Tk | null }[]; initiatives: Init[]; initiative_names: Record<string, string>;
  attention: (Tk & { reasons: string[]; assignee: string; initiative: string | null; team: string })[]; blocked: (Tk & { assignee: string; blocked_by: Blocker | null })[];
  blocked_by: { key: string; title: string; assignee: string | null; status: string; age: number; blocks: string }[]; gitea: string;
  prs: (PR & { author: string; initiative: string | null; team: string })[]; automation: Record<string, { total: number; pass_pct: number | null; groups: AutoGroups }> };
type TeamExec = { bugs: { open: number; external: number }; ci: { green_pct: number | null; runs: number } };

const tone = (n: number | null | undefined, good = 95, ok = 85) => (n == null ? undefined : n >= good ? "#2E7D5B" : n >= ok ? "#D9A400" : "#B42318");
const PR_COLOR: Record<string, string> = { merged: "#2E7D5B", open: "#4F46E5", closed: "#9A9A9A" };
const ST_COLOR: Record<string, string> = { todo: "#9A9A9A", in_progress: "#D9A400", in_review: "#4F46E5", in_qa: "#1E88A8", blocked: "#B42318" };
type Li = { key: string; title: string; status: string; assignee?: string };
type By = "author" | "team" | "initiative" | "state";
const BY_OPTS: [By, string, string][] = [["author", "Assignee", "person"], ["team", "Team", "team"], ["initiative", "Initiative", "target"], ["state", "Status", "type"]];

type Segs = { n: number; color: string; label: string }[];
/** One row of a bar widget: a name, a count (click it for the tickets behind it) and a bar split into segments. */
function BarRow({ label, n, max, segs, onOpen }: { label: string; n: number; max: number; segs: Segs; onOpen: () => void }) {
  return (
    <div className="wrow" style={{ cursor: "default", height: 30 }} title={segs.map((g) => `${g.n} ${g.label}`).join(", ")}>
      <span className="wl rowmain" style={{ width: 120, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{label}</span>
      <button className="wn lnk2" style={{ width: 30, fontWeight: 700, textAlign: "left" }} title="Click to see which ones" onClick={onOpen}>{n}</button>
      <span className="wbar" style={{ height: 10 }}><span className="wfill" style={{ width: `${(100 * n) / max}%` }}>{segs.filter((g) => g.n > 0).map((g) => <span key={g.label} style={{ flex: g.n, background: g.color }} />)}</span></span>
    </div>);
}

/** The tickets or PRs behind a number. */
function ListModal({ title, rows, onClose, plane, gitea }: { title: string; rows: (Li | (PR & { author: string }))[]; onClose: () => void; plane: string; gitea: string }) {
  const { name } = usePeople();
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  return (
    <div className="mback" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} style={{ flexBasis: 640, minHeight: 0 }}>
        <div className="mhead"><div style={{ flex: 1 }}><h2 style={{ margin: 0 }}>{title}</h2><div className="k">{rows.length} {rows.length === 1 ? "item" : "items"}</div></div><button className="btn" onClick={onClose} aria-label="Close">✕</button></div>
        <div className="mbody">{rows.length === 0 ? <Empty>Nothing here.</Empty> : rows.map((r) => "repo" in r
          ? <Row key={`${r.repo}#${r.number}`} left={<><a href={`${gitea}/${r.repo}/pulls/${r.number}`} target="_blank" rel="noopener noreferrer"><b>{r.repo}#{r.number}</b></a> {r.title}</>} sub={name(r.author)}
              right={<span style={{ display: "inline-flex", gap: 8 }}><span className={`pill sm ${r.state === "open" ? "prog" : r.state === "merged" ? "done" : "idle"}`}>{r.state[0].toUpperCase() + r.state.slice(1)}</span>{ciMark(r.ci)}</span>} />
          : <Row key={r.key} left={<><TicketKey k={r.key} plane={plane} arrow={false} /> {r.title}</>} sub={r.assignee ? name(r.assignee) : undefined} right={<Pill s={r.status} />} />)}</div>
      </div>
    </div>);
}

/** Rows grouped like the Automation widget: a title and group-by icons on top, then one row per group with a count and a bar split by `seg`. */
function GroupBars<T>({ title, items, by, setBy, opts, keyOf, labelOf, seg, colors, segLabel, onOpen }: { onOpen: (title: string, rows: T[]) => void; title: string; items: T[]; by: string; setBy: (b: any) => void; opts: [string, string, string][]; keyOf: (r: T, by: string) => string;
  labelOf: (by: string, k: string) => string; seg: (r: T) => string; colors: Record<string, string>; segLabel: (k: string) => string }) {
  const g = new Map<string, Map<string, number>>();
  items.forEach((r) => { const k = keyOf(r, by), m = g.get(k) ?? new Map(); m.set(seg(r), (m.get(seg(r)) ?? 0) + 1); g.set(k, m); });
  const rows = [...g].map(([k, m]) => ({ k, n: [...m.values()].reduce((a, b) => a + b, 0), m })).sort((a, b) => b.n - a.n), max = Math.max(1, ...rows.map((r) => r.n));
  return (<>
    <div className="row" style={{ marginBottom: 6, flexWrap: "nowrap" }}>
      <span className="k" style={{ fontSize: 12, fontWeight: 600 }}>{title} by {opts.find(([k]) => k === by)![1].toLowerCase()}</span>
      <span className="seg" role="group" aria-label={`Group ${title} by`}>{opts.map(([k, l, ic]) => <button key={k} aria-pressed={by === k} aria-label={l} title={l} onClick={() => setBy(k)}><Ic n={ic} /></button>)}</span>
    </div>
    {rows.map((r) => <BarRow key={r.k} label={labelOf(by, r.k)} n={r.n} max={max} segs={[...r.m].map(([s, n]) => ({ n, color: colors[s] ?? "#9A9A9A", label: segLabel(s) }))} onOpen={() => onOpen(`${title} · ${labelOf(by, r.k)}`, items.filter((i) => keyOf(i, by) === r.k))} />)}
    <div className="wlegend"><span>Bars show:</span>{Object.keys(colors).filter((c) => items.some((r) => seg(r) === c)).map((c) => <span key={c}><i style={{ background: colors[c] }} />{segLabel(c)}</span>)}</div>
  </>);
}

/** The manager's page: the whole team at once (sprint, blockers, idle work, PRs, quality), not one person's own work. Pick an engineer in the first tile to narrow it;
 *  click a tile to light up the widgets it is made from. */
function TeamStatus({ team, name, plane, onOpen }: { team: string; name: (u?: string | null) => string; plane: string; onOpen: (item: string) => void }) {
  const o = useApi<Over>(`/api/teams/${encodeURIComponent(team)}/overview`);
  const x = useApi<TeamExec>(`/api/exec?team=${encodeURIComponent(team)}`);
  const here = useLocation().pathname;
  const [sel, setSel] = useState("");
  const [tile, setTile] = useState<string | null>(null);
  const [prBy, setPrBy] = useState<By>("author");
  const [atBy, setAtBy] = useState<By>("author");
  const [modal, setModal] = useState<{ title: string; rows: (Li | (PR & { author: string }))[] } | null>(null);
  const show = (title: string, rows: (Li | (PR & { author: string }))[]) => setModal({ title, rows });
  if (!o.data) return <Loading error={o.error} />;
  const t = o.data, e = x.data;
  const one = <T extends object>(rows: T[], f: (r: T) => string) => (sel ? rows.filter((r) => f(r) === sel) : rows);
  const blocked = one(t.blocked, (b) => b.assignee), attention = one(t.attention, (a) => a.assignee), prs = one(t.prs, (r) => r.author);
  const blockedBy = sel ? t.blocked_by.filter((b) => blocked.some((x) => x.key === b.blocks)) : t.blocked_by;
  const members = sel ? t.members.filter((m) => m.person.username === sel) : t.members;
  const sum = (k: "total" | "done" | "qa") => members.reduce((n, m) => n + m[k], 0);
  const auto = t.automation[sel || "all"];
  const tk = (k: { key: string; title: string }) => <><TicketKey k={k.key} plane={plane} arrow={false} /> {k.title}</>;
  const f1 = (u: string) => name(u).split(" ")[0];
  const BELONGS: Record<string, string[]> = { eng: ["Sprint Workload"], qa: ["Sprint Workload", "Needs attention"], blocked: ["Blocked by"], prs: ["Open PRs"], tests: ["Automation"], ci: ["Open PRs"] };
  const lit = (w: string) => (tile ? BELONGS[tile].includes(w) : null);
  const tileEl = (id: string | null, k: string, v: React.ReactNode, sub: React.ReactNode, color?: string, rows?: Li[] | (PR & { author: string })[]) => (
    <div className={"card tile" + (id ? " tilebtn" : "")} key={k} role={id ? "button" : undefined} tabIndex={id ? 0 : undefined} aria-pressed={id ? tile === id : undefined} title={id ? "Click to highlight its widgets" : undefined}
      onClick={id ? () => setTile(tile === id ? null : id) : undefined} onKeyDown={id ? (ev) => { if (ev.key === "Enter" && ev.target === ev.currentTarget) setTile(tile === id ? null : id); } : undefined}
      style={{ boxShadow: tile && tile === id ? "0 0 0 3px #4F46E5" : undefined }}>
      <div className="k">{k}</div>{rows ? <button className="v bignum" title="Click to see which ones" onClick={(ev) => { ev.stopPropagation(); show(k, rows); }} style={{ color }}>{v}</button> : <div className="v" style={{ color }}>{v}</div>}<div className="k" style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{sub}</div></div>);
  const keyOf = (r: { author?: string; assignee?: string; team: string; initiative: string | null; state?: string; status?: string }, by: string) =>
    by === "author" ? (r.author ?? r.assignee)! : by === "team" ? r.team : by === "initiative" ? r.initiative ?? "none" : (r.state ?? r.status)!;
  const labelOf = (by: string, k: string) => (by === "author" ? name(k) : by === "team" ? teamName(k) : by === "initiative" ? t.initiative_names[k] ?? "No initiative" : statusLabel(k));
  return (
    <>
      <div className="itiles" aria-label="Team summary" style={{ gridTemplateColumns: "repeat(7, minmax(0, 1fr))" }}>
        {tileEl("eng", "Engineers", sel ? 1 : t.members.length,
          <select aria-label="Filter by engineer" value={sel} onClick={(ev) => ev.stopPropagation()} onChange={(ev) => setSel(ev.target.value)} style={{ maxWidth: "100%", padding: "2px 4px", fontSize: 13 }}>
            <option value="">All engineers</option>{t.members.map((m) => <option key={m.person.username} value={m.person.username}>{m.person.name}</option>)}</select>)}
        {tileEl("qa", "QA ready", sum("qa"), "waiting for testing", undefined, members.flatMap((m) => m.qa_tickets))}
        {tileEl("blocked", "Blocked", blocked.length, `of ${sum("total")} sprint tickets`, blocked.length ? "#B42318" : undefined, blocked)}
        {tileEl("prs", "Open PRs", prs.filter((r) => r.state === "open").length, `of ${prs.length} in the sprint`, undefined, prs)}
        {tileEl(null, "Open bugs", e?.bugs.open ?? "…", e ? `${e.bugs.external} from customers · team` : "")}
        {tileEl("tests", "Tests passing", auto?.pass_pct == null ? "—" : `${auto.pass_pct}%`, `${auto?.total ?? 0} tests`, tone(auto?.pass_pct))}
        {tileEl("ci", "CI green", e?.ci.green_pct == null ? "—" : `${e.ci.green_pct}%`, e ? `${e.ci.runs} runs · team` : "", tone(e?.ci.green_pct))}
      </div>
      <div className="widgets three" style={{ marginTop: 14 }}>
        <Card title="Initiatives" n={t.initiatives.length} lit={lit("Initiatives")}>
          {t.initiatives.length === 0 ? <Empty>No open initiatives.</Empty> : t.initiatives.map((i) => (
            <Row key={i.key} left={<GoLink className="lnk" style={{ fontSize: 14 }} title={i.text} href={itemHref(here, `initiative/${i.key}`)} onGo={() => onOpen(`initiative/${i.key}`)}>{i.short}</GoLink>}
              sub={`Theme-${i.theme_no ?? "?"}`} right={i.status ? <Pill s={i.status} /> : <span className="pill idle">Planned</span>} />))}
        </Card>
        <Card title="Blocked by" n={blockedBy.length} lit={lit("Blocked by")}>
          {blockedBy.length === 0 ? <Empty>Nothing is blocking the team.</Empty> : blockedBy.map((b) => (
            <Row key={b.key + b.blocks} left={tk(b)} sub={`blocks ${b.blocks}`} right={<span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}><span className="k" style={{ fontSize: 12 }}>{b.assignee ? f1(b.assignee) : "Unassigned"} · {b.age}d</span><Pill s={b.status} /></span>} />))}
        </Card>
        <Card title="Needs attention" n={attention.length} lit={lit("Needs attention")}>
          {attention.length === 0 ? <Empty>Nothing needs attention.</Empty> :
            <GroupBars title="Tickets" items={attention} by={atBy} setBy={setAtBy} opts={BY_OPTS} keyOf={keyOf} labelOf={labelOf} seg={(r) => r.status} colors={ST_COLOR} segLabel={statusLabel} onOpen={show} />}
        </Card>
        <Card title="Sprint Workload" n={members.length} sub="tickets by person" lit={lit("Sprint Workload")}>
          {[...members].sort((x, y) => y.total - x.total).map((m) => <BarRow key={m.person.username} label={m.person.name} n={m.total} max={Math.max(1, ...members.map((x) => x.total))} onOpen={() => show(`Sprint tickets · ${m.person.name}`, m.tickets)}
            segs={[{ n: m.done, color: "#2E7D5B", label: "Done" }, { n: m.blocked, color: "#B42318", label: "Blocked" }, { n: m.total - m.done - m.blocked, color: "#D9A400", label: "In progress or to do" }]} />)}
          <div className="wlegend"><span>Bars show:</span><span><i style={{ background: "#2E7D5B" }} />Done</span><span><i style={{ background: "#B42318" }} />Blocked</span><span><i style={{ background: "#D9A400" }} />In progress or to do</span></div>
        </Card>
        <Card title="Open PRs" n={prs.length} sub="all in the sprint" lit={lit("Open PRs")}>
          {prs.length === 0 ? <Empty>No pull requests in this sprint.</Empty> :
            <GroupBars title="PRs" items={prs} by={prBy} setBy={setPrBy} opts={BY_OPTS} keyOf={keyOf} labelOf={labelOf} seg={(r) => r.state} colors={PR_COLOR} segLabel={(k) => k[0].toUpperCase() + k.slice(1)} onOpen={show} />}
        </Card>
        <Card title="Automation" n={auto ? `${auto.total} tests` : undefined} sub="latest run" lit={lit("Automation")}>
          {auto && <ResultsPanel key={sel} groups={auto.groups} initial="owner" fit />}
        </Card>
      </div>
      {modal && <ListModal title={modal.title} rows={modal.rows} onClose={() => setModal(null)} plane={plane} gitea={t.gitea} />}
    </>
  );
}
