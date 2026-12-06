"""Build processed data, validate it, and write the site's data file.

Steps:
  1. Extract the ICCB Salary Report tables (extract_salary_report.py).
  2. Average BLS CPI-U to fiscal years (July-June).
  3. Validate: every district present, and our recomputed statewide averages
     match the averages ICCB printed on the same tables.
  4. Write data/processed/*.csv, data/processed/validation-report.md and
     site/data/dashboard.json.

Exits non-zero if a hard validation check fails, so a bad extraction never
reaches the site.

Usage:
    python pipeline/build.py
"""
from __future__ import annotations

import csv
import datetime as dt
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import extract_salary_report  # noqa: E402
from metrics import METRICS, MEASURE_TABLE_KEYS  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
REF = ROOT / "data" / "reference"
OUT = ROOT / "data" / "processed"
SITE_DATA = ROOT / "site" / "data"

BASE_FY = 2019
CPI_AREAS = {
    "chicago": ("CUURS23ASA0", "Chicago-Naperville-Elgin, IL-IN-WI"),
    "midwest": ("CUUR0200SA0", "Midwest region"),
    "national": ("CUUR0000SA0", "U.S. city average"),
}
REGION_NAMES = {"cook": "Cook County", "collar": "collar counties (DuPage, Kane, Lake, McHenry, Will)", "downstate": "downstate"}
COUNT_MEASURES = {"ft_avg_9mo": "ft_count_9mo", "admin_avg": "admin_count", "prof_avg_12mo": "prof_count_12mo",
                  "president_salary": "president_count", "college_president_salary": "college_president_count"}
DEFAULT_DISTRICT = "508"  # City Colleges of Chicago (CCCTU Local 1600)


def poss(name: str) -> str:
    return name + ("'" if name.endswith("s") else "'s")


def read_csv(path: Path) -> list[dict]:
    with path.open(newline="") as f:
        return list(csv.DictReader(f))


