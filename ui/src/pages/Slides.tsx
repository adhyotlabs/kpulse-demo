import { useSearchParams } from "react-router-dom";
import { Icon } from "../Icons";
import { Page } from "../Shell";
import ToolIcon from "../ToolIcon";

/** The baseline slide of the intro video (see /storyboard). 16:9, sized in container units so a screenshot at any width is the same slide.
 *  /slides?hi=leaders|managers|engineers lights one group: the video comes back to this slide between clips. */
const INK = "#2A2420", MUTED = "#7A6F66", ACC = "#4F46E5", LINE = "#E6DFD6";
const frame: React.CSSProperties = { width: "100%", height: "100%", background: "#FBF8F3", border: `1px solid ${LINE}`, borderRadius: 14, padding: "3.6cqw 5cqw", display: "flex", flexDirection: "column", position: "relative", overflow: "hidden", boxShadow: "0 1px 2px rgba(42,36,32,.05)" };
const display: React.CSSProperties = { fontFamily: "var(--font-display)", fontWeight: 500, letterSpacing: "-.01em", color: INK, margin: 0 };

const SOURCES: [string, string][] = [["Tickets", "Plane"], ["Git, PRs, CI", "Gitea"], ["Monitoring", "Grafana"], ["Test automation", "Automation"], ["AI usage", "Claude"]];
/** An icon that scales with the slide: a box in slide units, the drawing fills it. */
const Glyph = ({ w, children }: { w: number; children: React.ReactNode }) => <span className="gl" style={{ width: `${w}cqw`, height: `${w}cqw`, display: "inline-flex", flex: "none" }}>{children}</span>;
const GROUPS = [
  { id: "engineers", icon: "My Status", who: "Engineers", line: "See my work, ask the data", pages: ["My Status", "Playground"] },
  { id: "managers", icon: "Teams", who: "Engineering managers", line: "Run the team and its initiatives", pages: ["Initiatives", "Dashboards", "My Team Status"] },
  { id: "leaders", icon: "Executive Pulse", who: "Leaders", line: "See the whole company at a glance", pages: ["Executive Pulse"] },
];

function One({ hi }: { hi: string | null }) {
  return (
    <div id="slide-1" style={{ aspectRatio: "16 / 9", containerType: "inline-size" }}><section style={frame}>
      <div style={{ fontSize: "1.4cqw", color: ACC, fontWeight: 600, letterSpacing: ".08em" }}>KPULSE</div>
      <h2 style={{ ...display, fontSize: "3.6cqw", lineHeight: 1.1, marginTop: ".6cqw" }}>The pulse of engineering, for every role</h2>
      <div style={{ fontSize: "1.6cqw", color: MUTED, marginTop: ".6cqw" }}>Status used to live in many tools, so people chased screenshots and got two different numbers. KPulse reads them all and keeps everyone on the same live view.</div>
      <div style={{ display: "flex", alignItems: "center", gap: "1.6cqw", margin: "1.8cqw 0" }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: ".8cqw", flex: 1 }}>
          {SOURCES.map(([x, t]) => <span key={x} style={{ background: "#fff", border: `1px solid ${LINE}`, borderRadius: 999, padding: ".5cqw 1.4cqw .5cqw .8cqw", fontSize: "1.5cqw", color: MUTED, display: "inline-flex", alignItems: "center", gap: ".6cqw" }}><Glyph w={2.2}>{t === "Automation" ? <span style={{ color: ACC, display: "flex", width: "100%" }}><Icon name="Automation" /></span> : <ToolIcon tool={t} />}</Glyph>{x}</span>)}
        </div>
        <span style={{ color: ACC, fontSize: "3cqw" }}>→</span>
        <span style={{ ...display, background: ACC, color: "#fff", borderRadius: "1cqw", padding: "1cqw 2.4cqw", fontSize: "2.6cqw" }}>KPulse</span>
      </div>
      <div style={{ fontSize: "1.4cqw", color: ACC, fontWeight: 600, letterSpacing: ".08em", marginBottom: "1cqw" }}>THREE GROUPS, THREE VIEWS OF THE SAME DATA</div>
      <div style={{ display: "flex", gap: "2cqw", flex: 1 }}>
        {GROUPS.map((g) => {
          const on = hi === g.id, dim = hi && !on;
          return (
            <div key={g.id} style={{ flex: 1, background: "#fff", border: `${on ? 3 : 1}px solid ${on ? ACC : LINE}`, borderRadius: "1.2cqw", padding: "1.6cqw", opacity: dim ? .4 : 1 }}>
              <div style={{ display: "flex", alignItems: "center", gap: "1.2cqw" }}><span style={{ background: "#F1EFFD", color: ACC, borderRadius: "50%", width: "4cqw", height: "4cqw", display: "inline-flex", alignItems: "center", justifyContent: "center", flex: "none" }}><Glyph w={2.6}><Icon name={g.icon} /></Glyph></span><div style={{ ...display, fontSize: "2cqw" }}>{g.who}</div></div>
              <div style={{ fontSize: "1.4cqw", color: MUTED, margin: ".9cqw 0 1.2cqw" }}>{g.line}</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: ".7cqw" }}>
                {g.pages.map((p) => <span key={p} style={{ background: "#F1EFFD", color: ACC, fontWeight: 600, fontSize: "1.4cqw", borderRadius: ".7cqw", padding: ".5cqw 1cqw .5cqw .7cqw", whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: ".6cqw" }}><Glyph w={2}><Icon name={p === "My Team Status" ? "Teams" : p} /></Glyph>{p}</span>)}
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
    <Page title="Slides">
      <div style={{ maxWidth: 1100 }}><style>{".gl svg, .gl .toolicon { width: 100% !important; height: 100% !important }"}</style><One hi={hi} /></div>
    </Page>
  );
}
