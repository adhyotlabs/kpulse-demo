import type { ReactNode } from "react";

/** One icon per named thing, used everywhere that thing appears: test types, test categories, results, ticket statuses and priorities.
 *  If Smoke is a flame on one page it is a flame on every page. Drawn on a 24-unit grid, stroke only unless noted. */
const circle = <circle cx="12" cy="12" r="9" />;
const bars = (n: number) => <>{[[3.5, 14, 6], [9.7, 10, 10], [15.9, 6, 14]].map(([x, y, h], i) => <rect key={i} x={x} y={y + 2} width="4.6" height={h} rx="1" fill="currentColor" stroke="none" opacity={i < n ? 1 : 0.25} />)}</>;

export const PATHS: Record<string, ReactNode> = {
  // test types, flakiest at the top of the pyramid
  llm: <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 15l.7 1.8 1.8.7-1.8.7L19 20l-.7-1.8-1.8-.7 1.8-.7z" />,
  ui: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 9h18M7 6.5h.01M10 6.5h.01" /></>,
  api: <path d="M8 3H6a2 2 0 0 0-2 2v4a2 2 0 0 1-2 2 2 2 0 0 1 2 2v4a2 2 0 0 0 2 2h2M16 3h2a2 2 0 0 1 2 2v4a2 2 0 0 0 2 2 2 2 0 0 0-2 2v4a2 2 0 0 1-2 2h-2" />,
  db: <><ellipse cx="12" cy="6" rx="8" ry="3" /><path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" /></>,
  unit: <path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3M7.5 15h9" />,
  // the Executive Pulse widgets
  bug: <><path d="M8 7a4 4 0 0 1 8 0v1H8zM6 11h12v2a6 6 0 0 1-12 0zM12 13v8M3 11l3 1M21 11l-3 1M3 19l3-1.5M21 19l-3-1.5M9 3L7.5 1.5M15 3l1.5-1.5" /></>,
  ci: <><circle cx="6" cy="6" r="2.5" /><circle cx="6" cy="18" r="2.5" /><circle cx="18" cy="12" r="2.5" /><path d="M6 8.5v7M8.5 6H12a4 4 0 0 1 4 4v0M8.5 18H12a4 4 0 0 0 4-4" /></>,
  monitor: <><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M7 12l3-3 2.5 2.5L17 7M8 20h8M12 16v4" /></>,
  automation: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" /></>,
  ai: <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 15l.7 1.8 1.8.7-1.8.7L19 20l-.7-1.8-1.8-.7 1.8-.7z" />,
  // test categories
  smoke: <path d="M12 2s5 4.5 5 9.5a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 2.5 1.5 2.5C10.5 7 12 5 12 2z" />,
  regression: <path d="M3 12a9 9 0 0 1 15-6.7L21 8M21 3v5h-5M21 12a9 9 0 0 1-15 6.7L3 16M3 21v-5h5" />,
  // results (a ticket that is done and a test that passed share the check)
  passed: <>{circle}<path d="M8 12.5l3 3 5-6" /></>,
  failed: <>{circle}<path d="M9 9l6 6M15 9l-6 6" /></>,
  skipped: <path d="M5 5l9 7-9 7zM19 5v14" />,
  // ticket statuses
  todo: <circle cx="12" cy="12" r="9" strokeDasharray="3 3" />,
  in_progress: <>{circle}<path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" /></>,
  in_review: <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z" />,
  in_qa: <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM8.5 12l2.5 2.5 4.5-5" />,
  blocked: <>{circle}<path d="M5.6 5.6l12.8 12.8" /></>,
  // priorities as signal bars
  urgent: <><rect x="3" y="3" width="18" height="18" rx="4" /><path d="M12 7.5v6M12 16.5v.01" /></>,
  high: bars(3), medium: bars(2), low: bars(1), none: <path d="M5 12h4M10 12h4M15 12h4" />,
};
const ALIAS: Record<string, string> = { done: "passed", success: "passed", failure: "failed", error: "failed", not_run: "skipped", regression_: "regression" };

export const COLORS: Record<string, string> = {
  llm: "#8B5CF6", ui: "#3B82F6", api: "#0D9488", db: "#F08A24", unit: "#DB2777",   // the pyramid's colours
  smoke: "#2E7D5B", regression: "#D9A400",  // smoke green, regression yellow
  bug: "#B42318", ci: "#4F46E5", monitor: "#0D9488", automation: "#F08A24", ai: "#8B5CF6",
  passed: "#2E7D5B", failed: "#B42318", skipped: "#D9A400",
  blocked: "#B42318", in_progress: "#D9A400", in_review: "#6E66DE", in_qa: "#0D9488",
  urgent: "#B42318", high: "#E8590C", medium: "#D9A400", low: "#3B5BA9",
};
/** How a test type is written everywhere: the LLM tests are AI evals. */
export const TYPE_LABEL: Record<string, string> = { llm: "AI evals", ui: "UI", api: "API", db: "DB", unit: "Unit" };
export const hasGlyph = (k?: string | null) => !!k && (k in PATHS || k in ALIAS);

export function Glyph({ k, size = 15, color }: { k: string; size?: number; color?: string }) {
  const key = ALIAS[k] ?? k, c = color ?? COLORS[key] ?? COLORS[k] ?? "#5B534C";
  if (!(key in PATHS)) return null;
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={c} color={c} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: "none", verticalAlign: "-3px" }}>{PATHS[key]}</svg>;
}

/** The icon and the label together, for a row or a pill. */
export const WithGlyph = ({ k, children, size = 15 }: { k: string; children: ReactNode; size?: number }) => (
  <span style={{ display: "inline-flex", alignItems: "center", gap: 6, minWidth: 0 }}><Glyph k={k} size={size} />{children}</span>
);
