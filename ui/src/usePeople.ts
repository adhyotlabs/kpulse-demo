import { useApi } from "./useApi";

export type Person = { username: string; name: string; title?: string; team?: string; manager?: string; company?: string; joined?: string };

/** username -> display name, from People; falls back to the username. */
export function usePeople() {
  const { data } = useApi<Person[]>("/api/people");
  const by = new Map((data ?? []).map((p) => [p.username, p]));
  return { people: data ?? [], name: (u?: string | null) => (u ? by.get(u)?.name ?? u : "—"), get: (u: string) => by.get(u) };
}
