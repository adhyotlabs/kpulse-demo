/** Comment mode for any Kpal page. Add one line to a page and it has it:
 *    <script src="https://pulse.kpal.adhyotlabs.in/comment-mode.js" defer></script>
 *  Hidden until staff press Alt+Shift+C (Option+Shift+C on a Mac). Then Kpal sign-in (Keycloak client "kpulse", PKCE)
 *  and the same control as KPulse's header appears: "N open" and a Comment button (bubble icon). Press it, click anything,
 *  write a note. The shortcut again hides the control. Notes go to KPulse (/api/comments) tagged with this page's app name; Claude reads the
 *  open ones with tools/stack/kpulse-comments.sh. Board: design/canvas/project/KPulse-Comments.dc.html.
 *  No framework and no CSS of the page's own: everything it draws lives in a shadow root. */

type Note = { id: number; person: string; app: string; page: string; selector: string; text: string; status: "open" | "fixed"; fix_note: string };
type Me = { username: string; is_admin: boolean };
type Tok = { access: string; refresh?: string; exp: number };

const script = (document.currentScript as HTMLScriptElement | null) ?? document.querySelector<HTMLScriptElement>('script[src*="comment-mode.js"]');
const cfg = script?.dataset ?? {};
const API = script ? new URL(script.src).origin : "";
const DEV = !!cfg.devUser;  // a laptop test: the API runs with KPULSE_DEV_USER, so there is no sign-in
const first = location.hostname.split(".")[0];
const NAMES: Record<string, string> = { app: "Kpal app", apps: "Launcher", staging: "Kpal app (staging)" };
const APP = cfg.app ?? NAMES[first] ?? first.charAt(0).toUpperCase() + first.slice(1);
const SSO = cfg.sso ?? (API ? `https://sso.${new URL(API).hostname.replace(/^pulse\./, "")}/realms/kpal` : "");

// ---- storage and Kpal sign-in (Keycloak, public client, authorization code + PKCE) -----------------------------

const store = {
  get: (k: string) => { try { return sessionStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { sessionStorage.setItem(k, v); } catch { /* private window: it just won't survive a reload */ } },
  del: (k: string) => { try { sessionStorage.removeItem(k); } catch { /* same */ } },
};
const TOK = "kpc.tok", PKCE = "kpc.pkce", ON = "kpc.on";
const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const rand = (n: number) => b64(crypto.getRandomValues(new Uint8Array(n)));
const here = () => location.origin + location.pathname;

async function tokenRequest(body: Record<string, string>): Promise<Tok | null> {
  const r = await fetch(`${SSO}/protocol/openid-connect/token`, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: "kpulse", ...body }) });
  if (!r.ok) return null;
  const j = await r.json();
  const t: Tok = { access: j.access_token, refresh: j.refresh_token, exp: Date.now() + (j.expires_in - 20) * 1000 };
  store.set(TOK, JSON.stringify(t));
  return t;
}

