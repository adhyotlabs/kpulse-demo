/** Bar colours for the group-by widgets: priority and status carry meaning (red = urgent or blocked), age runs green to red,
 *  and people, teams and epics get a steady colour each so a bar keeps its colour wherever you see it. */
const RED = "#B42318", ORANGE = "#D9622B", AMBER = "#D9A400", BLUE = "#3B5BA9", GREEN = "#2E7D5B", GREY = "#9A9A9A", VIOLET = "#7A5CC4";
const STATUS: Record<string, string> = { done: GREEN, in_review: VIOLET, in_qa: AMBER, in_progress: BLUE, blocked: RED, todo: GREY };
const PRIORITY: Record<string, string> = { urgent: RED, high: ORANGE, medium: AMBER, low: BLUE, none: GREY };
export const AGE_BUCKETS = ["< 1 week", "1–2 weeks", "2–4 weeks", "1–3 months", "> 3 months", "Done"];
const AGE = [GREEN, BLUE, AMBER, ORANGE, RED, GREY];
const PALETTE = ["#3B5BA9", "#7A5CC4", "#2E7D5B", "#C2570C", "#0F7B8A", "#A33D7A", "#6B7F1E", "#8A5A00"];

const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

/** How long an open ticket has been around, in the buckets the Age group-by shows; finished tickets are "Done". */
export function ageBucket(created: string | null, status: string, today: string): string {
  if (status === "done") return "Done";
  const days = created ? Math.max(0, (Date.parse(today) - Date.parse(created.slice(0, 10))) / 86400000) : 0;
  return days < 7 ? AGE_BUCKETS[0] : days < 14 ? AGE_BUCKETS[1] : days < 28 ? AGE_BUCKETS[2] : days < 90 ? AGE_BUCKETS[3] : AGE_BUCKETS[4];
}

export function barColor(group: string, key: string): string {
  if (group === "status") return STATUS[key] ?? GREY;
  if (group === "priority") return PRIORITY[key] ?? GREY;
  if (group === "age") return AGE[AGE_BUCKETS.indexOf(key)] ?? GREY;
  return key ? PALETTE[hash(key) % PALETTE.length] : GREY;  // assignee, team, epic; "" = unassigned
}

export const PRIORITY_KEYS = ["urgent", "high", "medium", "low", "none"] as const;
export const PRIORITY_LABEL: Record<string, string> = { urgent: "Urgent", high: "High", medium: "Medium", low: "Low", none: "None" };
/** A ticket's priority as one of PRIORITY_KEYS (missing or unknown counts as none). */
export const priorityOf = (p: string | null | undefined) => ((PRIORITY_KEYS as readonly string[]).includes(p ?? "") ? (p as string) : "none");
