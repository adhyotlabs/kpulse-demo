/** Comment mode: click any element, write a note, it is saved with the page and the element's CSS path.
 *  Claude reads the open ones and fixes them (see tools/stack/kpulse-comments.sh). Board: KPulse-Comments.dc.html */
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { del, patch, post } from "./api";
import { useMe } from "./Shell";
import { useApi } from "./useApi";

export type Note = { id: number; person: string; app: string; page: string; selector: string; element_text: string; text: string;
  status: "open" | "fixed"; fix_note: string; at: string };

const Ctx = createContext<{ shown: boolean; on: boolean; toggle: () => void; drawer: boolean; setDrawer: (v: boolean) => void; notes: Note[]; reload: () => void } | null>(null);
export const useComments = () => useContext(Ctx)!;

/** A CSS path that finds the element again: tag:nth-of-type from <body> down, stopping at an id. */
export function cssPath(el: Element): string {
  const parts: string[] = [];
  for (let e: Element | null = el; e && e !== document.body && parts.length < 12; e = e.parentElement) {
    if (e.id) { parts.unshift(`#${CSS.escape(e.id)}`); break; }
    const same = e.parentElement ? Array.from(e.parentElement.children).filter((c) => c.tagName === e.tagName) : [e];
    parts.unshift(`${e.tagName.toLowerCase()}:nth-of-type(${same.indexOf(e) + 1})`);
  }
  return parts.join(" > ");
}

const find = (sel: string) => { try { return sel ? document.querySelector(sel) : null; } catch { return null; } };
const mine = (t: EventTarget | null) => t instanceof Element && !!t.closest("[data-kp-comment]");

export function CommentsProvider({ children }: { children: React.ReactNode }) {
  const [shown, setShown] = useState(() => localStorage.getItem("kp-comment-shown") === "1");  // hidden until Alt+Shift+C, like every other Kpal page
  const [on, setOn] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const { data, reload } = useApi<Note[]>("/api/comments");
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!(e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.code === "KeyC")) return;
      e.preventDefault();
      setShown((v) => { localStorage.setItem("kp-comment-shown", v ? "0" : "1"); return !v; });
      setOn(false); setDrawer(false);
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, []);
  const value = { shown, on, toggle: () => setOn((v) => !v), drawer, setDrawer, notes: data ?? [], reload };
  return <Ctx.Provider value={value}>{children}<CommentLayer />{drawer && <Drawer />}</Ctx.Provider>;
}

export function CommentButton() {
  const { shown, on, toggle, setDrawer, drawer, notes } = useComments();
  const open = notes.filter((n) => n.status === "open").length;
  // a flyer at the bottom right, like the dock every other Kpal app shows; hidden until Alt+Shift+C
  return (
    <>
      <span style={{ marginLeft: "auto" }} />{/* keeps the user chip on the right of the header */}
      {shown && (
        <div className="kp-dock" data-kp-comment>
          {open > 0 && <button className="cnt" aria-pressed={drawer} onClick={() => setDrawer(!drawer)}>{open} open</button>}
          <button className={"btn" + (on ? " primary" : "")} aria-pressed={on} onClick={toggle} title="Comment mode (press C)">
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" style={{ verticalAlign: -3, marginRight: 6 }}>
              <path d="M2 3h12v8H7l-3 3v-3H2z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
            </svg>{on ? "Commenting" : "Comment"}
          </button>
        </div>
      )}
    </>
  );
}

type Draft = { x: number; y: number; selector: string; element_text: string };

type Editing = { n: Note; x: number; y: number };

