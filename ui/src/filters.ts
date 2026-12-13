/** Filtering initiatives, shared by Initiatives and Dashboards: the same pills, the same saved queries, the same rules.
 *  Pills on one field mean "any of these" (and "is not" excludes); different fields must all match. */
import { teamName } from "./format";
import type { Cond } from "./FilterBar";

export type Roles = { em: string | null; pm: string | null; dev_lead: string | null; qa_lead: string | null };
export type Epic = { key: string; name: string; team: string; due: string; roles: Roles; done: number; total: number; blocked: number; plan_key: string | null };
export type Row = { key: string; quarter: string; objective: string; owner: string; text: string; status: string | null; note: string | null;
  progress: number | null; suggested: string | null; teams: string[]; roles: Roles | null; epics: Epic[]; due: string;
  theme_no: number | null; theme_title?: string | null; theme_key?: string | null; plan_key: string | null; theme_plan_key: string | null; tickets: { total: number; done: number; blocked: number } };
export type Quarter = { key: string; name: string; state: string; current: boolean };

export const FIELDS: [string, string][] = [["quarter", "Quarter"], ["theme", "Theme"], ["team", "Team"], ["em", "EM"], ["pm", "PM"],
  ["dev_lead", "Dev Lead"], ["qa_lead", "QA Lead"], ["owner", "Owner"], ["status", "Status"]];
export const ROLE_FIELDS = ["em", "pm", "dev_lead", "qa_lead"];
export const DEFAULT: Cond[] = [{ field: "quarter", op: "is", value: "current" }];
/** The Initiatives page starts without finished work; click the pill's "is not" to see Done ones, or × to remove it. */
export const OPEN_ONLY: Cond[] = [...DEFAULT, { field: "status", op: "is_not", value: "done" }];
/** The theme the initiative sits under in Plane (a quarter's theme or a standing theme); Theme-N only if the sync has not named it. */
export const themeName = (r: Row) => r.theme_title || `Theme-${r.theme_no ?? "?"}`;
/** The key a theme is opened by (the number alone repeats every quarter). */
export const themeItem = (r: { quarter: string; theme_no: number | null; theme_key?: string | null }) => `theme/${r.theme_key || `${r.quarter}:${r.theme_no}`}`;
export const teamCell = (teams: string[]) => (teams.length > 1 ? `${teams.length} teams` : teams.length ? teamName(teams[0]) : "—");

export function makeFilter(rows: Row[], quarters: Quarter[], name: (u?: string | null) => string) {
  const cur = quarters.find((q) => q.current);
  const next = cur ? quarters[quarters.indexOf(cur) + 1] : undefined;
  const resolveQuarter = (v: string) => (v === "current" ? cur?.key : v === "next" ? next?.key : v);
  const hay = (r: Row) => [r.text, r.note, r.objective, r.key, themeName(r), name(r.owner), ...r.teams.map(teamName), ...Object.values(r.roles ?? {}).map((u) => (u ? name(u) : "")),
    ...r.epics.flatMap((e) => [e.name, e.key, e.team, ...Object.values(e.roles).map((u) => (u ? name(u) : ""))])].join(" ").toLowerCase();
  /** Does this row have the value a pill names? Roles and teams look at the initiative and its epics. */
  const has = (r: Row, c: Cond): boolean => {
    const f = c.field;
    if (f === "text") return hay(r).includes(c.value.toLowerCase());
    const have = f === "quarter" ? [r.quarter] : f === "theme" ? [themeName(r)] : f === "owner" ? [r.owner] : f === "status" ? [r.status ?? "planned"]
      : f === "team" ? [...r.teams, ...r.epics.map((e) => e.team)] : [r.roles?.[f as keyof Roles], ...r.epics.map((e) => e.roles[f as keyof Roles])].filter((x): x is string => !!x);
    return have.includes(f === "quarter" ? resolveQuarter(c.value) ?? "" : c.value);
  };
  const matches = (conds: Cond[], test: (c: Cond) => boolean) => {
    const by = new Map<string, Cond[]>();
    conds.forEach((c) => by.set(c.field, [...(by.get(c.field) ?? []), c]));
    return [...by.values()].every((cs) => {
      const yes = cs.filter((c) => c.op === "is"), no = cs.filter((c) => c.op === "is_not");
      return (yes.length === 0 || yes.some(test)) && no.every((c) => !test(c));
    });
  };
  const rowsFor = (conds: Cond[]) => rows.filter((r) => matches(conds, (c) => has(r, c)));
  /** An epic stays visible unless a Team or role pill rules out its own team or people. */
  const epicOk = (conds: Cond[], e: Epic) => ["team", ...ROLE_FIELDS].every((f) => {
    const cs = conds.filter((c) => c.field === f);
    const v = f === "team" ? e.team : e.roles[f as keyof Roles];
    return (cs.every((c) => c.op !== "is") || cs.some((c) => c.op === "is" && c.value === v)) && cs.every((c) => c.op !== "is_not" || c.value !== v);
  });
  const uniq = (xs: (string | null | undefined)[]) => [...new Set(xs.filter((x): x is string => !!x))];
  const person = (f: keyof Roles) => uniq(rows.flatMap((r) => [r.roles?.[f], ...r.epics.map((e) => e.roles[f])])).map((u) => [u, name(u)] as [string, string]);
  const options: Record<string, [string, string][]> = {
    quarter: [["current", "Current Quarter"], ["next", "Next Quarter"], ...quarters.map((q) => [q.key, `${q.name} (${q.key})`] as [string, string])],
    theme: uniq(rows.map(themeName)).sort().map((n) => [n, n] as [string, string]),
    team: uniq(rows.flatMap((r) => [...r.teams, ...r.epics.map((e) => e.team)])).map((t) => [t, teamName(t)] as [string, string]),
    em: person("em"), pm: person("pm"), dev_lead: person("dev_lead"), qa_lead: person("qa_lead"),
    owner: uniq(rows.map((r) => r.owner)).map((u) => [u, name(u)] as [string, string]),
    status: [["done", "Done"], ["on_track", "On track"], ["at_risk", "At risk"], ["off_track", "Off track"], ["planned", "Planned"]],
  };
  return { cur, next, resolveQuarter, rowsFor, epicOk, options, hay };
}
