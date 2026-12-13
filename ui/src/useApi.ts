import { useCallback, useEffect, useState } from "react";
import { get } from "./api";

/** GET a path; returns { data, error, reload }. */
export function useApi<T = any>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    if (!path) return;
    get<T>(path).then((d) => { setData(d); setError(null); }).catch((e) => setError(String(e?.message ?? e)));
  }, [path]);
  useEffect(load, [load]);
  return { data, error, reload: load };
}
