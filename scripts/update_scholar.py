#!/usr/bin/env python3
"""Refresh the publication list and citation metrics on the website.

Data flow
  1. Read data/scholar.json (the curated list; this file is the source of truth).
  2. Fetch the Google Scholar profile:
       - through SerpApi when the SERPAPI_KEY secret is set (reliable), or
       - directly from scholar.google.com (Google often blocks cloud servers).
     If Scholar cannot be reached, OpenAlex (by ORCID) is used only to spot
     new papers; citation numbers are then left unchanged.
  3. Update citation counts, total citations and h-index; add any new paper,
     filling DOI, journal and full author list from Crossref when possible.
  4. Re-render the marked regions of index.html and save data/scholar.json.

Run locally with:  python scripts/update_scholar.py [--offline]
"""
from __future__ import annotations

import datetime as dt
import difflib
import html
import json
import os
import re
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data" / "scholar.json"
INDEX = ROOT / "index.html"
UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/124.0 Safari/537.36")


def log(msg: str) -> None:
    print(msg, flush=True)


def warn(msg: str) -> None:
    # GitHub Actions turns this into a visible annotation on the run.
    print(f"::warning::{msg}", flush=True)


# ---------------------------------------------------------------- matching
def norm(title: str) -> str:
    title = html.unescape(title).lower()
    title = re.sub(r"[‐-―−-]", " ", title)
    return re.sub(r"[^a-z0-9]+", " ", title).strip()


def same_title(a: str, b: str) -> bool:
    na, nb = norm(a), norm(b)
    if not na or not nb:
        return False
    if na == nb:
        return True
    return difflib.SequenceMatcher(None, na, nb).ratio() >= 0.93


def find(pubs: list[dict], title: str) -> dict | None:
    for p in pubs:
        if same_title(p["title"], title) or any(same_title(t, title) for t in p.get("aliases", [])):
            return p
    return None


# ---------------------------------------------------------------- sources
def http_get(url: str, params: dict | None = None, timeout: int = 30):
    import requests  # imported here so --offline works without it
    return requests.get(url, params=params, timeout=timeout,
                        headers={"User-Agent": UA, "Accept-Language": "en-US,en;q=0.9"})


def from_serpapi(scholar_id: str, key: str) -> dict | None:
    try:
        r = http_get("https://serpapi.com/search.json", {
            "engine": "google_scholar_author", "author_id": scholar_id,
            "hl": "en", "num": 100, "sort": "pubdate", "api_key": key})
        r.raise_for_status()
        j = r.json()
    except Exception as e:  # noqa: BLE001
        warn(f"SerpApi request failed: {e}")
        return None
    if j.get("error"):
        warn(f"SerpApi error: {j['error']}")
        return None
    table = {list(row)[0]: list(row.values())[0] for row in j.get("cited_by", {}).get("table", [])}
    metrics = {
        "citations": table.get("citations", {}).get("all"),
        "h_index": table.get("h_index", {}).get("all"),
        "i10_index": table.get("i10_index", {}).get("all"),
    }
    rows = []
    for a in j.get("articles", []):
        rows.append({
            "title": a.get("title", ""),
            "authors": a.get("authors", ""),
            "venue": a.get("publication", ""),
            "year": str(a.get("year") or ""),
            "citations": (a.get("cited_by") or {}).get("value") or 0,
            "link": a.get("link", ""),
        })
    return {"source": "Google Scholar (SerpApi)", "metrics": metrics, "rows": rows}


def from_scholar(scholar_id: str) -> dict | None:
    from bs4 import BeautifulSoup
    url = "https://scholar.google.com/citations"
    params = {"user": scholar_id, "hl": "en", "cstart": 0, "pagesize": 100, "sortby": "pubdate"}
    for attempt in range(3):
        try:
            r = http_get(url, params)
        except Exception as e:  # noqa: BLE001
            warn(f"Scholar request failed: {e}")
            r = None
        if r is not None and r.status_code == 200 and "gsc_a_tr" in r.text:
            break
        log(f"Scholar attempt {attempt + 1}: blocked or unexpected page "
            f"(HTTP {getattr(r, 'status_code', '-')}); waiting before retry")
        time.sleep(20 * (attempt + 1))
    else:
        warn("Google Scholar blocked the request from GitHub's servers. "
             "Add a SERPAPI_KEY secret for reliable updates.")
        return None

    soup = BeautifulSoup(r.text, "html.parser")
    cells = [td.get_text(strip=True) for td in soup.select("#gsc_rsb_st td.gsc_rsb_std")]

    def num(i):
        try:
            return int(cells[i])
        except (IndexError, ValueError):
            return None

    metrics = {"citations": num(0), "h_index": num(2), "i10_index": num(4)}
    rows = []
    for tr in soup.select("tr.gsc_a_tr"):
        a = tr.select_one("a.gsc_a_at")
        grays = tr.select("div.gs_gray")
        cite = tr.select_one("a.gsc_a_ac")
        year = tr.select_one("span.gsc_a_h")
        venue = grays[1].get_text(" ", strip=True) if len(grays) > 1 else ""
        rows.append({
            "title": a.get_text(strip=True) if a else "",
            "authors": grays[0].get_text(strip=True) if grays else "",
            "venue": re.sub(r",\s*\d{4}$", "", venue),
            "year": year.get_text(strip=True) if year else "",
            "citations": int(cite.get_text(strip=True)) if cite and cite.get_text(strip=True).isdigit() else 0,
            "link": ("https://scholar.google.com" + a["href"]) if a and a.get("href") else "",
        })
    return {"source": "Google Scholar", "metrics": metrics, "rows": rows}


