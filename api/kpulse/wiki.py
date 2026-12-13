"""The wiki pages KBot may read: published pages of collections every staff member can read, never Kpal's.
What is readable is decided here, not by what the wiki token can see."""
import re
import time
from typing import NamedTuple

from kpulse.config import settings
from kpulse.connectors import connect

NEVER = {"Kpal"}  # People's joiner templates: People and managers only
TTL = 300
COMMON = {"how", "the", "can", "what", "get", "for", "does", "with", "and", "you", "are", "our", "where", "who", "when", "why"}
_cache: tuple[float, list["Page"]] | None = None


class Page(NamedTuple):
    id: str
    title: str
    text: str
    url: str
    collection: str


def forget() -> None:
    global _cache
    _cache = None


def pages() -> list[Page]:
    # ponytail: every page held in memory and word-scored; use Outline search if the wiki outgrows a few hundred pages
    global _cache
    if _cache and time.monotonic() - _cache[0] < TTL:
        return _cache[1]
    if not settings.outline_token:
        raise RuntimeError("no wiki token (set KPULSE_OUTLINE_TOKEN)")
    base, out = settings.outline_url.rstrip("/"), []
    with connect("outline", {"Authorization": f"Bearer {settings.outline_token}"}) as c:
        def post(path, **body):
            return c.post(f"{base}/api/{path}", json=body).raise_for_status().json()["data"]

        for col in post("collections.list", limit=100):
            if col.get("permission") not in ("read", "read_write") or col.get("archivedAt") or col["name"] in NEVER:
                continue
            offset = 0
            while True:
                batch = post("documents.list", collectionId=col["id"], limit=100, offset=offset)
                out += [Page(d["id"], d["title"], d.get("text") or "", base + d["url"], col["name"])
                        for d in batch if d.get("publishedAt") and not d.get("archivedAt")]
                if len(batch) < 100:
                    break
                offset += 100
    _cache = (time.monotonic(), out)
    return out


def words(text: str) -> set[str]:
    return {w for w in re.findall(r"[a-z0-9]+", text.lower()) if len(w) >= 3 and w not in COMMON}


def search(pages: list[Page], query: str, collection: str | None = None, limit: int = 5) -> list[Page]:
    q = words(query)
    scored = [(3 * len(q & words(p.title)) + len(q & words(p.text)), p) for p in pages if collection in (None, p.collection)]
    return [p for score, p in sorted(scored, key=lambda s: -s[0]) if score][:limit]
