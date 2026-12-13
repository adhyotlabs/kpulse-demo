import { Link } from "react-router-dom";
import { Loading, Page } from "../Shell";
import { teamName } from "../format";
import { useApi } from "../useApi";
import { usePeople } from "../usePeople";

type Row = { team: string; people: number; lead: string | null; companies: Record<string, number> };
const COMPANY: Record<string, string> = { in: "Kpal Technologies", us: "Kpal Inc." };

/** Settings › Teams: every team in the company, from the People directory. My Status lists the same teams. */
export default function Teams() {
  const { data, error } = useApi<Row[]>("/api/teams");
  const { name } = usePeople();
  if (!data) return <Page title="Teams" wide><Loading error={error} /></Page>;
  const total = data.reduce((n, t) => n + t.people, 0);
  return (
    <Page title="Teams" wide intro="Every team in the company, from the People directory (Horilla). These are the teams My Status lets you look at."
      right={<span className="pill idle">{data.length} teams · {total} people</span>}>
      <section className="card scroll" style={{ padding: 0 }}>
        <table>
          <thead><tr>{["Team", "Code", "Lead", "People", "Company", ""].map((h) => <th key={h} scope="col" style={{ padding: "8px 12px" }}>{h}</th>)}</tr></thead>
          <tbody>
            {data.map((t) => (
              <tr key={t.team}>
                <td style={{ padding: "10px 12px" }}><b>{teamName(t.team)}</b></td>
                <td className="k">{t.team}</td>
                <td>{t.lead ? name(t.lead) : "—"}</td>
                <td>{t.people}</td>
                <td className="k">{Object.entries(t.companies).map(([c, n]) => `${COMPANY[c] ?? c}${Object.keys(t.companies).length > 1 ? ` · ${n}` : ""}`).join(", ")}</td>
                <td><Link to={`/status/${t.lead ?? "me"}?team=${encodeURIComponent(t.team)}`} style={{ color: "var(--ink)" }}>Open in My Status</Link></td>
              </tr>))}
          </tbody>
        </table>
      </section>
    </Page>
  );
}
