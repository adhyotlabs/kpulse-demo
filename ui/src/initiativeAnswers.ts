import { get } from "./api";
import { statusLabel } from "./format";

/** The demo has no AI key, so the nagging questions about an initiative are answered from its own tickets and test run. */
export const QUESTIONS = ["What is the status?", "How much QA is done?", "Any blockers?", "What is left before release?", "Who is working on what?"];

type T = { key: string; title: string; status: string; assignee: string | null; priority: string | null; type: string };
type W = { title: string; status: string | null; progress: number | null; days_left: number; note: string | null; tickets: T[] };
type A = { total: number; passed: number; failed: number; skipped: number; pass_pct: number | null };
const OPEN = (t: T) => t.status !== "done";
const list = (ts: T[], n = 4) => ts.slice(0, n).map((t) => `${t.key} ${t.title}`).join("; ") + (ts.length > n ? `; and ${ts.length - n} more` : "");

export async function answer(q: string, key: string, name: (u?: string | null) => string): Promise<{ reply: string; sources: string[] }> {
  const [w, a] = await Promise.all([get<W>(`/api/work/initiative/${key}`), get<A>(`/api/automation/initiative/${key}`)]);
  const ts = w.tickets, open = ts.filter(OPEN), by = (s: string) => ts.filter((t) => t.status === s);
  const due = w.days_left < 0 ? `${-w.days_left} days past its due date` : `${w.days_left} days to its due date`;
  switch (q) {
    case QUESTIONS[0]:
      return { reply: `${w.title} is ${w.status ? statusLabel(w.status).toLowerCase() : "planned"}, ${Math.round((w.progress ?? 0) * 100)}% done, ${due}. ${ts.length - open.length} of ${ts.length} tickets are done; ${by("in_progress").length} in progress, ${by("in_review").length} in review, ${by("in_qa").length} in QA, ${by("blocked").length} blocked.${w.note ? ` Note on the plan: ${w.note}.` : ""}`, sources: ["Plane", "Planning"] };
    case QUESTIONS[1]: {
      const tested = by("in_qa").length + by("done").length;
      return { reply: `${tested} of ${ts.length} tickets have reached QA or beyond (${by("in_qa").length} in QA now). ${a.total ? `The latest automation run covers ${a.total} tests for this initiative: ${a.pass_pct}% pass, ${a.failed} failing, ${a.skipped} skipped.` : "No automated tests are linked to this initiative yet."}`, sources: ["Plane", "Automation run"] };
    }
    case QUESTIONS[2]: {
      const b = by("blocked"), urgent = open.filter((t) => t.priority === "urgent");
      return { reply: b.length || urgent.length ? `${b.length ? `${b.length} blocked: ${list(b)}. ` : "Nothing is blocked. "}${urgent.length ? `${urgent.length} urgent and still open: ${list(urgent)}.` : ""}` : "Nothing is blocked and there are no urgent open tickets.", sources: ["Plane"] };
    }
    case QUESTIONS[3]:
      return { reply: open.length ? `${open.length} tickets are still open: ${by("todo").length} to do, ${by("in_progress").length} in progress, ${by("in_review").length} in review, ${by("in_qa").length} in QA, ${by("blocked").length} blocked. Next up: ${list(open.filter((t) => t.priority === "urgent" || t.priority === "high"), 3) || list(open, 3)}.` : "Every ticket is done.", sources: ["Plane"] };
    default: {
      const n: Record<string, T[]> = {};
      open.forEach((t) => (n[t.assignee ?? ""] ||= []).push(t));
      const lines = Object.entries(n).sort((x, y) => y[1].length - x[1].length).slice(0, 5).map(([u, l]) => `${u ? name(u) : "Unassigned"}: ${l.length} (${l[0].key} ${l[0].title})`);
      return { reply: lines.length ? `Open tickets by person. ${lines.join(". ")}.` : "No open tickets.", sources: ["Plane"] };
    }
  }
}