async function login(): Promise<never> {
  const verifier = rand(48), state = rand(16);
  const challenge = b64(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  store.set(PKCE, JSON.stringify({ verifier, state, redirect: here(), back: location.href }));
  store.set(ON, "1");  // comment mode comes back on when sign-in sends us here again
  location.assign(`${SSO}/protocol/openid-connect/auth?` + new URLSearchParams({
    client_id: "kpulse", response_type: "code", scope: "openid profile email", redirect_uri: here(), state,
    code_challenge: challenge, code_challenge_method: "S256" }));
  return new Promise(() => {});  // the page is leaving for sign-in
}

async function token(): Promise<string | null> {
  if (DEV) return null;
  const raw = store.get(TOK);
  const t: Tok | null = raw ? JSON.parse(raw) : null;
  if (t && t.exp > Date.now()) return t.access;
  if (t?.refresh) { const n = await tokenRequest({ grant_type: "refresh_token", refresh_token: t.refresh }); if (n) return n.access; }
  store.del(TOK);
  return login();
}

/** Back from Kpal sign-in with ?code=&state=: swap the code for a token and put the address back as it was. */
async function finishLogin(): Promise<"none" | "ok" | "failed"> {
  const q = new URLSearchParams(location.search), raw = store.get(PKCE);
  if (!raw || !q.get("code") || !q.get("state")) return "none";
  const p = JSON.parse(raw);
  if (q.get("state") !== p.state) return "none";  // somebody else's ?code=, not ours
  store.del(PKCE);
  const t = await tokenRequest({ grant_type: "authorization_code", code: q.get("code")!, redirect_uri: p.redirect, code_verifier: p.verifier });
  history.replaceState(history.state, "", p.back);
  return t ? "ok" : "failed";
}

async function call<T>(path: string, init: RequestInit = {}, retry = true): Promise<T> {
  const tok = await token();
  const r = await fetch(API + path, { ...init, headers: { ...(tok ? { Authorization: `Bearer ${tok}` } : {}), ...(init.body ? { "Content-Type": "application/json" } : {}) } });
  if (r.status === 401 && retry && !DEV) { store.del(TOK); return call(path, init, false); }  // token() signs in again
  if (!r.ok) { let m: unknown = r.statusText; try { m = (await r.json()).detail ?? m; } catch { /* no body */ } throw new Error(typeof m === "string" ? m : r.statusText); }
  return (r.status === 204 ? null : await r.json()) as T;
}

// ---- the layer: control, hover box, pins, note box ------------------------------------------------------------

const STYLES = `
*{box-sizing:border-box;font-family:'Hanken Grotesk',system-ui,-apple-system,sans-serif}
.hover{position:fixed;border:2px solid #4F46E5;outline:2px solid #fff;border-radius:3px;pointer-events:none}
.pin{position:fixed;width:22px;height:22px;padding:0;border-radius:50%;background:#4F46E5;color:#fff;border:2px solid #fff;font:700 13px 'Hanken Grotesk',system-ui,sans-serif;cursor:pointer;pointer-events:auto}
.pop{position:fixed;width:340px;background:#fff;color:#2A2420;border:1px solid #E5DED4;border-radius:12px;box-shadow:0 12px 40px rgba(0,0,0,.25);padding:12px;pointer-events:auto;font-size:14px}
.pop .k{color:#756C64;margin-bottom:6px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pop textarea{width:100%;min-height:72px;border:1px solid #E5DED4;border-radius:8px;padding:8px;font:inherit;font-size:15px;resize:vertical}
.pop textarea:focus{outline:2px solid #4F46E5;border-color:#4F46E5}
.pop .err{color:#9B2C22;margin-top:8px}.pop .fix{color:#756C64;margin-top:6px}
.row{display:flex;gap:8px;justify-content:flex-end;margin-top:10px}.row .sp{flex:1}
button.b{min-height:30px;padding:0 12px;border-radius:8px;border:1px solid #E5DED4;background:#fff;color:#2A2420;font:inherit;font-size:14px;cursor:pointer}
button.b.p{background:#4F46E5;border-color:#4F46E5;color:#fff;font-weight:600}button.b:disabled{opacity:.45;cursor:default}
.dock{position:fixed;right:16px;bottom:16px;display:flex;align-items:center;gap:10px;background:#fff;color:#2A2420;border:1px solid #E5DED4;border-radius:12px;box-shadow:0 8px 28px rgba(0,0,0,.18);padding:6px 6px 6px 14px;font-size:15px;pointer-events:auto}
.cnt{background:none;border:0;padding:0;font:inherit;color:inherit;cursor:pointer}.cnt:hover{text-decoration:underline}
button.b.cbtn{display:inline-flex;align-items:center;gap:7px;min-height:36px;padding:0 14px;font-size:15px}
button.b.cbtn.on{background:#4F46E5;border-color:#4F46E5;color:#fff;font-weight:600}
.drawer{position:fixed;right:16px;bottom:72px;width:320px;max-height:min(60vh,520px);overflow:auto;background:#fff;color:#2A2420;border:1px solid #E5DED4;border-radius:12px;box-shadow:0 12px 40px rgba(0,0,0,.25);padding:12px;pointer-events:auto;font-size:14px}
.drawer .dh{display:flex;align-items:center;margin-bottom:10px;font-size:16px}.drawer .dh button{margin-left:auto;border:0}
.drawer .tabs{display:flex;gap:6px;margin-bottom:10px}
.drawer .tab{border:0;border-radius:999px;background:#F4F0EA;color:#5B534C;font:600 13px 'Hanken Grotesk',system-ui,sans-serif;padding:4px 10px;cursor:pointer}.drawer .tab.on{background:#4F46E5;color:#fff}
.drawer .note{border-top:1px solid #F4F0EA;padding:8px 0}.drawer .note.go{cursor:pointer}.drawer .note.go:hover{background:#F6F2EC}
.drawer .k{color:#756C64;font-size:13px}.drawer .t{margin-top:2px;font-size:15px}.drawer .empty{color:#756C64;margin:6px 0 0}
.toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#2A2420;color:#fff;border-radius:6px;padding:10px 16px;font-size:14px;pointer-events:auto}`;

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "", on: Record<string, (e: Event) => void> = {}) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  for (const [k, f] of Object.entries(on)) e.addEventListener(k, f);
  return e;
};

