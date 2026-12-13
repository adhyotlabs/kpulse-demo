"""One shared client per tool. Every data source that reads Gitea (or Plane, Mattermost) goes through the same
client, so connections are reused and a call that several jobs make (the repo list, a workflow's runs) is made
once per sync cycle. The cache is dropped at the start of each cycle and before "Run now", so data is never stale."""
import time

import httpx

_clients: dict[tuple, "Connector"] = {}


class Connector(httpx.Client):
    def __init__(self, **kw):
        super().__init__(**kw)
        self.cache: dict[tuple, httpx.Response] = {}

    def get(self, url, **kw):
        key = (str(url), tuple(sorted((kw.get("params") or {}).items())))
        if key not in self.cache:
            r = self._get_retrying(url, **kw)
            for _ in range(3):  # Plane allows about 60 calls a minute per key: wait as told, then ask again
                if r.status_code != 429:
                    break
                time.sleep(min(int(r.headers.get("retry-after", 10)), 60))
                r = super().get(url, **kw)
            if r.status_code >= 400:
                return r  # errors are never remembered
            self.cache[key] = r
        return self.cache[key]

    def _get_retrying(self, url, **kw):
        """A tool that drops a connection or answers 5xx for a moment (Plane does) gets two more tries before the sync fails."""
        for attempt in range(3):
            try:
                r = super().get(url, **kw)
            except (httpx.TransportError, httpx.RemoteProtocolError):
                if attempt == 2:
                    raise
                time.sleep(2 * (attempt + 1))
                continue
            if r.status_code in (500, 502, 503, 504) and attempt < 2:
                time.sleep(2 * (attempt + 1))
                continue
            return r
        return r

    def __enter__(self):  # shared: every source does `with connect(...)`, many times over, and nobody closes it
        return self

    def __exit__(self, *a):
        pass


def connect(tool: str, headers: dict | None = None, **kw) -> Connector:
    key = (tool, tuple(sorted((headers or {}).items())), tuple(sorted(kw.items())))
    if key not in _clients:
        _clients[key] = Connector(headers=headers, timeout=30, **kw)
    return _clients[key]


def new_cycle() -> None:
    for c in _clients.values():
        c.cache.clear()
