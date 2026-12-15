import { useSearchParams } from "react-router-dom";
import { Page } from "../Shell";

/** The baseline slide of the intro video (see /storyboard). 16:9, sized in container units so a screenshot at any width is the same slide.
 *  /slides?hi=leaders|managers|engineers lights one group: the video comes back to this slide between clips. */
const INK = "#2A2420", MUTED = "#7A6F66", ACC = "#4F46E5", LINE = "#E6DFD6";
const frame: React.CSSProperties = { width: "100%", height: "100%", background: "#FBF8F3", border: `1px solid ${LINE}`, borderRadius: 14, padding: "5cqw 6cqw", display: "flex", flexDirection: "column", position: "relative", overflow: "hidden", boxShadow: "0 1px 2px rgba(42,36,32,.05)" };
const display: React.CSSProperties = { fontFamily: "var(--font-display)", fontWeight: 500, letterSpacing: "-.01em", color: INK, margin: 0 };

const SOURCES = ["Tickets", "Git & PRs", "CI runs", "Monitoring", "Test automation", "AI usage"];
const GROUPS = [
  { id: "engineers", who: "Engineers", line: "See my work, ask the data", pages: ["My Status", "Playground"] },
  { id: "managers", who: "Engineering managers", line: "Run the team and its initiatives", pages: ["Initiatives", "Dashboards", "My Team Status"] },
  { id: "leaders", who: "Leaders", line: "See the whole company at a glance", pages: ["Executive Pulse"] },
];

function One({ hi }: { hi: string | null }) {
  return (
    <div id="slide-1" style={{ aspectRatio: "16 / 9", containerType: "inline-size" }}><section style={frame}>
      <div style={{ fontSize: "1.4cqw", color: ACC, fontWeight: 600, letterSpacing: ".08em" }}>KPULSE</div>
      <h2 style={{ ...display, fontSize: "4cqw", lineHeight: 1.1, marginTop: ".8cqw" }}>One page for how engineering is really doing</h2>
      <div style={{ fontSize: "1.8cqw", color: MUTED, marginTop: ".8cqw" }}>Status used to live in many tools, so people chased screenshots and got two different numbers. KPulse reads them all and keeps one view current.</div>
      <div style={{ display: "flex", alignItems: "center", gap: "1.6cqw", margin: "2.2cqw 0" }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: ".8cqw", flex: 1 }}>
          {SOURCES.map((x) => <span key={x} style={{ background: "#fff", border: `1px solid ${LINE}`, borderRadius: 999, padding: ".5cqw 1.4cqw", fontSize: "1.5cqw", color: MUTED }}>{x}</span>)}
        </div>
        <span style={{ color: ACC, fontSize: "3cqw" }}>→</span>
        <span style={{ ...display, background: ACC, color: "#fff", borderRadius: "1cqw", padding: "1cqw 2.4cqw", fontSize: "2.6cqw" }}>KPulse</span>
      </div>
      <div style={{ fontSize: "1.4cqw", color: ACC, fontWeight: 600, letterSpacing: ".08em", marginBottom: "1cqw" }}>THREE GROUPS, THREE VIEWS OF THE SAME DATA</div>
      <div style={{ display: "flex", gap: "2cqw", flex: 1 }}>
        {GROUPS.map((g) => {
          const on = hi === g.id, dim = hi && !on;
          return (
            <div key={g.id} style={{ flex: 1, background: "#fff", border: `${on ? 3 : 1}px solid ${on ? ACC : LINE}`, borderRadius: "1.2cqw", padding: "1.8cqw", opacity: dim ? .4 : 1 }}>
              <div style={{ ...display, fontSize: "2.4cqw" }}>{g.who}</div>
              <div style={{ fontSize: "1.4cqw", color: MUTED, margin: ".5cqw 0 1.2cqw" }}>{g.line}</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: ".7cqw" }}>
                {g.pages.map((p) => <span key={p} style={{ background: "#F1EFFD", color: ACC, fontWeight: 600, fontSize: "1.6cqw", borderRadius: ".7cqw", padding: ".6cqw 1.2cqw" }}>{p}</span>)}
              </div>
            </div>
          );
        })}
      </div>
    </section></div>
  );
}

export default function Slides() {
  const hi = useSearchParams()[0].get("hi");
  return (
    <Page title="Slides" intro="Baseline slide for the intro video. The video returns to it between clips; ?hi=leaders, managers or engineers lights one group.">
      <div style={{ display: "grid", gap: 28, maxWidth: 1100 }}><One hi={hi} /></div>
    </Page>
  );
}
