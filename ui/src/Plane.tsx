/** Links into Plane. Every theme, initiative, epic and ticket KPulse shows links to its Plane item; an item Plane doesn't
 *  know (no match found by the last sync) is shown as plain text, never as a dead link. */
import { useEffect, useState } from "react";
import { get } from "./api";

export const planUrl = (plane: string, key: string) => `${plane}/browse/${key}/`;

let cached: Promise<string> | null = null;
/** Plane's address for pages whose own data doesn't carry it (cached for the session). */
export function usePlane(): string {
  const [url, setUrl] = useState("");
  useEffect(() => {
    cached ??= get<{ url: string }>("/api/plane").then((r) => r.url);
    cached.then(setUrl).catch(() => { cached = null; });
  }, []);
  return url;
}

/** A ticket key that opens the ticket in Plane (plain bold text until Plane's address is known). */
export function TicketKey({ k, plane, arrow = true }: { k: string; plane: string; arrow?: boolean }) {
  return plane ? <a href={planUrl(plane, k)} target="_blank" rel="noopener noreferrer" title={`Open ${k} in Plane`}><b>{k}{arrow ? " ↗" : ""}</b></a> : <b>{k}</b>;
}

/** Turns ticket keys written in free text (CORE-41) into links; returns React nodes. */
export function linkify(text: string, plane: string): React.ReactNode[] {
  if (!plane) return [text];
  return text.split(/\b([A-Z]{2,8}-\d+)\b/).map((part, i) =>
    i % 2 ? <a key={i} href={planUrl(plane, part)} target="_blank" rel="noopener noreferrer">{part}</a> : part);
}