function CommentLayer() {
  const { shown, on, toggle, setDrawer, drawer, notes, reload } = useComments();
  const me = useMe();
  const loc = useLocation();
  const pathname = loc.pathname + loc.search;  // a note made inside a modal keeps the ?item=… it was made in
  const [hover, setHover] = useState<DOMRect | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [edit, setEdit] = useState<Editing | null>(null);  // a pin was clicked: same modal, filled in
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [, tick] = useState(0);

  useEffect(() => {
    if (!on) { setHover(null); setDraft(null); return; }
    const move = (e: MouseEvent) => setHover(mine(e.target) || !(e.target instanceof Element) ? null : e.target.getBoundingClientRect());
    const click = (e: MouseEvent) => {
      if (mine(e.target) || !(e.target instanceof Element)) return;
      e.preventDefault(); e.stopPropagation();  // commenting, not clicking through
      setText(""); setErr(""); setEdit(null);
      setDraft({ x: Math.min(e.clientX, window.innerWidth - 330), y: Math.min(e.clientY + 12, window.innerHeight - 220),
        selector: cssPath(e.target), element_text: (e.target as HTMLElement).innerText?.trim().slice(0, 120) ?? "" });
    };
    document.addEventListener("mousemove", move); document.addEventListener("click", click, true);
    return () => { document.removeEventListener("mousemove", move); document.removeEventListener("click", click, true); };
  }, [on]);

  useEffect(() => {  // Esc closes the open modal first, then leaves comment mode
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { if (draft) setDraft(null); else if (edit) setEdit(null); else if (on) toggle(); }
      else if (shown && (e.key === "c" || e.key === "C") && !e.metaKey && !e.ctrlKey && !e.altKey && !typing(e.target)) toggle();  // the shortcut: works under a modal too
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [shown, on, draft, edit, toggle]);

  const openEdit = (n: Note, r: DOMRect) => {
    setDraft(null); setErr(""); setText(n.text);
    setEdit({ n, x: Math.max(8, Math.min(r.left, window.innerWidth - 360)), y: Math.max(8, Math.min(r.bottom + 10, window.innerHeight - 230)) });
  };

  useEffect(() => { // pins follow their elements
    if (!on && !drawer) return;
    const t = () => tick((n) => n + 1);
    const id = setInterval(t, 1000);
    window.addEventListener("scroll", t, true); window.addEventListener("resize", t);
    return () => { clearInterval(id); window.removeEventListener("scroll", t, true); window.removeEventListener("resize", t); };
  }, [on, drawer]);

  const save = useCallback(async () => {
    if ((!draft && !edit) || !text.trim()) return;
    setBusy(true); setErr("");
    try {
      if (edit) { await patch(`/api/comments/${edit.n.id}`, { text }); setEdit(null); reload(); setBusy(false); return; }
      if (!draft) return;
      await post("/api/comments", { page: pathname, selector: draft.selector, element_text: draft.element_text, text,
        viewport_w: window.innerWidth, viewport_h: window.innerHeight });
      setDraft(null); setDrawer(true); reload();
    } catch (e: any) { setErr("Couldn't save: " + (e?.message ?? e)); }
    setBusy(false);
  }, [draft, edit, text, pathname, reload, setDrawer]);

  const removeEdited = async () => {
    if (!edit || !window.confirm("Delete this comment?")) return;
    try { await del(`/api/comments/${edit.n.id}`); setEdit(null); reload(); } catch (e: any) { setErr("Couldn't delete: " + (e?.message ?? e)); }
  };
  const canChange = !!edit && (!!me?.is_admin || (me?.username === edit.n.person && edit.n.status === "open"));

  const here = notes.filter((n) => n.app === "KPulse" && n.page === pathname && n.status === "open");  // other apps' notes have their own pins, on their own pages
  return (
    <div data-kp-comment>
      {on && hover && <div className="kp-hover" style={{ left: hover.left - 3, top: hover.top - 3, width: hover.width + 6, height: hover.height + 6 }} />}
      {(on || drawer) && here.map((n, i) => {
        const el = find(n.selector); const r = el?.getBoundingClientRect();
        if (!r || (!r.width && !r.height)) return null;
        return <button key={n.id} className="kp-pin" title={n.text} style={{ left: r.right - 11, top: r.top - 11 }} onClick={() => openEdit(n, r)} aria-label={`Comment ${i + 1}: ${n.text}`}>{i + 1}</button>;
      })}
      {edit && (
        <div className="kp-pop" role="dialog" aria-label="Edit comment" style={{ left: edit.x, top: edit.y, width: 340 }}>
          <div className="k" style={{ marginBottom: 6 }}><b style={{ color: "var(--ink)" }}>{canChange ? "Edit comment" : "Comment"}</b> · {edit.n.person} · {edit.n.page}</div>
          <textarea autoFocus value={text} readOnly={!canChange} onChange={(e) => setText(e.target.value)} aria-label="Comment text"
            onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && canChange) save(); }} />
          {edit.n.fix_note && <div className="k" style={{ marginTop: 6 }}>Claude: {edit.n.fix_note}</div>}
          {err && <div className="error" role="alert" style={{ marginTop: 8 }}>{err}</div>}
          <div className="row" style={{ marginTop: 10, flexWrap: "nowrap" }}>
            {canChange && <button className="btn" style={{ color: "#9B2C22" }} onClick={removeEdited}>Delete</button>}
            <span style={{ flex: 1 }} />
            <button className="btn" onClick={() => setEdit(null)}>{canChange ? "Cancel" : "Close"}</button>
            {canChange && <button className="btn primary" disabled={busy || !text.trim() || text.trim() === edit.n.text} onClick={save}>Save changes</button>}
          </div>
        </div>
      )}
      {draft && (
        <div className="kp-pop" role="dialog" aria-label="New comment" style={{ left: draft.x, top: draft.y }}>
          <div className="k" style={{ marginBottom: 6 }}>{pathname} › “{draft.element_text || draft.selector.split(" > ").pop()}”</div>
          <textarea autoFocus value={text} onChange={(e) => setText(e.target.value)} aria-label="Your comment" placeholder="What should change here?"
            onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) save(); }} />
          {err && <div className="error" role="alert" style={{ marginTop: 8 }}>{err}</div>}
          <div className="row" style={{ justifyContent: "flex-end", marginTop: 10 }}>
            <button className="btn" onClick={() => setDraft(null)}>Cancel</button>
            <button className="btn primary" disabled={busy || !text.trim()} onClick={save}>Save comment</button>
          </div>
        </div>
      )}
    </div>
  );
}