def from_openalex(orcid: str) -> dict | None:
    try:
        r = http_get("https://api.openalex.org/works",
                     {"filter": f"author.orcid:{orcid}", "per-page": 100})
        r.raise_for_status()
        results = r.json().get("results", [])
    except Exception as e:  # noqa: BLE001
        warn(f"OpenAlex request failed: {e}")
        return None
    rows = []
    for w in results:
        rows.append({
            "title": w.get("title") or "",
            "authors": ", ".join(a["author"]["display_name"] for a in w.get("authorships", [])),
            "venue": ((w.get("primary_location") or {}).get("source") or {}).get("display_name") or "",
            "year": str(w.get("publication_year") or ""),
            "citations": None,  # not Scholar counts; leave existing numbers alone
            "doi": (w.get("doi") or "").replace("https://doi.org/", ""),
            "link": w.get("doi") or "",
        })
    return {"source": "OpenAlex (new papers only)", "metrics": None, "rows": rows}


def crossref(title: str) -> dict | None:
    """Look a new paper up on Crossref to get its DOI, journal and full authors."""
    try:
        r = http_get("https://api.crossref.org/works",
                     {"query.bibliographic": title, "rows": 3})
        r.raise_for_status()
        items = r.json()["message"]["items"]
    except Exception as e:  # noqa: BLE001
        warn(f"Crossref lookup failed for '{title[:60]}…': {e}")
        return None
    for it in items:
        if it.get("title") and same_title(it["title"][0], title):
            return it
    return None


def initials(given: str, family: str) -> str:
    parts = [p for p in re.split(r"[\s.\-]+", given or "") if p]
    return (" ".join(p[0].upper() + "." for p in parts) + " " + family).strip()


def new_entry(row: dict) -> dict:
    entry = {
        "title": row["title"],
        "authors": [a.strip() for a in row.get("authors", "").split(",") if a.strip() and a.strip() != "..."],
        "journal": row.get("venue", ""),
        "details": "",
        "date": f"{row['year']}-12-31" if row.get("year") else dt.date.today().isoformat(),
        "type": "journal",
        "citations": row.get("citations") or 0,
        "auto": True,
    }
    if row.get("doi"):
        entry["doi"] = row["doi"]
    elif row.get("link"):
        entry["url"] = row["link"]
    cr = crossref(row["title"])
    if cr:
        entry["doi"] = cr.get("DOI", entry.get("doi"))
        entry.pop("url", None) if entry.get("doi") else None
        if cr.get("container-title"):
            entry["journal"] = cr["container-title"][0]
        vol, iss, page = cr.get("volume"), cr.get("issue"), cr.get("page")
        bits = (vol or "") + (f"({iss})" if iss else "")
        entry["details"] = ", ".join(b for b in [bits, (page or "").replace("-", "–")] if b)
        if cr.get("author"):
            entry["authors"] = [initials(a.get("given", ""), a.get("family", "")) for a in cr["author"]]
        parts = (cr.get("published") or cr.get("issued") or {}).get("date-parts", [[None]])[0]
        if parts and parts[0]:
            entry["date"] = "-".join(f"{int(x):02d}" for x in (parts + [1, 1])[:3])
        if cr.get("type") == "posted-content":
            entry["type"] = "preprint"
    elif re.search(r"preprint|arxiv|research square|ssrn|biorxiv|medrxiv", row.get("venue", ""), re.I) or not row.get("venue"):
        entry["type"] = "preprint" if row.get("venue") else "other"
    return entry


# ---------------------------------------------------------------- rendering
def esc(s: str) -> str:
    return html.escape(s or "", quote=True)


def authors_html(authors: list[str], variants: list[str]) -> str:
    out = []
    for a in authors:
        if any(v.lower() in a.lower() for v in variants):
            out.append(f"<b>{esc(a)}</b>")
        else:
            out.append(esc(a))
    return ", ".join(out)


