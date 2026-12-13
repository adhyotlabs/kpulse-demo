/** One small line icon per page, shared by the sidebar and the top bar (same drawings as the sketches). */
const PATHS: Record<string, React.ReactNode> = {
  Initiatives: <><circle cx="10" cy="10" r="7.5" /><circle cx="10" cy="10" r="3.6" /><circle cx="10" cy="10" r=".9" fill="currentColor" /></>,
  Dashboards: <><rect x="3" y="10" width="3.2" height="7" rx=".6" /><rect x="8.4" y="3" width="3.2" height="14" rx=".6" /><rect x="13.8" y="7" width="3.2" height="10" rx=".6" /></>,
  Automation: <><circle cx="10" cy="10" r="2.6" /><path d="M10 2.5v2.4M10 15.1v2.4M2.5 10h2.4M15.1 10h2.4M4.7 4.7l1.7 1.7M13.6 13.6l1.7 1.7M15.3 4.7l-1.7 1.7M6.4 13.6l-1.7 1.7" /></>,
  "My Status": <><circle cx="10" cy="7" r="3.2" /><path d="M3.5 17c.8-3.3 3.3-5 6.5-5s5.7 1.7 6.5 5" /></>,
  Playground: <path d="M10 2l1.8 5.2L17 9l-5.2 1.8L10 16l-1.8-5.2L3 9l5.2-1.8z" />,
  "Executive Pulse": <><path d="M3 14a7 7 0 1114 0" /><path d="M10 14l3.6-5" /></>,
  Connections: <path d="M7 3v4M13 3v4M5 7h10v3a5 5 0 01-10 0zM10 15v3" />,
  Close: <path d="M5 5l10 10M15 5L5 15" />,
  Theme: <><path d="M3 4h6.5l7.5 7.5-5.5 5.5L4 9.500z" /><circle cx="7" cy="7.500" r="1.100" fill="currentColor" /></>,
  Epic: <><path d="M10 2.5l7 3.8-7 3.8-7-3.8z" /><path d="M3 10.5l7 3.8 7-3.8M3 14l7 3.8 7-3.8" /></>,
  "Release Doc": <><path d="M5 2.5h6.500L15 6v11.500H5z" /><path d="M11 2.500V6h4M7.500 10h5M7.500 13h5" /></>,
  Penpot: <><path d="M3.500 16.500l.8-3.600L13 4.200a1.700 1.700 0 012.400 0l.4.4a1.700 1.700 0 010 2.400l-8.700 8.700z" /><path d="M11.500 5.800l2.700 2.700" /></>,
  Spec: <><path d="M4 4.500h12M4 8.500h12M4 12.500h7" /><path d="M13 14.500l1.500 1.500 3-3.200" /></>,
  Design: <><path d="M10 2.500l7 3.800-7 3.800-7-3.800z" /><path d="M3 10.500l7 3.800 7-3.800M3 14l7 3.800 7-3.800" /></>,
  Flow: <><rect x="2.500" y="3" width="5" height="4" rx="1" /><rect x="12.500" y="13" width="5" height="4" rx="1" /><path d="M7.500 5h3a2 2 0 012 2v6" /></>,
  "Test Plan": <><circle cx="10" cy="10" r="7" /><path d="M6.500 10.200l2.400 2.400 4.600-4.800" /></>,
  Teams: <><circle cx="7" cy="7" r="2.8" /><path d="M2 16c.5-2.6 2.4-4 5-4s4.5 1.4 5 4" /><circle cx="14" cy="8" r="2.3" /><path d="M13 12.3c2.6-.2 4.4 1 5 3.7" /></>,
  Run: <path d="M6 3.5l10 6.5-10 6.5z" />,
  Configure: <path d="M3 5.5h8M15 5.5h2M3 14.5h2M9 14.5h8M13 3.5v4M7 12.5v4" />,
  "Data sources": <><ellipse cx="10" cy="5" rx="6" ry="2.5" /><path d="M4 5v10c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5V5M4 10c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5" /></>,
};

export function Icon({ name, size = 20 }: { name: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: "none" }}>
      {PATHS[name]}
    </svg>
  );
}