function NoteCard({ n }: { n: Note }) {
  const { reload } = useComments();
  const me = useMe();
  const nav = useNavigate();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(n.text);
  const [err, setErr] = useState("");
  const mineOpen = me?.username === n.person && n.status === "open";
  const canChange = !!me?.is_admin || mineOpen;
  const run = async (f: () => Promise<unknown>) => { setErr(""); try { await f(); reload(); } catch (e: any) { setErr("Couldn't save: " + (e?.message ?? e)); } };
  const save = () => run(async () => { await patch(`/api/comments/${n.id}`, { text }); setEditing(false); });
  const remove = () => { if (window.confirm("Delete this comment?")) run(() => del(`/api/comments/${n.id}`)); };
  const fix = () => { const note = window.prompt("What was changed? (one line, shown to everyone)", ""); if (note !== null) run(() => patch(`/api/comments/${n.id}`, { status: "fixed", fix_note: note })); };
  const reopen = () => run(() => patch(`/api/comments/${n.id}`, { status: "open" }));
  const small = { minHeight: 30, padding: "0 10px", fontSize: 14 } as const;
  return (
    <div className="card kp-note">
      <button className="kp-note-head" onClick={() => n.app === "KPulse" && nav(n.page)}>
        {n.app !== "KPulse" && <span className="pill idle" style={{ marginRight: 6 }}>{n.app}</span>}
        <span className="k">{n.person} · {n.page} · {new Date(n.at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
      </button>
      {editing
        ? <textarea autoFocus value={text} onChange={(e) => setText(e.target.value)} aria-label="Edit comment" style={{ marginTop: 8 }} />
        : <span style={{ display: "block", margin: "6px 0 0", fontSize: 15 }}>{n.text}</span>}
      {n.fix_note && <span className="k" style={{ display: "block", marginTop: 4 }}>Claude: {n.fix_note}</span>}
      {err && <div className="error" role="alert" style={{ marginTop: 8 }}>{err}</div>}
      {(canChange || me?.is_admin) && (
        <div className="row" style={{ marginTop: 10, gap: 6 }}>
          {editing ? <>
            <button className="btn" style={small} onClick={() => { setEditing(false); setText(n.text); }}>Cancel</button>
            <button className="btn primary" style={small} disabled={!text.trim()} onClick={save}>Save</button>
          </> : <>
            {canChange && <button className="btn" style={small} onClick={() => setEditing(true)}>Edit</button>}
            {canChange && <button className="btn" style={{ ...small, color: "#9B2C22" }} onClick={remove}>Delete</button>}
            {me?.is_admin && (n.status === "open"
              ? <button className="btn primary" style={small} onClick={fix}>Mark fixed</button>
              : <button className="btn" style={small} onClick={reopen}>Reopen</button>)}
          </>}
        </div>
      )}
    </div>
  );
}

function Drawer() {
  const { notes, setDrawer } = useComments();
  const [tab, setTab] = useState<"open" | "fixed">("open");
  const shown = notes.filter((n) => n.status === tab).reverse();
  return (
    <aside className="kp-drawer" data-kp-comment aria-label="Comments">
      <div className="row"><h2 style={{ margin: 0, fontSize: 18 }}>Comments</h2>
        <button className="btn" style={{ marginLeft: "auto", border: 0 }} onClick={() => setDrawer(false)} aria-label="Close comments">Close</button></div>
      <div className="tabs" role="tablist">
        {(["open", "fixed"] as const).map((t) => <button key={t} role="tab" aria-selected={tab === t} style={{ flex: 1 }} onClick={() => setTab(t)}>
          {t === "open" ? "Open" : "Fixed"} · {notes.filter((n) => n.status === t).length}</button>)}
      </div>
      {shown.length === 0 && <p className="empty">{tab === "open" ? "Nothing open. Press Comment, then click anything." : "Nothing fixed yet."}</p>}
      {shown.map((n) => <NoteCard key={n.id} n={n} />)}
    </aside>
  );
}
