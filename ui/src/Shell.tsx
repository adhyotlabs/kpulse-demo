import { createContext, useContext, useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { DEV, signOut } from "./auth";
import { CommentButton, CommentsProvider, useComments } from "./Comments";
import { initials } from "./format";
import { usePeople } from "./usePeople";
import { Icon } from "./Icons";
import { useApi } from "./useApi";

export type Me = { username: string; name: string; email: string; roles: string[]; is_admin: boolean };
export const MeContext = createContext<Me | null>(null);
export const useMe = () => useContext(MeContext);

/** "View as": look at KPulse as another person (their My Status, their Playground initiatives). It only changes what you see; you
 *  stay signed in as yourself, so anything you write is still yours. Remembered in this browser. */
type ViewAs = { user: string | null; set: (u: string | null) => void };
export const ViewAsContext = createContext<ViewAs>({ user: null, set: () => {} });
export const useViewAs = () => useContext(ViewAsContext);
const VIEWAS_KEY = "kpulse.viewas";
function useViewAsState(): ViewAs {
  const [user, setUser] = useState<string | null>(() => { try { return localStorage.getItem(VIEWAS_KEY); } catch { return null; } });
  const set = (u: string | null) => { setUser(u); try { u ? localStorage.setItem(VIEWAS_KEY, u) : localStorage.removeItem(VIEWAS_KEY); } catch { /* private window: just not remembered */ } };
  return { user, set };
}

const Logo = () => (
  <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true">
    <rect x="1" y="1" width="30" height="30" rx="8" fill="#F1EFFD" />
    <path d="M5 17h6l3-7 4 13 3-6h6" fill="none" stroke="#4F46E5" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const nav = ({ isActive }: { isActive: boolean }) => "nav" + (isActive ? " active" : "");

type Item = { to: string; label: string; under: string };
const MAIN: Item[] = [
  { to: "/initiatives", label: "Initiatives", under: "/initiatives" },
  { to: "/dashboards", label: "Dashboards", under: "/dashboards" },
  { to: "/automation", label: "Automation", under: "/automation" },
  { to: "/status/me", label: "My Status", under: "/status" },
  { to: "/playground", label: "Playground", under: "/playground" },
  { to: "/exec", label: "Executive Pulse", under: "/exec" },
];
const SETTINGS: Item[] = [
  { to: "/settings/connections", label: "Connections", under: "/settings/connections" },
  { to: "/settings/sources", label: "Data sources", under: "/settings/sources" },
  { to: "/settings/teams", label: "Teams", under: "/settings/teams" },
];

const SIDEBAR_KEY = "kpulse.sidebar";
function useSlim(): [boolean, () => void] {
  const [slim, setSlim] = useState(() => { try { return localStorage.getItem(SIDEBAR_KEY) === "slim"; } catch { return false; } });
  const toggle = () => setSlim((v) => { try { localStorage.setItem(SIDEBAR_KEY, v ? "wide" : "slim"); } catch { /* private window: it just won't be remembered */ } return !v; });
  return [slim, toggle];
}

const link = (i: Item) => (
  <NavLink key={i.to} to={i.to} className={nav} title={i.label}><Icon name={i.label} /><span className="lbl">{i.label}</span></NavLink>
);

export default function Shell() {
  const { data: me } = useApi<Me>("/api/me");
  const [slim, toggleSlim] = useSlim();
  const viewAs = useViewAsState();
  const { pathname } = useLocation();
  const here = [...MAIN, ...SETTINGS].find((i) => pathname.startsWith(i.under));
  return (
    <MeContext.Provider value={me}>
      <ViewAsContext.Provider value={viewAs}>
      <CommentsProvider>
      <div className="shell">
        <nav className={"side" + (slim ? " slim" : "")} aria-label="KPulse">
          <div className="brand"><Logo /><span className="brandname">KPulse</span>
            <button className="collapse" onClick={toggleSlim} aria-label={slim ? "Expand sidebar" : "Collapse sidebar"} title={slim ? "Expand sidebar" : "Collapse sidebar"}>{slim ? "›" : "‹"}</button></div>
          {MAIN.map(link)}
          <div className="grp">Settings</div>
          {SETTINGS.map(link)}
          <p className="side-foot">Run by SRE · #sre</p>
        </nav>
        <div className="main">
          <header className="top">
            {here && <span className="ttl"><Icon name={here.label} size={22} />{here.label}</span>}
            <CommentButton />
            {me && (
              <span className="who">
                <UserMenu me={me} />
                {!DEV && <button className="btn" style={{ minHeight: 32 }} onClick={signOut}>Sign out</button>}
              </span>
            )}
          </header>
          <Banner />
          <ViewAsBar />
          <Outlet />
        </div>
      </div>
      </CommentsProvider>
      </ViewAsContext.Provider>
    </MeContext.Provider>
  );
}

function Banner() {
  const { on } = useComments();
  return on ? <div className="comment-banner" role="status"><b>Comment mode</b><span style={{ color: "#D8D0C6" }}>Click anything, even inside a modal, to leave a note for Claude. Press C to switch on or off, Esc to stop. Notes are visible to everyone.</span></div> : null;
}

export function Page({ title, intro, right, wide, children }: { title: string; intro?: string; right?: React.ReactNode; wide?: boolean; children: React.ReactNode }) {
  useEffect(() => { document.title = `${title} · KPulse`; }, [title]);  // the visible title is in the top bar
  return (
    <main className={"content" + (wide ? " wide" : "")}>
      {(intro || right) && <div className="head"><div>{intro && <p>{intro}</p>}</div>{right}</div>}
      {children}
    </main>
  );
}

export function Loading({ error }: { error?: string | null }) {
  return error ? <div className="error" role="alert">Couldn't load this page: {error}</div> : <p className="empty">Loading…</p>;
}

function UserMenu({ me }: { me: Me }) {
  const { user, set } = useViewAs();
  const { people, name } = usePeople();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", away); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);
  const shown = user ?? me.username;
  const shownName = name(shown);
  const list = people.filter((p) => !q.trim() || `${p.name} ${p.team ?? ""}`.toLowerCase().includes(q.trim().toLowerCase())).sort((a, b) => a.name.localeCompare(b.name));
  const pick = (u: string) => { set(u === me.username ? null : u); setOpen(false); setQ(""); };
  return (
    <span className="umenu" ref={box}>
      <button className="ubtn" aria-haspopup="menu" aria-expanded={open} title="View KPulse as someone else" onClick={() => setOpen(!open)}>
        <span className="av">{initials(shownName === "—" ? me.name || me.username : shownName)}</span>
        {shownName === "—" ? me.name || me.username : shownName}{user && <small>(viewing as)</small>}<span aria-hidden="true" style={{ fontSize: 12, color: "var(--muted)" }}>▾</span>
      </button>
      {open && (
        <div className="upop" role="menu">
          <div className="k" style={{ fontSize: 12, letterSpacing: ".06em", padding: "2px 6px 6px" }}>VIEW KPULSE AS</div>
          <input type="search" autoFocus aria-label="Search people" placeholder="Search people…" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="ulist">
            {list.map((p) => (
              <button key={p.username} role="menuitemradio" aria-checked={shown === p.username} className={shown === p.username ? "on" : ""} onClick={() => pick(p.username)}>
                {shown === p.username ? "✓ " : ""}{p.name}{p.username === me.username ? " (you)" : ""}<span className="k" style={{ marginLeft: "auto", fontSize: 13 }}>{p.team}</span></button>))}
            {list.length === 0 && <p className="empty" style={{ margin: 6 }}>Nobody matches.</p>}
          </div>
          <div style={{ borderTop: "1px solid var(--line)", margin: "6px 0" }} />
          <div className="k" style={{ fontSize: 13, padding: "2px 6px", lineHeight: 1.4 }}>Only changes what you see (My Status, Playground). You stay signed in as {me.name || me.username}.</div>
        </div>)}
    </span>
  );
}

/** A reminder under the top bar while you are looking at KPulse as someone else. */
function ViewAsBar() {
  const { user, set } = useViewAs();
  const { name } = usePeople();
  return user ? <div className="viewas-bar" role="status"><b>Viewing as {name(user)}</b><span style={{ color: "#D8D0C6" }}>My Status and Playground show their context.</span><button onClick={() => set(null)}>Back to me</button></div> : null;
}
