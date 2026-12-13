import { DEV, signIn, users } from "./auth";

export class ApiError extends Error {
  constructor(public status: number, public body: any) { super(`HTTP ${status}`); }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (!DEV) {
    const u = await users.getUser();
    headers.Authorization = `Bearer ${u && !u.expired ? u.access_token : await signIn()}`;
  }
  const r = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  if (r.status === 401 && !DEV) {
    await users.removeUser();
    await signIn();
  }
  const data = r.headers.get("content-type")?.includes("json") ? await r.json() : null;
  if (!r.ok) throw new ApiError(r.status, data);
  return data as T;
}

export const get = <T,>(path: string) => call<T>("GET", path);
export const post = <T,>(path: string, body?: unknown) => call<T>("POST", path, body ?? {});
export const patch = <T,>(path: string, body: unknown) => call<T>("PATCH", path, body);
export const del = (path: string) => call<null>("DELETE", path);
export const put = <T,>(path: string, body: unknown) => call<T>("PUT", path, body);
