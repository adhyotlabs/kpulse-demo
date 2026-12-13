/** PRs and commits that name this item's tickets, last 30 days: the Automation page's widget, fed with one item's work. */
import { BarWidget } from "./pages/Automation";
import { teamName } from "./format";
import { usePeople } from "./usePeople";

export type Code = { name: string; url: string; kind: string; repo: string; dev: string; ticket: string; team: string; day: string };
const KINDS = [{ k: "pr_open", label: "PR open", color: "#D9A400" }, { k: "pr_merged", label: "PR merged", color: "#2E7D5B" },
  { k: "commit_ai", label: "Commit, AI-assisted", color: "#4F46E5" }, { k: "commit", label: "Commit", color: "#D8D2C8" }];

export function CodeWidget({ code, into }: { code: Code[]; into?: HTMLElement | null }) {
  const { name } = usePeople();
  const who = (u: string) => (u ? name(u) : "Unknown");
  return <BarWidget<Code> title="PRs and Commits" period="30d" total="Total PRs and commits" items={code} dflt="repo" rows={5} into={into} segs={KINDS} seg={(c) => c.kind} what="kind"
    empty="No PRs or commits name these tickets in the last 30 days."
    dims={[{ id: "person", label: "Person", icon: "person", of: (c) => c.dev, show: who }, { id: "repo", label: "Repo", icon: "repo", of: (c) => c.repo }, { id: "team", label: "Team", icon: "team", of: (c) => c.team, show: teamName }]}
    cols={[["Item", (c) => <a href={c.url} target="_blank" rel="noopener noreferrer">{c.name}</a>], ["Ticket", (c) => c.ticket], ["Kind", (c) => KINDS.find((k) => k.k === c.kind)?.label], ["Person", (c) => (c.dev ? who(c.dev).split(" ")[0] : "—")], ["Day", (c) => c.day.slice(5)]]} />;
}