def write_csv(path: Path, fields: list[str], rows: list[dict]) -> None:
    with path.open("w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=fields, lineterminator="\n")
        w.writeheader()
        for r in rows:
            w.writerow({k: r.get(k, "") for k in fields})


# ---------------------------------------------------------------- districts
def load_districts() -> list[dict]:
    """ICCB reports salaries by district. Collapse the college list to districts."""
    colleges = read_csv(REF / "colleges.csv")
    by_d: dict[str, dict] = {}
    for c in colleges:
        d = by_d.setdefault(c["district_number"], {
            "id": c["district_number"], "district_number": c["district_number"],
            "name": c["name"], "short_name": c["short_name"], "county": c["county"], "city": c["city"],
            "region": c["region"], "peer_group": c["peer_group"], "cpi_area": c["cpi_area"], "colleges": [],
        })
        d["colleges"].append(c["name"])
        if d["region"] != c["region"] or d["peer_group"] != c["peer_group"]:
            raise SystemExit(f"Colleges in district {c['district_number']} disagree on region or peer group")
    for d in by_d.values():
        if len(d["colleges"]) > 1:
            d["name"] = d_name = colleges_district_name(colleges, d["id"])
            d["short_name"] = d_name.replace("City Colleges of Chicago", "City Colleges").replace(" Community Colleges", "")
    return sorted(by_d.values(), key=lambda d: d["name"])


def colleges_district_name(colleges: list[dict], district: str) -> str:
    name = next(c["district_name"] for c in colleges if c["district_number"] == district)
    if name == "Illinois Eastern":
        name = "Illinois Eastern Community Colleges"
    return name


def standard_groups(districts: list[dict]) -> list[dict]:
    groups = []
    for pg in ["I", "II", "III", "IV", "V", "VI", "VII"]:
        members = [d["id"] for d in districts if d["peer_group"] == pg]
        groups.append({"id": f"iccb-{pg}", "kind": "iccb", "name": f"ICCB peer group {pg}", "members": members,
                       "why": f"Defined by ICCB from enrollment, location and finances. {len(members)} district{'s' if len(members) != 1 else ''}."})
    regional = [
        ("cook", "Cook County", lambda d: d["region"] == "cook", "Districts whose main campus is in Cook County."),
        ("metro", "Chicago metro", lambda d: d["region"] in ("cook", "collar"),
         "Cook County plus the collar counties (DuPage, Kane, Lake, McHenry, Will)."),
        ("downstate", "Downstate", lambda d: d["region"] == "downstate", "All districts outside Cook and the collar counties."),
        ("state", "Statewide", lambda d: True, "All 39 Illinois community college districts."),
    ]
    for gid, name, rule, why in regional:
        groups.append({"id": gid, "kind": "regional", "name": name, "why": why, "members": [d["id"] for d in districts if rule(d)]})
    return groups


# ---------------------------------------------------------------------- CPI
def cpi_fiscal_years() -> tuple[dict, list[dict]]:
    path = RAW / "bls" / "cpi-u-monthly.csv"
    monthly: dict[str, dict[tuple[int, int], float]] = defaultdict(dict)
    with path.open(newline="") as f:
        rows = list(csv.reader(f))
    for r in rows[1:]:
        # Tolerate an unquoted comma in the area name (older file format).
        sid, year, month, value = r[0], r[-3], r[-2], r[-1]
        try:
            monthly[sid][(int(year), int(month))] = float(value)
        except ValueError:
            continue  # "-" = not collected (October 2025)
    areas, out_rows = {}, []
    for area, (sid, label) in CPI_AREAS.items():
        fy_vals, notes = {}, {}
        years = sorted({y for y, _ in monthly[sid]})
        for fy in range(years[0] + 1, years[-1] + 2):
            months = [(fy - 1, m) for m in range(7, 13)] + [(fy, m) for m in range(1, 7)]
            vals = [monthly[sid][k] for k in months if k in monthly[sid]]
            if len(vals) < 9:
                continue  # too few months for a fiscal-year average
            fy_vals[fy] = round(sum(vals) / len(vals), 3)
            if len(vals) < 12:
                missing = [f"{dt.date(y, m, 1):%b %Y}" for y, m in months if (y, m) not in monthly[sid]]
                notes[fy] = f"{len(vals)} of 12 months; missing {', '.join(missing)}"
            out_rows.append({"area": area, "series_id": sid, "fy": fy, "index": fy_vals[fy], "months": len(vals), "note": notes.get(fy, "")})
        areas[area] = {"series": sid, "label": label, "fy": fy_vals, "notes": notes}
    return areas, out_rows


# --------------------------------------------------------------- validation
def validate(values, published, counts, districts) -> tuple[list[str], list[str], list[str]]:
    """Returns (failures, warnings, checks passed)."""
    fails, warns, passed = [], [], []
    ids = {d["id"] for d in districts}
    for (measure, fy), vals in sorted(values.items()):
        if measure.startswith("campus_admin_"):
            continue  # reported only by multi-college districts
        missing = ids - set(vals)
        if missing:
            fails.append(f"{measure} FY{fy}: districts missing from table: {', '.join(sorted(missing))}")
    # Weighted average of 9-month base salary must match ICCB's statewide figure.
    for fy in sorted({fy for m, fy in values if m == "ft_avg_9mo"}):
        avg, n = values[("ft_avg_9mo", fy)], counts.get(fy, {})
        pairs = [(avg[d], n[d]) for d in avg if avg[d] is not None and n.get(d)]
        calc = sum(a * c for a, c in pairs) / sum(c for _, c in pairs)
        pub = published.get(("ft_avg_9mo", fy))
        check(fails, passed, f"FY{fy} weighted average 9-month base salary", calc, pub, 2)
    # Headcount-weighted averages for the other job classifications.
    for measure, count_measure, label in (("president_salary", "president_count", "president (district executive officer) salary"),
                                          ("admin_avg", "admin_count", "administrator average salary"),
                                          ("prof_avg_12mo", "prof_count_12mo", "12-month professional staff average salary"),
                                          ("campus_admin_salary", "campus_admin_count", "chief campus administrator (college president in multi-college districts) salary")):
        for fy in sorted({fy for m, fy in values if m == measure}):
            avg, n = values[(measure, fy)], values.get((count_measure, fy), {})
            pairs = [(avg[d], n[d]) for d in avg if avg[d] is not None and n.get(d)]
            if not pairs:
                fails.append(f"FY{fy} {label}: no headcounts")
                continue
            calc = sum(a * c for a, c in pairs) / sum(c for _, c in pairs)
            check(fails, passed, f"FY{fy} weighted {label}", calc, published.get((measure, fy)), 2)
    # Simple averages of rates and schedule points.
    for measure in ["pt_rate_ch", "overload_rate_ch", "summer_rate_ch", "sched_ma_min", "sched_ma_5yr", "sched_ma_max_5yr", "sched_doc_max"]:
        for fy in sorted({fy for m, fy in values if m == measure}):
            xs = [v for v in values[(measure, fy)].values() if v]
            check(fails, passed, f"FY{fy} {measure} average of reporting districts", sum(xs) / len(xs), published.get((measure, fy)), 1.5)
    # Total paid vs base (Table 20), weighted by headcount is not printed per
    # district, so check that the statewide difference equals total - base.
    for fy in sorted({fy for m, fy in values if m == "total_paid"}):
        b, t, e = (published.get((m, fy)) for m in ("total_base", "total_paid", "extra_pay"))
        if None not in (b, t, e):
            check(fails, passed, f"FY{fy} statewide extra pay equals total minus base", t - b, e, 2)
        for d, tv in values[("total_paid", fy)].items():
            bv = values[("total_base", fy)].get(d)
            if tv is not None and bv is not None and tv < bv:
                warns.append(f"FY{fy}: district {d} reports total pay paid (${tv:,.0f}) below base salary (${bv:,.0f}).")
    return fails, warns, passed


def check(fails, passed, label, calc, pub, tol) -> None:
    if pub is None:
        fails.append(f"{label}: ICCB statewide figure not found")
    elif abs(calc - pub) > tol:
        fails.append(f"{label}: computed {calc:,.1f}, ICCB printed {pub:,.1f}")
    else:
        passed.append(f"{label}: {calc:,.1f} vs ICCB {pub:,.1f}")


# --------------------------------------------------------------------- main
def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    SITE_DATA.mkdir(parents=True, exist_ok=True)
    if extract_salary_report.main() != 0:
        return 1
    districts = load_districts()
    dist_by_id = {d["id"]: d for d in districts}

    values: dict[tuple[str, int], dict[str, float | None]] = defaultdict(dict)
    published: dict[tuple[str, int], float] = {}
    provenance: dict[tuple[str, int], dict] = {}
    for r in read_csv(OUT / "salary_report.csv"):
        key = (r["measure"], int(r["fy"]))
        v = float(r["value"]) if r["value"] != "" else None
        if r["kind"] == "district":
            values[key][r["district"]] = v
            provenance[key] = {"report": r["report"], "table": r["table"], "page": int(r["page"])}
        elif v is not None:
            published[key] = v
    counts = {fy: vals for (m, fy), vals in values.items() if m == "ft_count_9mo"}

    # College presidents, like for like. In a one-college district the district
    # executive officer is the college president. In City Colleges of Chicago and
    # Illinois Eastern, that post is the chancellor, and each college has its own
    # president, reported by ICCB as "chief campus administrator" (an average).
    multi = {d["id"] for d in districts if len(d["colleges"]) > 1}
    for (m, fy) in [k for k in values if k[0] == "president_salary"]:
        cp, cn = values[("college_president_salary", fy)], values[("college_president_count", fy)]
        for d, v in values[(m, fy)].items():
            if d in multi:
                cp[d] = values.get(("campus_admin_salary", fy), {}).get(d)
                cn[d] = values.get(("campus_admin_count", fy), {}).get(d)
            else:
                cp[d], cn[d] = v, values.get(("president_count", fy), {}).get(d)
        provenance[("college_president_salary", fy)] = provenance[(m, fy)]

    fails, warns, passed = validate(values, published, counts, districts)

    cpi_areas, cpi_rows = cpi_fiscal_years()
    write_csv(OUT / "cpi_fiscal_year.csv", ["area", "series_id", "fy", "index", "months", "note"], cpi_rows)
    write_csv(OUT / "districts.csv", ["id", "name", "short_name", "county", "city", "region", "peer_group", "cpi_area", "colleges"],
              [{**d, "colleges": "|".join(d["colleges"])} for d in districts])

    # Flags shown next to a value on the site.
    flags: dict[str, dict[int, dict[str, str]]] = defaultdict(lambda: defaultdict(dict))
    for (m, fy), vals in values.items():
        for d, v in vals.items():
            if v is None and m.startswith("sched_"):
                flags[m][fy][d] = "No salary schedule reported to ICCB (N/A)."
            elif v is None:
                flags[m][fy][d] = "Not reported to ICCB for this year."
    for fy, vals in [(fy, v) for (m, fy), v in values.items() if m == "president_salary"]:
        for d, v in vals.items():
            if v is None:
                flags["president_salary"][fy][d] = "No salary reported; the position may have been vacant or filled on an interim basis."
        for d, c in values.get(("president_count", fy), {}).items():
            if c and c > 1:
                flags["president_salary"][fy][d] = f"{c:.0f} people held this position during the year; ICCB reports their average."
    for (m, fy) in [k for k in values if k[0] == "college_president_salary"]:
        for d in multi:
            n = values[("college_president_count", fy)].get(d)
            name = next(x["name"] for x in districts if x["id"] == d)
            flags["college_president_salary"][fy][d] = (
                f"Average salary of {poss(name)} college presidents ({n:.0f} people held these posts during the year), which ICCB reports as "
                "\"chief campus administrator.\" The district's chancellor is a separate post." if n else
                f"Average salary of {poss(name)} college presidents; the chancellor is a separate post.")
        for d, note in flags["president_salary"].get(fy, {}).items():
            if d not in multi:
                flags["college_president_salary"][fy][d] = note
        for d in multi:
            if d not in flags["president_salary"][fy]:
                name = next(x["name"] for x in districts if x["id"] == d)
                flags["president_salary"][fy][d] = (f"This is {poss(name)} chancellor, who oversees "
                                                     f"{len(next(x['colleges'] for x in districts if x['id'] == d))} colleges, each with its own president.")
    for fy, n in counts.items():
        for d, c in n.items():
            if c is not None and c < 15:
                for m in ("ft_avg_9mo", "ft_median_9mo"):
                    flags[m][fy][d] = f"Only {c:.0f} full-time 9-month faculty reported; treat this figure with caution."
    # Schedule points out of order (a lower lane or step paying more than a higher one).
    sched = ("sched_ma_min", "sched_ma_5yr", "sched_ma_max_5yr", "sched_doc_max")
    for fy in {fy for m, fy in values if m == "sched_ma_min"}:
        for d in values[("sched_ma_min", fy)]:
            pts = [values.get((m, fy), {}).get(d) for m in sched]
            if None not in pts and any(a > b for a, b in zip(pts, pts[1:])):
                msg = ("As reported to ICCB, the schedule points are out of order (" +
                       ", ".join(f"${v:,.0f}" for v in pts) + " from starting to top), so at least one is likely wrong.")
                for m in sched:
                    flags[m][fy][d] = msg
    # Summer rates about double or more the overload rate usually mean a different unit was reported.
    for fy in {fy for m, fy in values if m == "summer_rate_ch"}:
        for d, sv in values[("summer_rate_ch", fy)].items():
            ov = values.get(("overload_rate_ch", fy), {}).get(d)
            if sv and ov and sv > 1.9 * ov:
                flags["summer_rate_ch"][fy][d] = (f"Reported summer rate (${sv:,.0f}) is {sv / ov:.1f} times the academic-year overload rate "
                                                  f"(${ov:,.0f}), which suggests a different unit (for example per course). Compare with care.")
    for fy in {fy for m, fy in values if m == "total_paid"}:
        for d, tv in values[("total_paid", fy)].items():
            bv = values[("total_base", fy)].get(d)
            if tv is not None and bv is not None and tv < bv:
                for m in ("total_paid", "extra_pay_pct"):
                    flags[m][fy][d] = "Total pay reported below base salary, which suggests a reporting problem at this college."

    # Notes from ICCB footnotes and from manual review (data/reference/source-notes.csv).
    for r in read_csv(REF / "source-notes.csv"):
        flags[r["measure"]][int(r["fy"])][r["district"]] = r["note"]
        if r["measure"] == "president_salary" and r["district"] not in multi:
            flags["college_president_salary"][int(r["fy"])][r["district"]] = r["note"]

    # Site data
    metrics_out, values_out = [], {}
    for m in METRICS:
        key = MEASURE_TABLE_KEYS[m["id"]]
        years = sorted(fy for (mm, fy) in values if mm == key)
        tables = {fy: provenance[(key, fy)]["table"] for fy in years}
        common = max(set(tables.values()), key=list(tables.values()).count) if tables else ""
        # Fiscal year of the Salary Report each year's data comes from (total pay is published a year late).
        reports = {str(fy): 2000 + int(re.search(r"(\d\d)\.pdf$", provenance[(key, fy)]["report"]).group(1)) for fy in years}
        metrics_out.append({**m, "tables": {"default": common, **{str(fy): t for fy, t in tables.items() if t != common}},
                            "reports": reports,
                            "published": {str(fy): published[(key, fy)] for fy in years if (key, fy) in published}})
        values_out[m["id"]] = {str(fy): {d: v for d, v in values[(key, fy)].items() if v is not None} for fy in years}
    flags_out = {m["id"]: {str(fy): f for fy, f in flags[MEASURE_TABLE_KEYS[m["id"]]].items()} for m in METRICS
                 if MEASURE_TABLE_KEYS[m["id"]] in flags}

    salary_fys = sorted(fy for (m, fy) in values if m == "ft_avg_9mo")
    latest_fy = max(fy for fy in salary_fys if all(fy in a["fy"] for a in cpi_areas.values()))
    partial = sorted({f"FY{fy} ({note})" for a in cpi_areas.values() for fy, note in a["notes"].items() if fy <= latest_fy})
    cpi_note = (f"Inflation: BLS CPI-U, all items, not seasonally adjusted, averaged over each July–June fiscal year, FY{BASE_FY} = base. "
                "Chicago-Naperville-Elgin index for Cook and collar-county districts, Midwest region index for downstate districts. "
                + (f"Partial years: {'; '.join(partial)}." if partial else ""))
    manifest = read_csv(RAW / "manifest.csv")
    generated = dt.date.today().isoformat()
    site = {
        "generated": generated,
        "data_through_fy": salary_fys[-1],
        "default_college": DEFAULT_DISTRICT,
        "unit_note": "ICCB reports salaries by community college district. City Colleges of Chicago (7 colleges) and "
                     "Illinois Eastern Community Colleges (4 colleges) each report as one district.",
        "colleges": [{k: d[k] for k in ("id", "name", "short_name", "county", "city", "region", "peer_group", "cpi_area", "colleges")}
                     for d in districts],
        "groups": standard_groups(districts),
        "metrics": metrics_out,
        "values": values_out,
        "flags": flags_out,
        # Full-time headcounts behind each average, by metric, year and district.
        "counts": {mid: {str(fy): {d: v for d, v in values[(cm, fy)].items() if v is not None}
                         for (m, fy) in values if m == cm}
                   for mid, cm in COUNT_MEASURES.items()},
        "cpi": {"base_fy": BASE_FY, "latest_fy": latest_fy, "note": cpi_note,
                "areas": {a: {"series": v["series"], "label": v["label"], "fy": {str(k): x for k, x in v["fy"].items()}, "notes": {str(k): x for k, x in v["notes"].items()}}
                          for a, v in cpi_areas.items()}},
        "sources": [{"path": r["path"], "source": r["source"], "url": r["url"], "downloaded": r["downloaded"]} for r in manifest],
    }
    (SITE_DATA / "dashboard.json").write_text(json.dumps(site, separators=(",", ":"), sort_keys=False))

    # Validation report
    issues = (OUT / "salary_report_issues.txt").read_text().splitlines()
    lines = [f"# Validation report, {generated}", "",
             f"Salary Reports: FY{min(salary_fys)} to FY{max(salary_fys)}, {len(districts)} districts. CPI through FY{max(cpi_areas['chicago']['fy'])}.", "",
             f"**{'FAILED' if fails else 'PASSED'}**: {len(passed)} checks passed, {len(fails)} failed, {len(warns)} warnings, {len(issues)} extraction issues.", ""]
    for title, items in (("Failures", fails), ("Extraction issues", issues), ("Warnings (shown as flags on the site)", warns), ("Checks passed", passed)):
        if items:
            lines += [f"## {title}", ""] + [f"- {x}" for x in items] + [""]
    (OUT / "validation-report.md").write_text("\n".join(lines))
    print(f"validation: {len(passed)} passed, {len(fails)} failed, {len(warns)} warnings")
    for x in fails:
        print("  FAIL", x)
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