def render_pubs(pubs: list[dict], variants: list[str]) -> str:
    lines = []
    n = len(pubs)
    for i, p in enumerate(pubs):
        href = f"https://doi.org/{p['doi']}" if p.get("doi") else (p.get("url") or "")
        title = esc(p["title"])
        title_html = f'<a href="{esc(href)}" target="_blank" rel="noopener">{title}</a>' if href else title
        venue = f"<i>{esc(p.get('journal', ''))}</i>"
        if p.get("details"):
            venue += f" {esc(p['details'])}"
        if p.get("doi"):
            venue += (f' <a class="doi" href="https://doi.org/{esc(p["doi"])}" target="_blank" '
                      f'rel="noopener">doi:{esc(p["doi"])}</a>')
        if p.get("citations"):
            venue += f' <span class="cite">Cited by {int(p["citations"])}</span>'
        lines.append(
            f'        <li class="pub"><span class="ref">[{n - i}]</span><span class="yr">{esc(p["date"][:4])}</span><div>\n'
            f'          <h3>{title_html}</h3>\n'
            f'          <p class="auth">{authors_html(p.get("authors", []), variants)}</p>\n'
            f'          <p class="venue">{venue}</p></div></li>')
    return "\n".join(lines)


def replace_region(text: str, name: str, content: str) -> str:
    pattern = re.compile(rf"(<!-- scholar:{name} -->)(.*?)(<!-- /scholar:{name} -->)", re.S)
    if not pattern.search(text):
        warn(f"Marker scholar:{name} not found in index.html; skipped")
        return text
    return pattern.sub(lambda m: m.group(1) + content + m.group(3), text, count=1)


def render_index(data: dict) -> bool:
    pubs = data["publications"]
    variants = data["profile"]["name_variants"]
    m = data["metrics"]
    asof = dt.date.fromisoformat(data["updated"]).strftime("%B %Y")
    journals = sum(1 for p in pubs if p.get("type") == "journal")
    text = INDEX.read_text(encoding="utf-8")
    new = replace_region(text, "pubs", "\n" + render_pubs(pubs, variants) + "\n        ")
    new = replace_region(new, "asof", asof)
    new = replace_region(new, "papers", str(journals))
    new = replace_region(new, "citations", str(m.get("citations") or 0))
    new = replace_region(new, "hindex", str(m.get("h_index") or 0))
    if new != text:
        INDEX.write_text(new, encoding="utf-8")
        return True
    return False


# ---------------------------------------------------------------- main
def main() -> int:
    offline = "--offline" in sys.argv
    data = json.loads(DATA.read_text(encoding="utf-8"))
    prof = data["profile"]
    pubs = data["publications"]
    changed = False

    fetched = None
    if not offline:
        key = os.environ.get("SERPAPI_KEY", "").strip()
        if key:
            fetched = from_serpapi(prof["scholar_id"], key)
        if fetched is None:
            fetched = from_scholar(prof["scholar_id"])
        if fetched is None:
            fetched = from_openalex(prof["orcid"])

    if fetched:
        log(f"Source: {fetched['source']}  ({len(fetched['rows'])} items)")
        hidden = data.get("hidden_titles", [])
        for row in fetched["rows"]:
            if not row["title"] or any(same_title(h, row["title"]) for h in hidden):
                continue
            p = find(pubs, row["title"])
            if p is None:
                p = new_entry(row)
                pubs.append(p)
                changed = True
                log(f"  + new paper: {row['title']}")
            elif row.get("citations") is not None and row["citations"] != p.get("citations"):
                log(f"  ~ citations {p.get('citations')} -> {row['citations']}: {p['title'][:70]}")
                p["citations"] = row["citations"]
                changed = True
        if fetched.get("metrics") and fetched["metrics"].get("citations") is not None:
            mm = {k: v for k, v in fetched["metrics"].items() if v is not None}
            if mm != {k: data["metrics"].get(k) for k in mm}:
                log(f"  ~ metrics {data['metrics']} -> {mm}")
                data["metrics"].update(mm)
                changed = True
        if fetched["source"].startswith("Google Scholar"):
            data["source"] = fetched["source"]
            if changed or data.get("updated", "")[:7] != dt.date.today().isoformat()[:7]:
                data["updated"] = dt.date.today().isoformat()
                changed = True
    else:
        warn("No source could be reached; the site was left unchanged.")

    pubs.sort(key=lambda p: p.get("date", ""), reverse=True)
    if changed:
        DATA.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    rendered = render_index(data)
    log("index.html updated" if rendered else "index.html already up to date")
    return 0


if __name__ == "__main__":
    sys.exit(main())
