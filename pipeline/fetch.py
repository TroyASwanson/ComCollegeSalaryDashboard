"""Download public source files into data/raw/ and log each one.

Every file is saved with the URL it came from, the date it was downloaded and
its SHA-256 in data/raw/manifest.csv, so a figure can always be traced back to
the exact file it was built from.

Sources:
  * ICCB Annual Salary Report PDFs (one per fiscal year)
  * ICCB Data Book Sections II and IV Excel tables (current edition)
  * BLS CPI-U monthly series (Chicago, Midwest, U.S. city average)

The ICCB per-employee salary files contain names. They are NOT fetched here;
see pipeline/portal.py, which aggregates them in memory and never writes
named rows to disk.

Usage:
    python pipeline/fetch.py [--only salary|databook|cpi] [--force]
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import hashlib
import io
import json
import re
import sys
import time
import urllib.parse
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
MANIFEST = RAW / "manifest.csv"
UA = "ComCollegeSalaryDashboard/0.1 (+https://github.com/troyaswanson/comcollegesalarydashboard)"
ICCB = "https://www.iccb.org"

# Fiscal years of Salary Reports to collect.
SALARY_YEARS = range(2016, 2027)

# Known Salary Report locations. ICCB has moved files between URL patterns,
# so for years not listed we try the patterns in candidate_salary_urls().
KNOWN_SALARY_URLS = {
    2026: f"{ICCB}/wp-content/uploads/2026/06/salaryrpt26.pdf",
    2025: f"{ICCB}/wp-content/uploads/2025/05/salaryrpt25.pdf",
    2024: f"{ICCB}/wp-content/pdfs/reports/salaryrpt24.pdf",
}

DATABOOK_PAGES = {
    "II": f"{ICCB}/divisions/research-and-analytics/2026-data-book/2026-data-book-section-ii-faculty-and-staff-data/",
    "IV": f"{ICCB}/divisions/research-and-analytics/2026-data-book/section-iv-financial-data-2026/",
}

CPI_SERIES = {
    "CUURS23ASA0": "Chicago-Naperville-Elgin, IL-IN-WI",
    "CUUR0200SA0": "Midwest region",
    "CUUR0000SA0": "U.S. city average",
}

session = requests.Session()
session.headers["User-Agent"] = UA


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def load_manifest() -> dict[str, dict]:
    if not MANIFEST.exists():
        return {}
    with MANIFEST.open(newline="") as f:
        return {row["path"]: row for row in csv.DictReader(f)}


def save_manifest(rows: dict[str, dict]) -> None:
    fields = ["path", "source", "url", "downloaded", "bytes", "sha256"]
    MANIFEST.parent.mkdir(parents=True, exist_ok=True)
    with MANIFEST.open("w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=fields)
        w.writeheader()
        for key in sorted(rows):
            w.writerow({k: rows[key].get(k, "") for k in fields})


def get(url: str, **kw) -> requests.Response | None:
    for attempt in range(3):
        try:
            r = session.get(url, timeout=60, **kw)
        except requests.RequestException as e:
            print(f"  ! {url}: {e}", file=sys.stderr)
            time.sleep(2 * (attempt + 1))
            continue
        if r.status_code == 200:
            return r
        if r.status_code in (403, 404, 410):
            return None
        time.sleep(2 * (attempt + 1))
    return None


def store(manifest, rel: str, source: str, url: str, data: bytes) -> None:
    path = RAW / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    manifest[rel] = {
        "path": rel,
        "source": source,
        "url": url,
        "downloaded": dt.date.today().isoformat(),
        "bytes": str(len(data)),
        "sha256": sha256(data),
    }
    print(f"  saved {rel} ({len(data):,} bytes)")


def safe_name(name: str) -> str:
    """'Table IV-1 – Annual FTE….xlsx' -> 'table-iv-1-annual-fte….xlsx'."""
    stem, dot, ext = name.rpartition(".")
    stem = re.sub(r"[^a-z0-9]+", "-", stem.lower()).strip("-")
    return f"{stem[:80].rstrip('-')}.{ext.lower()}"


def candidate_salary_urls(fy: int) -> list[str]:
    yy = f"{fy % 100:02d}"
    urls = [
        f"{ICCB}/wp-content/pdfs/reports/salaryrpt{yy}.pdf",
        f"{ICCB}/wp-content/pdfs/reports/SalaryRpt{yy}.pdf",
        f"{ICCB}/pdf/reports/salaryrpt{yy}.pdf",
    ]
    for year in (fy, fy - 1):
        for month in range(1, 13):
            urls.append(f"{ICCB}/wp-content/uploads/{year}/{month:02d}/salaryrpt{yy}.pdf")
    return urls


def wayback(url: str) -> str:
    return f"https://web.archive.org/web/2026id_/{url}"


def fetch_salary_reports(manifest, force: bool) -> None:
    print("ICCB Salary Reports")
    for fy in SALARY_YEARS:
        rel = f"iccb/salary-report/salaryrpt{fy % 100:02d}.pdf"
        if rel in manifest and (RAW / rel).exists() and not force:
            continue
        urls = [KNOWN_SALARY_URLS[fy]] if fy in KNOWN_SALARY_URLS else []
        urls += [u for u in candidate_salary_urls(fy) if u not in urls]
        found = False
        for url in urls:
            r = get(url)
            if r is not None and r.content[:4] == b"%PDF":
                store(manifest, rel, "ICCB Annual Salary Report", url, r.content)
                found = True
                break
        if not found:
            # Fall back to the Internet Archive copy of the most likely URL.
            for url in urls[:2]:
                r = get(wayback(url))
                if r is not None and r.content[:4] == b"%PDF":
                    store(manifest, rel, "ICCB Annual Salary Report (Internet Archive copy)", wayback(url), r.content)
                    found = True
                    break
        if not found:
            print(f"  ! FY{fy}: no Salary Report found", file=sys.stderr)


def fetch_databook(manifest, force: bool) -> None:
    print("ICCB Data Book")
    for section, page in DATABOOK_PAGES.items():
        r = get(page)
        if r is None:
            print(f"  ! could not open Section {section} page", file=sys.stderr)
            continue
        store(manifest, f"iccb/databook/2026/section-{section}.html", f"ICCB Data Book Section {section} index page", page, r.content)
        links = sorted(set(re.findall(r'href="([^"]+\.xlsx?)"', r.text, flags=re.I)))
        for href in links:
            url = urllib.parse.urljoin(page, href)
            name = safe_name(Path(urllib.parse.unquote(urllib.parse.urlparse(url).path)).name)
            rel = f"iccb/databook/2026/{name}"
            if rel in manifest and (RAW / rel).exists() and not force:
                continue
            f = get(url)
            if f is not None:
                store(manifest, rel, f"ICCB Data Book 2026, Section {section}", url, f.content)


def fetch_cpi(manifest, force: bool) -> None:
    """BLS public API v2 without a key allows 10 years per request."""
    print("BLS CPI-U")
    this_year = dt.date.today().year
    spans = [(2014, 2023), (2024, this_year)]  # from 2014 so FY2015 (Jul 2014-Jun 2015) can be adjusted
    out: dict[str, list] = {s: [] for s in CPI_SERIES}
    for start, end in spans:
        body = {"seriesid": list(CPI_SERIES), "startyear": str(start), "endyear": str(end)}
        r = session.post("https://api.bls.gov/publicAPI/v2/timeseries/data/", json=body, timeout=60)
        r.raise_for_status()
        payload = r.json()
        if payload.get("status") != "REQUEST_SUCCEEDED":
            raise SystemExit(f"BLS API error: {payload.get('message')}")
        for series in payload["Results"]["series"]:
            out[series["seriesID"]].extend(series["data"])
    rows = []
    for sid, data in out.items():
        for d in data:
            if not d["period"].startswith("M") or d["period"] == "M13":
                continue
            rows.append((sid, int(d["year"]), int(d["period"][1:]), d["value"]))
    rows.sort()
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\n")
    w.writerow(["series_id", "area", "year", "month", "value"])
    w.writerows((sid, CPI_SERIES[sid], y, m, v) for sid, y, m, v in rows)
    text = buf.getvalue()
    store(manifest, "bls/cpi-u-monthly.csv", "BLS CPI-U, all items, not seasonally adjusted (public API v2)",
          "https://api.bls.gov/publicAPI/v2/timeseries/data/", text.encode())


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", choices=["salary", "databook", "cpi"])
    ap.add_argument("--force", action="store_true")
    args = ap.parse_args()
    manifest = load_manifest()
    try:
        if args.only in (None, "salary"):
            fetch_salary_reports(manifest, args.force)
        if args.only in (None, "databook"):
            fetch_databook(manifest, args.force)
        if args.only in (None, "cpi"):
            fetch_cpi(manifest, args.force)
    finally:
        save_manifest(manifest)


if __name__ == "__main__":
    main()
