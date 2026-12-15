import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Loading, Page } from "../Shell";
import { useApi } from "../useApi";

type Board = { id: string; title: string; page: string; length: string; status: string; scenes: { time: string; focus: string; show: string; imgs: string[]; say: string }[]; needs: { what: string; why: string }[] };

const still = (m: string) => (m.endsWith(".gif") ? m.replace(".gif", "-still.png") : f(m));  // a recording shows its first frame until it is clicked
const f = (m: string) => (m.includes(".") ? m : `${m}.png`);  // "mystatus.gif" is a recording, "full" a still

/** An image over the page with zoom: width is a multiple of the fitted size; scroll to move around when zoomed. Esc or a click outside closes. */
function Zoom({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }) {
  const [z, setZ] = useState(1);
  const set = (v: number) => setZ(Math.min(5, Math.max(1, Math.round(v * 4) / 4)));
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); else if (e.key === "+" || e.key === "=") setZ((v) => Math.min(5, v + .5)); else if (e.key === "-") setZ((v) => Math.max(1, v - .5)); else if (e.key === "0") setZ(1); };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  const b: React.CSSProperties = { border: "1px solid var(--line)", background: "#fff", borderRadius: 8, width: 36, height: 36, fontSize: 20, cursor: "pointer" };
  return (
    <div role="dialog" aria-label="Image zoom" onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(42,36,32,.6)", zIndex: 50, display: "flex", flexDirection: "column", alignItems: "center", padding: 24, gap: 12 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ display: "flex", gap: 8, alignItems: "center", background: "#fff", borderRadius: 10, padding: 8 }}>
        <button style={b} aria-label="Zoom out" onClick={() => set(z - .5)} disabled={z <= 1}>−</button>
        <span style={{ minWidth: 56, textAlign: "center", fontWeight: 600 }}>{Math.round(z * 100)}%</span>
        <button style={b} aria-label="Zoom in" onClick={() => set(z + .5)} disabled={z >= 5}>+</button>
        <button style={{ ...b, width: "auto", padding: "0 12px", fontSize: 14 }} onClick={() => setZ(1)}>Fit</button>
        <button style={{ ...b, width: "auto", padding: "0 12px", fontSize: 14 }} onClick={onClose}>Close</button>
      </div>
      <div onClick={(e) => e.stopPropagation()} style={{ overflow: "auto", background: "#fff", borderRadius: 10, width: "min(1200px, 92vw)", minHeight: 0 }}>
        <img src={src} alt={alt} style={{ width: `${z * 100}%`, maxWidth: "none", display: "block" }} />
      </div>
    </div>
  );
}

/** Drafts for demo videos: the narration and what is on screen for each scene, and what is still needed before it can be built. */
export default function Storyboard() {
  const { data, error } = useApi<Board[]>("/api/storyboards");
  const [sp, setSp] = useSearchParams();
  const [zoom, setZoom] = useState<{ src: string; alt: string } | null>(null);
  if (!data) return <Page title="Storyboard" wide><Loading error={error} /></Page>;
  const b = data.find((x) => x.id === sp.get("board")) ?? data[0];
  return (
    <Page title="Storyboard" wide intro="Draft the story before the video: what is said and what is on screen, scene by scene.">
      <div style={{ display: "flex", gap: 20, alignItems: "flex-start" }}>
        <div className="card" style={{ width: 240, flex: "none" }}>
          <h2>Drafts</h2>
          {data.map((x) => (
            <button key={x.id} className={"nav" + (x.id === b?.id ? " active" : "")} style={{ width: "100%", textAlign: "left" }} onClick={() => setSp({ board: x.id })}>{x.title}</button>
          ))}
          {!data.length && <p className="empty">No drafts yet.</p>}
        </div>
        {b && (
          <div style={{ flex: 1, minWidth: 0, display: "grid", gap: 16 }}>
            <div className="card">
              <h2>{b.title} <span className="pill sm" style={{ background: "#fdf3d7", color: "#8a6100" }}>{b.status}</span></h2>
              <div className="k">{b.length} · {b.scenes.length} scenes · shot on <a href={b.page} target="_blank" rel="noreferrer">{b.page}</a></div>
            </div>
            <div className="card">
              <table>
                <thead><tr><th>#</th><th>Time</th><th>Where</th><th>What I will show</th><th>Narration</th></tr></thead>
                <tbody>{b.scenes.map((s, i) => (
                  <tr key={i}><td>{i + 1}</td><td style={{ whiteSpace: "nowrap" }}>{s.time}</td><td style={{ minWidth: 130 }}>{s.focus}</td><td style={{ minWidth: 360, width: 420 }}>{s.imgs.map((m) => <a key={m} href={`/storyboard/${f(m)}`} onClick={(e) => { e.preventDefault(); setZoom({ src: `/storyboard/${f(m)}`, alt: s.show }); }} title={`${s.show} (click to ${m.endsWith(".gif") ? "play" : "zoom"})`} style={{ cursor: "zoom-in" }}><span style={{ position: "relative", display: "block", marginBottom: 6 }}><img src={`/storyboard/${still(m)}`} alt={s.show} style={{ width: "100%", display: "block", border: "1px solid var(--line)", borderRadius: 8 }} />{m.endsWith(".gif") && <span aria-hidden="true" style={{ position: "absolute", left: 10, bottom: 10, background: "rgba(42,36,32,.82)", color: "#fff", borderRadius: 999, padding: "3px 12px 3px 10px", fontSize: 13, fontWeight: 600 }}>▶ Play</span>}</span></a>)}</td><td>{s.say}</td></tr>
                ))}</tbody>
              </table>
            </div>
            <div className="card">
              <h2>What is needed to build it</h2>
              {b.needs.map((n) => <p key={n.what} style={{ margin: "6px 0" }}><b>{n.what}.</b> <span className="k">{n.why}</span></p>)}
            </div>
          </div>
        )}
      </div>
      {zoom && <Zoom {...zoom} onClose={() => setZoom(null)} />}
    </Page>
  );
}
