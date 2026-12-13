export const STATUS: Record<string, [string, string]> = {
  todo: ["To do", "idle"], in_progress: ["In progress", "prog"], in_review: ["In review", "rev"],
  in_qa: ["In QA", "qa"], blocked: ["Blocked", "off"], done: ["Done", "done"],
  on_track: ["On track", "ok"], at_risk: ["At risk", "risk"], off_track: ["Off track", "off"],
};
export const statusLabel = (s?: string | null) => (s ? STATUS[s]?.[0] ?? s : "—");
export const statusClass = (s?: string | null) => (s ? STATUS[s]?.[1] ?? "idle" : "idle");

export function ago(iso?: string | null): string {
  if (!iso) return "not synced yet";
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return "synced just now";
  if (min < 60) return `synced ${min} min ago`;
  if (min < 48 * 60) return `synced ${Math.round(min / 60)} h ago`;
  return `synced ${Math.round(min / 1440)} days ago`;
}

export const usd = (n?: number | null) =>
  n == null ? "—" : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : `$${(n / 1000).toFixed(1)}k`;

export const day = (iso?: string | null) =>
  iso
    ? new Date(iso.length === 10 ? iso + "T00:00:00" : iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })
    : "—";

export const time = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "—";

export const pct = (p?: number | null) => (p == null ? "—" : `${Math.round(p * 100)}%`);
export const initials = (name: string) => name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
export const TEAM_NAMES: Record<string, string> = {
  CORE: "Platform Core", SCAN: "Scanning", VULN: "Vulnerability data", WEB: "Web", DEVOPS: "DevOps",
  SRE: "SRE", NEXT: "Next (v2)", QA: "QA",
};
export const teamName = (t?: string | null) => (t ? TEAM_NAMES[t] ?? t : "—");

export const month = (ym?: string | null) =>
  ym ? new Date(`${ym}-01T00:00:00`).toLocaleDateString("en-GB", { month: "long" }) : "—";
