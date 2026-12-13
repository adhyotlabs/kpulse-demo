import { Loading, Page } from "../Shell";
import ToolIcon from "../ToolIcon";
import { ago } from "../format";
import { useApi } from "../useApi";

type Conn = { tool: string; reads: string[]; status: "connected" | "failing" | "not_run" | "not_connected"; last_synced: string | null };
const LABEL = { connected: ["Connected", "ok"], failing: ["Failing", "off"], not_run: ["Not synced yet", "risk"], not_connected: ["Not connected yet", "idle"] };
export default function Connections() {
  const { data, error } = useApi<Conn[]>("/api/connections");
  if (!data) return <Page title="Connections"><Loading error={error} /></Page>;
  const extra: Conn[] = [
    { tool: "Mattermost", reads: ["Posts status updates to team channels"], status: "connected", last_synced: null },
    { tool: "Claude", reads: ["Answers in Playground. Sends ticket and PR text, CI results, names, teams and titles; never HR, pay, finance line items or customer scan data"], status: "connected", last_synced: null },
  ];
  const all = [...data, ...extra.filter((e) => !data.some((d) => d.tool === e.tool))];  // a tool that has a data source shows once
  const n = (s: string) => all.filter((c) => c.status === s).length;
  return (
    <Page title="Connections" intro="Every company tool KPulse reads from. KPulse only reads, except for posting status updates to chat."
      right={<div className="row"><span className="pill ok">{n("connected")} connected</span>{n("failing") > 0 && <span className="pill off">{n("failing")} failing</span>}<span className="pill idle">{n("not_connected")} not connected yet</span></div>}>
      <div className="tiles" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))" }}>
        {all.map((c) => {
          const [label, cls] = LABEL[c.status];
          return (
            <article key={c.tool} className="card" style={{ display: "flex", flexDirection: "column", gap: 10, padding: 16 }}>
              <div className="row" style={{ flexWrap: "nowrap", gap: 12 }}>
                <ToolIcon tool={c.tool} />
                <b style={{ flex: 1 }}>{c.tool}</b>
                <span className={`pill ${cls}`}>{label}</span>
              </div>
              <div className="k">{c.reads.join(" · ")}</div>
              {c.last_synced && <div className="k">{ago(c.last_synced)}</div>}
            </article>
          );
        })}
      </div>
    </Page>
  );
}
