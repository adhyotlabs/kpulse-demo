import { useSearchParams } from "react-router-dom";
import { Loading, Page } from "../Shell";
import { useApi } from "../useApi";

type Board = { id: string; title: string; page: string; length: string; status: string; scenes: { time: string; focus: string; show: string; imgs: string[]; say: string }[]; needs: { what: string; why: string }[] };

/** Drafts for demo videos: the narration and what is on screen for each scene, and what is still needed before it can be built. */
export default function Storyboard() {
  const { data, error } = useApi<Board[]>("/api/storyboards");
  const [sp, setSp] = useSearchParams();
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
                  <tr key={i}><td>{i + 1}</td><td style={{ whiteSpace: "nowrap" }}>{s.time}</td><td style={{ minWidth: 130 }}>{s.focus}</td><td style={{ minWidth: 360, width: 420 }}>{s.imgs.map((m) => <a key={m} href={`/storyboard/${m}.png`} target="_blank" rel="noreferrer" title={s.show}><img src={`/storyboard/${m}.png`} alt={s.show} style={{ width: "100%", display: "block", border: "1px solid var(--line)", borderRadius: 8, marginBottom: 6 }} /></a>)}</td><td>{s.say}</td></tr>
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
    </Page>
  );
}
