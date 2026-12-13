import { useState } from "react";
import { teamName } from "./format";

export type Org = { director: string; name: string; ems: { em: string; name: string; teams: string[] }[] }[];

/** The Director > EM > Team filter: choosing a level clears the ones under it. `query` is what the API takes. */
export function useOrgFilter() {
  const [dir, setDir] = useState(""), [em, setEm] = useState(""), [team, setTeam] = useState("");
  return { dir, em, team, setDir, setEm, setTeam, any: !!(dir || em || team), query: new URLSearchParams({ director: dir, em, team }).toString(),
           clear: () => { setDir(""); setEm(""); setTeam(""); } };
}

export function OrgFilters({ org, f, note }: { org: Org; f: ReturnType<typeof useOrgFilter>; note?: string }) {
  const ems = org.filter((d) => !f.dir || d.director === f.dir).flatMap((d) => d.ems);
  const teams = ems.filter((e) => !f.em || e.em === f.em).flatMap((e) => e.teams).sort();
  const pick = (set: (v: string) => void, ...reset: ((v: string) => void)[]) => (e: React.ChangeEvent<HTMLSelectElement>) => { set(e.target.value); reset.forEach((r) => r("")); };
  const sel = (label: string, value: string, onChange: (e: React.ChangeEvent<HTMLSelectElement>) => void, opts: [string, string][]) => (
    <label className="k" style={{ display: "flex", alignItems: "center", gap: 6 }}>{label}
      <select value={value} onChange={onChange} style={{ minHeight: 34, fontSize: 14 }}><option value="">All</option>{opts.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>);
  return (
    <div className="row" style={{ gap: 18, margin: "14px 0" }} aria-label="Filters">
      {sel("Director", f.dir, pick(f.setDir, f.setEm, f.setTeam), org.map((d) => [d.director, d.name]))}
      {sel("EM", f.em, pick(f.setEm, f.setTeam), ems.map((e) => [e.em, e.name]))}
      {sel("Team", f.team, pick(f.setTeam), teams.map((t) => [t, teamName(t)]))}
      {f.any && <button className="btn" style={{ minHeight: 34, fontSize: 14 }} onClick={f.clear}>Clear</button>}
      {note && <span className="k" style={{ marginLeft: "auto" }}>{note}</span>}
    </div>
  );
}