/** A CSS path that finds the element again: tag:nth-of-type from <body> down, stopping at an id. */
function cssPath(el: Element): string {
  const parts: string[] = [];
  for (let e: Element | null = el; e && e !== document.body && parts.length < 12; e = e.parentElement) {
    if (e.id) { parts.unshift(`#${CSS.escape(e.id)}`); break; }
    const same = e.parentElement ? Array.from(e.parentElement.children).filter((c) => c.tagName === e.tagName) : [e];
    parts.unshift(`${e.tagName.toLowerCase()}:nth-of-type(${same.indexOf(e) + 1})`);
  }
  return parts.join(" > ");
}
const find = (sel: string) => { try { return sel ? document.querySelector(sel) : null; } catch { return null; } };
const pageKey = () => location.pathname + location.search;

function start() {
  // "shown": the Comment control is on the page (Alt+Shift+C). "commenting": the Comment button is pressed, so clicks leave notes.
  let host: HTMLElement | null = null, root: ShadowRoot, layer: HTMLElement;
  let shown = false, commenting = false, drawerOpen = false, tab: "open" | "fixed" = "open";
  let me: Me | null = null, notes: Note[] = [];
  let hover: HTMLElement | null = null, pop: HTMLElement | null = null;
  let dock: HTMLElement | null = null, drawer: HTMLElement | null = null, toastTimer = 0, timer = 0, drawn = "";
  const ICON = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 3h12v8H7l-3 3v-3H2z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>';  // the same bubble as KPulse's header

  function mount() {
    if (host) return;
    host = h("div");
    host.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483647";
    root = host.attachShadow({ mode: "open" });
    if (!document.getElementById("kp-comment-font")) { // the font is the page's; the shadow root only uses it
      const f = h("link"); f.id = "kp-comment-font"; f.rel = "stylesheet";
      f.href = "https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@400..700&display=swap";
      document.head.append(f);
    }
    const style = document.createElement("style");
    style.textContent = STYLES;
    layer = h("div");
    root.append(style, layer);
    document.documentElement.append(host);
  }

  function say(msg: string) {
    mount();
    layer.querySelector(".toast")?.remove();
    layer.append(h("div", "toast", msg));
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => layer.querySelector(".toast")?.remove(), 6000);
  }

  const openOnes = () => notes.filter((n) => n.status === "open");
  const here_ = () => openOnes().filter((n) => n.page === pageKey());
  async function load() { notes = await call<Note[]>(`/api/comments?app=${encodeURIComponent(APP)}`); }
  async function refresh() { await load(); draw(); renderDrawer(); }

  // ---- the control: "N open" and the Comment button, as in KPulse's header ---------------------------------------

  function buildDock() {
    dock = h("div", "dock");
    const btn = h("button", "b cbtn", "", { click: () => (commenting ? stopCommenting() : startCommenting()) });
    btn.innerHTML = `${ICON}<span>Comment</span>`;  // fixed markup of ours, no page data
    dock.append(h("button", "cnt", "", { click: toggleDrawer }), btn);
    layer.append(dock);
  }

  function refreshDock() {
    if (!dock) return;
    const n = openOnes().length, cnt = dock.querySelector(".cnt") as HTMLElement, btn = dock.querySelector(".cbtn") as HTMLElement;
    cnt.textContent = `${n} open`; cnt.style.display = n ? "" : "none";
    btn.classList.toggle("on", commenting); btn.setAttribute("aria-pressed", String(commenting));
    btn.querySelector("span")!.textContent = commenting ? "Commenting" : "Comment";
    btn.title = "Comment mode: press, then click anything on the page. Alt+Shift+C hides this.";
  }

  function toggleDrawer() { drawerOpen = !drawerOpen; renderDrawer(); draw(); }

  function renderDrawer() {
    drawer?.remove(); drawer = null;
    if (!drawerOpen) return;
    drawer = h("div", "drawer");
    const head = h("div", "dh");
    head.append(h("b", "", "Comments"), h("button", "b", "Close", { click: toggleDrawer }));
    const tabs = h("div", "tabs");
    for (const t of ["open", "fixed"] as const) {
      tabs.append(h("button", "tab" + (tab === t ? " on" : ""), `${t === "open" ? "Open" : "Fixed"} · ${notes.filter((n) => n.status === t).length}`, { click: () => { tab = t; renderDrawer(); } }));
    }
    drawer.append(head, tabs);
    const list = notes.filter((n) => n.status === tab).reverse();
    if (!list.length) drawer.append(h("p", "empty", tab === "open" ? "Nothing open. Press Comment, then click anything." : "Nothing fixed yet."));
    for (const n of list) {
      const card = h("div", "note");
      card.append(h("div", "k", `${n.person} · ${n.page}`), h("div", "t", n.text));
      if (n.fix_note) card.append(h("div", "k", `Claude: ${n.fix_note}`));
      if (n.status === "open" && n.page === pageKey()) {  // a note on this page: show where it is
        card.classList.add("go");
        card.addEventListener("click", () => { const r = find(n.selector)?.getBoundingClientRect(); if (r) openNote(n, r); });
      }
      drawer.append(card);
    }
    layer.append(drawer);
  }

  function draw() {  // the count and the pins; the note box is left alone so typing is never interrupted
    if (!shown) return;
    refreshDock();
    const pins = (commenting || drawerOpen ? here_() : []).flatMap((n, i) => {
      const r = find(n.selector)?.getBoundingClientRect();
      if (!r || (!r.width && !r.height)) return [];
      return [{ n, r, i, left: Math.round(Math.min(Math.max(r.right - 11, 4), innerWidth - 28)), top: Math.round(Math.min(Math.max(r.top - 11, 4), innerHeight - 28)) }];
    });
    const sig = JSON.stringify(pins.map((p) => [p.n.id, p.n.text, p.i, p.left, p.top]));
    if (sig === drawn) return;  // nothing moved: leave the pins alone, so a click is never lost to a redraw
    drawn = sig;
    layer.querySelectorAll(".pin").forEach((p) => p.remove());
    for (const { n, r, i, left, top } of pins) {
      const pin = h("button", "pin", String(i + 1), { click: () => openNote(n, r) });
      pin.title = n.text;
      pin.style.left = `${left}px`; pin.style.top = `${top}px`;
      layer.append(pin);
    }
  }

  // ---- notes ---------------------------------------------------------------------------------------------------

  function closePop() { pop?.remove(); pop = null; }

  function box(x: number, y: number, title: string): HTMLElement {
    closePop();
    pop = h("div", "pop");
    pop.setAttribute("role", "dialog");
    pop.style.left = `${Math.max(8, Math.min(x, innerWidth - 360))}px`;
    pop.style.top = `${Math.max(40, Math.min(y, innerHeight - 240))}px`;
    pop.append(h("div", "k", title));
    layer.append(pop);
    return pop;
  }

  function openDraft(el: Element, x: number, y: number) {
    const selector = cssPath(el), element_text = ((el as HTMLElement).innerText ?? "").trim().slice(0, 120);
    const p = box(x, y + 12, `${pageKey()} › “${element_text || selector.split(" > ").pop()}”`);
    const ta = h("textarea"), err = h("div", "err");
    ta.placeholder = "What should change here?";
    ta.setAttribute("aria-label", "Your comment");
    const save = h("button", "b p", "Save comment");
    const go = async () => {
      if (!ta.value.trim()) return;
      save.disabled = true; err.textContent = "";
      try {
        await call("/api/comments", { method: "POST", body: JSON.stringify({ app: APP, page: pageKey(), selector, element_text, text: ta.value, viewport_w: innerWidth, viewport_h: innerHeight }) });
        closePop(); await refresh();
      } catch (e) { err.textContent = `Couldn't save: ${(e as Error).message}`; save.disabled = false; }
    };
    save.addEventListener("click", go);
    ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) go(); });
    const row = h("div", "row");
    row.append(h("button", "b", "Cancel", { click: closePop }), save);
    p.append(ta, err, row);
    ta.focus();
  }

  function openNote(n: Note, r: DOMRect) {
    const canChange = !!me && (me.is_admin || (me.username === n.person && n.status === "open"));
    const p = box(r.left, r.bottom + 10, `${canChange ? "Edit comment" : "Comment"} · ${n.person} · ${n.page}`);
    const ta = h("textarea"), err = h("div", "err");
    ta.value = n.text; ta.readOnly = !canChange;
    ta.setAttribute("aria-label", "Comment text");
    p.append(ta);
    if (n.fix_note) p.append(h("div", "fix", `Claude: ${n.fix_note}`));
    p.append(err);
    const row = h("div", "row");
    const run = async (f: () => Promise<unknown>) => { err.textContent = ""; try { await f(); closePop(); await refresh(); } catch (e) { err.textContent = `Couldn't save: ${(e as Error).message}`; } };
    if (canChange) row.append(h("button", "b", "Delete", { click: () => { if (confirm("Delete this comment?")) run(() => call(`/api/comments/${n.id}`, { method: "DELETE" })); } }), h("span", "sp"));
    row.append(h("button", "b", canChange ? "Cancel" : "Close", { click: closePop }));
    if (canChange) row.append(h("button", "b p", "Save changes", { click: () => run(() => call(`/api/comments/${n.id}`, { method: "PATCH", body: JSON.stringify({ text: ta.value }) })) }));
    p.append(row);
    if (canChange) ta.focus();
  }

  // ---- commenting, showing and hiding --------------------------------------------------------------------------

  const inLayer = (t: EventTarget | null) => t === host;
  const onMove = (e: MouseEvent) => {
    if (!(e.target instanceof Element) || inLayer(e.target) || e.target === document.documentElement || e.target === document.body) { hover?.remove(); hover = null; return; }
    const r = e.target.getBoundingClientRect();
    if (!hover) { hover = h("div", "hover"); layer.append(hover); }
    Object.assign(hover.style, { left: `${r.left - 3}px`, top: `${r.top - 3}px`, width: `${r.width + 6}px`, height: `${r.height + 6}px` });
  };
  const onClick = (e: MouseEvent) => {
    if (!(e.target instanceof Element) || inLayer(e.target)) return;
    e.preventDefault(); e.stopPropagation();  // commenting, not clicking through
    openDraft(e.target, e.clientX, e.clientY);
  };

  function startCommenting() {
    commenting = true; closePop();
    document.addEventListener("mousemove", onMove);
    document.addEventListener("click", onClick, true);
    draw();
  }

  function stopCommenting() {
    commenting = false; closePop();
    document.removeEventListener("mousemove", onMove);
    document.removeEventListener("click", onClick, true);
    hover?.remove(); hover = null;
    draw();
  }

  async function show() {
    mount();
    try {
      me = await call<Me>("/api/me");
      await load();
    } catch (e) {
      store.del(ON);
      say(/staff|403/i.test((e as Error).message) ? "Comment mode is for Kpal staff." : `Comment mode couldn't start: ${(e as Error).message}`);
      return;
    }
    shown = true; store.set(ON, "1");
    buildDock();
    window.addEventListener("scroll", draw, true); window.addEventListener("resize", draw);
    timer = window.setInterval(draw, 700);  // pins follow their elements, and a new page of a single-page app gets its own
    draw();
  }

  function hide() {
    if (commenting) stopCommenting();
    shown = false; drawerOpen = false; drawn = ""; store.del(ON);
    window.removeEventListener("scroll", draw, true); window.removeEventListener("resize", draw);
    clearInterval(timer);
    closePop(); dock = null; drawer = null;
    layer?.replaceChildren();
  }

  document.addEventListener("keydown", (e) => {
    if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.code === "KeyC") { e.preventDefault(); shown ? hide() : show(); }
    else if (e.key === "Escape" && shown) { if (pop) closePop(); else if (commenting) stopCommenting(); else if (drawerOpen) toggleDrawer(); }
  });

  (async () => {  // back from sign-in, or a reload while the control was shown
    const back = await finishLogin().catch(() => "failed" as const);
    if (back === "failed") { store.del(ON); say("Kpal sign-in didn't finish. Press Alt+Shift+C to try again."); return; }
    if (back === "ok" || store.get(ON)) show();
  })();
}

if (API && (location.hostname.endsWith(".kpal.adhyotlabs.in") || DEV)) start();  // last, so every const above exists
