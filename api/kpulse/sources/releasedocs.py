"""Release docs in the wiki (Outline): each initiative's links (Spec, Design doc, Penpot...) live in the table at the top of its release doc.
The wiki calls these pages "Release Playbook". Two ways to know which doc is an initiative's, the first one winning: a link titled "Release Doc" on the initiative in Plane, or the doc's own
first line, "Plane card: PLAN-130"."""
import re

from sqlalchemy import delete
from sqlalchemy.orm import Session

from kpulse.config import settings
from kpulse.connectors import connect
from kpulse.db import Record, upsert
from kpulse.sources import Source, plane, register

CARD = re.compile(r"Plane card:\s*\[?(PLAN-\d+)")
ROW = re.compile(r"^\|\s*\*\*(.+?)\*\*\s*\|(.*)\|\s*$", re.M)
LINK = re.compile(r"\]\((https?://[^)\s]+)")
LABEL = {"spec": "Spec", "design doc": "Design", "design": "Design", "penpot": "Penpot", "flow": "Flow", "test plan": "Test Plan"}  # a row's name -> a button


def links_of(doc: dict) -> dict:
    """The buttons a release doc gives: itself, and the rows of its table that hold a web link."""
    links = {"Release Doc": settings.outline_url.rstrip("/") + doc["url"]}
    for name, cell in ROW.findall(doc.get("text") or ""):
        label, url = LABEL.get(name.strip().lower()), LINK.search(cell)
        if label and url:  # "not used for this one" and an empty cell give no button
            links.setdefault(label, url[1])
    return links


SEQUENCE = re.compile(r"^```mermaid\w*[ \t]*\n(\s*sequenceDiagram.*?)^```", re.M | re.S)


def flow_in(doc: dict) -> str | None:
    """The first sequence diagram in a design doc, as Mermaid text: the initiative's flow."""
    m = SEQUENCE.search(doc.get("text") or "")
    return m[1].strip() if m else None


def links_in(doc: dict) -> dict | None:
    """{plan_key, links} from a release doc that names its initiative ("Plane card: PLAN-130"), or None."""
    card = CARD.search(doc.get("text") or "")
    return {"plan_key": card[1], "links": links_of(doc)} if card else None


def doc_id(url: str) -> str | None:
    """The wiki id in a link to one of its pages (.../doc/<title>-<id>); the wiki takes this as is."""
    m = re.match(r"^" + re.escape(settings.outline_url.rstrip("/")) + r"/doc/([\w-]+)/?(?:[?#].*)?$", url or "")
    return m[1] if m else None


def fetch(session: Session) -> int:
    if not settings.outline_token:
        raise RuntimeError("no wiki token (set KPULSE_OUTLINE_TOKEN)")
    found: dict[str, dict] = {}
    with connect("outline", {"Authorization": f"Bearer {settings.outline_token}"}) as c:
        # the wiki's API takes POSTs; a title search for "Release" lists the Release Playbooks (any "Release..." page without a Plane card is skipped)
        offset = 0
        while True:
            r = c.post(f"{settings.outline_url}/api/documents.search_titles", json={"query": "Release", "limit": 100, "offset": offset}).raise_for_status().json()
            for doc in r["data"]:
                got = links_in(doc)
                if got:
                    found[got["plan_key"]] = got
            if len(r["data"]) < 100:
                break
            offset += 100
        # the explicit link wins: the initiative in Plane points at its release doc (skipped without a Plane key)
        for pc in [plane.client()] if settings.plane_api_key else []:
            projects = plane.get_all(pc, "/projects/")
            pid = next((p["id"] for p in projects if p["identifier"] == "PLAN"), None)
            for item in plane.plan_items(pc, projects) if pid else []:
                if not (item.get("external_id") or "").startswith("kr:"):
                    continue
                for ln in plane.get_all(pc, f"/projects/{pid}/issues/{item['id']}/links/"):
                    ref = doc_id(ln.get("url")) if (ln.get("title") or "").strip().lower().startswith(("release doc", "release playbook")) else None
                    r = c.post(f"{settings.outline_url}/api/documents.info", json={"id": ref}) if ref else None
                    if r is not None and r.status_code == 200:  # a link that leads nowhere is ignored: the doc's own line may still match
                        found[f"PLAN-{item['sequence_id']}"] = {"plan_key": f"PLAN-{item['sequence_id']}", "links": links_of(r.json()["data"])}
                        break
        for v in found.values():  # the Flow button: the sequence diagram of the design doc the release doc links to
            ref = doc_id(v["links"].get("Design"))
            r = c.post(f"{settings.outline_url}/api/documents.info", json={"id": ref}) if ref else None
            if r is not None and r.status_code == 200 and (flow := flow_in(r.json()["data"])):
                v["flow"] = flow
    for k, v in found.items():
        upsert(session, "outline", "release", k, v)
    session.execute(delete(Record).where(Record.source == "outline", Record.kind == "release", Record.key.notin_(set(found))))
    session.info["log"] = f"Wiki: {len(found)} release docs"
    return len(found)


register(Source("releasedocs", "Release docs (links)", "Wiki", 30, fetch))
