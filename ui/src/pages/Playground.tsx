import { Ic } from "../GroupIcons";
import { useEffect, useRef, useState } from "react";
import { Icon } from "../Icons";
import { Page, useMe, useViewAs } from "../Shell";
import { statusClass, statusLabel } from "../format";
import { linkify, usePlane } from "../Plane";
import { ApiError, get, post } from "../api";
import { useApi } from "../useApi";
import { usePeople } from "../usePeople";
import WorkModal from "../WorkModal";
import { QUESTIONS, answer } from "../initiativeAnswers";

type Msg = { role: "user" | "assistant"; content: string; sources?: string[] };
type Conv = { id: number; title: string; person: string; shared: boolean };
type Init = { key: string; text: string; short: string; status: string | null; why: string[] };

/** Playground, laid out like Claude: a centred conversation, a rounded composer, plain answers. The sidebar lists the initiatives
 *  you are involved with in any role; click one and it opens at the top of the chat (collapsible) so the conversation has it in view. */
export default function Playground() {
  const plane = usePlane();  // ticket keys in an answer open in Plane
  const me = useMe();
  const { user: viewAs } = useViewAs();
  const { name } = usePeople();
  const who = viewAs ?? me?.username ?? "me";  // whose initiatives and greeting: you, or whoever you are viewing as
  const { data: convs, reload } = useApi<{ mine: Conv[]; shared: Conv[] }>("/api/conversations");
  const work = useApi<{ initiatives: Init[] }>(`/api/people/${who}/work`);
  const [id, setId] = useState<number | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [readOnly, setReadOnly] = useState(false);
  const [pinned, setPinned] = useState<string | null>(null);  // "initiative/KEY": shown at the top of the chat
  const box = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const [auto, setAuto] = useState(false);  // the initiative picked for you when you arrive: its playbook starts open
  const arrived = useRef(false);
  useEffect(() => { setPinned(null); arrived.current = false; }, [who]);  // a pinned initiative belongs to whoever you were viewing

  useEffect(() => { end.current?.scrollIntoView({ block: "end", behavior: "smooth" }); }, [msgs.length, busy]);
  useEffect(() => {  // the composer grows with what you type, up to a point
    const t = box.current; if (!t) return;
    t.style.height = "auto"; t.style.height = `${Math.min(t.scrollHeight, 200)}px`;
  }, [text]);

  const open = async (c: Conv, shared: boolean) => {
    const full = await get<{ messages: Msg[] }>(`/api/conversations/${c.id}`);
    setId(c.id); setMsgs(full.messages); setReadOnly(shared); setProblem(null);
  };
  const fresh = () => { setId(null); setMsgs([]); setReadOnly(false); setProblem(null); setPinned(null); };
  const ask = async (q: string) => {
    if (!q.trim() || busy) return;
    setBusy(true); setProblem(null); setText("");
    setMsgs((m) => [...m, { role: "user", content: q }]);
    try {
      const r = await post<{ conversation_id: number; reply: string; sources: string[] }>("/api/chat", { message: q, conversation_id: id });
      setId(r.conversation_id);
      setMsgs((m) => [...m, { role: "assistant", content: r.reply, sources: r.sources }]);
      reload();
    } catch (e) {
      const err = e instanceof ApiError ? e.body?.error : null;
      setProblem(err === "ai_not_set_up" ? "AI is not set up yet. SRE can add the Anthropic key on the server with ./kpulse-keys.sh anthropic; everything else in KPulse works."
        : err === "ai_limit" ? "You've reached today's Playground limit (or the company's monthly budget). Try again tomorrow."
          : "Something went wrong asking KPulse. Try again in a minute.");
      setMsgs((m) => m.slice(0, -1)); setText(q);
    } finally { setBusy(false); }
  };
  const nag = async (q: string) => {  // a default question about the pinned initiative: answered from its own data (no AI key in the demo)
    if (busy || !pinned) return;
    setBusy(true); setProblem(null);
    setMsgs((m) => [...m, { role: "user", content: q }]);
    try { const r = await answer(q, pinned.split("/")[1], name); setMsgs((m) => [...m, { role: "assistant", content: r.reply, sources: r.sources }]); }
    catch { setProblem("Something went wrong asking KPulse. Try again in a minute."); setMsgs((m) => m.slice(0, -1)); }
    finally { setBusy(false); }
  };
  const share = async () => { if (id) { await post(`/api/conversations/${id}/share`); reload(); } };
  const first = who !== "me" ? name(who).split(" ")[0] : "";  // the directory name: "Kunal", not the sign-in id
  const inits = work.data?.initiatives ?? [];
  useEffect(() => {  // arriving: the first initiative is selected and its playbook is open
    if (!arrived.current && inits.length) { arrived.current = true; setAuto(true); setPinned(`initiative/${inits[0].key}`); }
  }, [inits.length]);
  const empty = msgs.length === 0 && !busy;

  return (
    <Page title="Playground" wide>
      <div className="pg">
        <aside className="pgside" aria-label="Chats and initiatives">
          <button className="pgnew" onClick={fresh}><span aria-hidden="true">+</span>New chat</button>
          {inits.length > 0 && <>
            <div className="pglabel">YOUR INITIATIVES</div>
            {inits.map((i) => (
              <button key={i.key} className="pgi" aria-pressed={pinned === `initiative/${i.key}`} title={i.text}
                onClick={() => { setAuto(false); setPinned(pinned === `initiative/${i.key}` ? null : `initiative/${i.key}`); }}>
                <span className="pgi-t">{i.short}</span>
                <span className="pgi-w">{i.why.join(" · ")}{i.status ? <span className={`dot ${statusClass(i.status)}`} title={statusLabel(i.status)} /> : null}</span>
              </button>))}
          </>}
          <div className="pglabel">CONTEXT SOURCES</div>
          {[["repo", "GitHub repos", "7 repos ingested"], ["type", "Product docs", "24 pages ingested"], ["service", "API explorer", "38 endpoints ingested"]].map(([ic, name, note]) => (
            <div key={name} className="pgi" title={`${name} are ingested into KPulse and used as context for your initiatives`} style={{ cursor: "default", display: "flex", gap: 10, alignItems: "center" }}>
              <span style={{ color: "var(--muted)", display: "inline-flex" }}><Ic n={ic as any} /></span>
              <span style={{ minWidth: 0 }}><span className="pgi-t">{name}</span><span className="pgi-w">{note}<span className="dot ok" title="Up to date" /></span></span>
            </div>))}
          {(convs?.mine.length ?? 0) > 0 && <div className="pglabel">RECENTS</div>}
          {(convs?.mine ?? []).map((c) => <button key={c.id} className="conv" aria-current={c.id === id} onClick={() => open(c, false)}>{c.title}</button>)}
          {(convs?.shared.length ?? 0) > 0 && <div className="pglabel">SHARED BY YOUR TEAM</div>}
          {(convs?.shared ?? []).map((c) => <button key={c.id} className="conv" aria-current={c.id === id} onClick={() => open(c, true)}>{c.title}</button>)}
        </aside>

        <section className="pgmain" aria-label="Conversation">
          <div className="pgcol">
            {id && !readOnly && <div className="row" style={{ justifyContent: "flex-end" }}><button className="btn" style={{ minHeight: 32, fontSize: 14 }} onClick={share}>Share with my team</button></div>}
            {pinned && <WorkModal key={pinned + auto} embed playbookOpen={auto} page="/initiatives" item={pinned} onClose={() => setPinned(null)} onOpen={setPinned} />}
            {pinned && !readOnly && (
              <div className="row" style={{ gap: 8 }} aria-label="Suggested questions">
                {QUESTIONS.map((q) => <button key={q} className="btn" style={{ minHeight: 32, fontSize: 14 }} disabled={busy} onClick={() => nag(q)}>{q}</button>)}
              </div>)}
            {empty && !pinned && (
              <div className="pghello"><Icon name="Playground" size={30} /><h2>How can I help{first ? `, ${first}` : ""}?</h2></div>)}
            {msgs.map((m, i) => m.role === "user"
              ? <div key={i} className="umsg">{m.content}</div>
              : <div key={i} className="amsg"><Icon name="Playground" size={18} />
                  <div>
                    <div className="atext">{linkify(m.content, plane)}</div>
                    {m.sources && m.sources.length > 0 && <div className="row" style={{ marginTop: 10 }}><span className="k">Sources:</span>{m.sources.map((s) => <span key={s} className="src">{s}</span>)}</div>}
                  </div>
                </div>)}
            {busy && <div className="amsg thinking" role="status"><Icon name="Playground" size={18} /><span>Looking…</span></div>}
            {problem && <div className="error" role="alert">{problem}</div>}
            <div ref={end} className="pgend" />
          </div>

          <div className="pgcomposer">
            <div className="pgcol wide" style={{ paddingTop: 0, gap: 8 }}>
              {readOnly ? <p className="k" style={{ textAlign: "center", margin: 0 }}>This chat was shared by a teammate, so it's read only. Start a new chat to ask your own questions.</p> : (
                <form className="composer" onSubmit={(e) => { e.preventDefault(); ask(text); }}>
                  <label style={{ flex: 1, minWidth: 0 }}><span className="sr">Message</span>
                    <textarea ref={box} rows={1} value={text} onChange={(e) => setText(e.target.value)} placeholder="Ask about a release, ticket, PR or person…"
                      onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(text); } }} /></label>
                  <button className="send" disabled={busy || !text.trim()} aria-label="Send">
                    <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 16V4M5 9l5-5 5 5" /></svg>
                  </button>
                </form>)}
              <p className="k pgnote"><b>What goes to Claude:</b> ticket and PR titles, statuses, CI results, names, teams and titles. <b>Never:</b> HR records, pay, finance line items, customer scan data.</p>
            </div>
          </div>
        </section>
      </div>
    </Page>
  );
}
