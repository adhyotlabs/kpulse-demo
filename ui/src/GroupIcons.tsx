// The small icons on a widget's group-by buttons (shared by the Automation widgets).
export const P = (d: import("react").ReactNode) => d;
export const ICONS: Record<string, import("react").ReactNode> = {
  service: P(<><path d="M10 2l7 4-7 4-7-4z" /><path d="M3 10l7 4 7-4" /><path d="M3 14l7 4 7-4" /></>),
  team: P(<><circle cx="7" cy="7" r="2.8" /><path d="M2 16c.5-2.6 2.4-4 5-4s4.5 1.4 5 4" /><circle cx="14" cy="8" r="2.3" /><path d="M13 12.3c2.6-.2 4.4 1 5 3.7" /></>),
  type: P(<><path d="M3 3h7l7 7-7 7-7-7z" /><circle cx="7" cy="7" r="1" fill="currentColor" /></>),
  category: P(<><path d="M4 17V3" /><path d="M4 4h9l-2 3 2 3H4" /></>),
  person: P(<><circle cx="10" cy="7" r="3" /><path d="M4 17c.8-3 3-4.5 6-4.5s5.2 1.5 6 4.5" /></>),
  time: P(<><circle cx="10" cy="10" r="7" /><path d="M10 6v4.3l3 1.7" /></>),
  repo: P(<><circle cx="6" cy="4.5" r="1.8" /><circle cx="6" cy="15.5" r="1.8" /><circle cx="14" cy="8" r="1.8" /><path d="M6 6.3v7.4M14 9.8c0 3-8 1.5-8 4" /></>),
  state: P(<><circle cx="10" cy="10" r="7" /><path d="M6.5 10.2l2.4 2.4 4.6-4.8" /></>),
  target: P(<><circle cx="10" cy="10" r="7" /><circle cx="10" cy="10" r="3.4" /></>),
};
export const Ic = ({ n }: { n: string }) => <svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[n]}</svg>;

