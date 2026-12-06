"""Extract district-level tables from ICCB Annual Salary Report PDFs.

ICCB renumbers tables from year to year, so each table is found by its title,
not its number. Rows are matched by ICCB district number (501-540), which is
stable even when ICCB changes how a district's name is printed.

Output: data/processed/salary_report.csv, one row per district, measure and
fiscal year, with the report, table number and page it came from, plus the
statewide figures ICCB printed on the same table (used for validation).

Usage:
    python pipeline/extract_salary_report.py
"""
from __future__ import annotations

import csv
import re
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw" / "iccb" / "salary-report"
OUT = ROOT / "data" / "processed"

MISSING = {"---", "--", "-", "N/A", "NA", "n/a"}
ROW_RE = re.compile(r"^\s*(5\d\d)\s+([A-Z][A-Z0-9 .&'/-]*?[A-Z.])\*?\s{2,}(.*\S)\s*$")
TOTAL_RE = re.compile(r"^\s*(TOTALS?/AVERAGES?|AVERAGES?|TOTALS?|STATE AVERAGE|STATEWIDE)\*?(?=\s|$)(.*)$", re.I)
TOKEN_RE = re.compile(r"N/A|NA|---|--|-?\$?\s?\d[\d,]*(?:\.\d+)?|(?<![\d,])-(?![\d,$])")


@dataclass
class Spec:
    key: str
    title: re.Pattern
    columns: list[str]          # one name per numeric column; "" = ignore
    fy_offset: int = 0          # Table 20 reports the prior fiscal year
    total_kind: str = "average"  # what the TOTALS/AVERAGES row holds


SPECS = [
    Spec("ft_9mo",
         re.compile(r"FISCAL YEAR \d{4} CONTRACTUAL BASE SALARIES FOR FULL-TIME FACULTY \(9 MONTHS\)"),
         ["ft_count_9mo", "ft_low_9mo", "ft_p25_9mo", "ft_median_9mo", "ft_p75_9mo", "ft_high_9mo", "ft_avg_9mo"]),
    Spec("pt_rates",
         re.compile(r"FISCAL YEAR \d{4} AVERAGE PART-TIME FACULTY SALARY RATES"),
         ["pt_rate_ch", "overload_rate_ch", "summer_rate_ch"]),
    Spec("schedule",
         re.compile(r"SALARIES BASED ON SALARY SCHEDULES FOR FULL-TIME TEACHING FACULTY"),
         ["sched_ma_min", "sched_ma_5yr", "sched_ma_max_5yr", "sched_doc_max"]),
    Spec("raises",
         re.compile(r"FISCAL YEAR \d{4} AVERAGE SALARY INCREASES"),
         ["raise_admin_pct", "raise_pct", "raise_otherprof_pct", "raise_classified_pct"]),
    Spec("admin",
         re.compile(r"FISCAL YEAR \d{4} CONTRACTUAL BASE SALARIES FOR ADMINISTRATIVE STAFF"),
         ["admin_count", "admin_low", "admin_p25", "admin_median", "admin_p75", "admin_high", "admin_avg"]),
    Spec("otherprof_12mo",
         re.compile(r"PROFESSIONAL STAFF.*\(12 MONTHS\)"),
         ["prof_count_12mo", "prof_low_12mo", "prof_p25_12mo", "prof_median_12mo", "prof_p75_12mo", "prof_high_12mo", "prof_avg_12mo"]),
    Spec("total_paid_staff",
         re.compile(r"ADMINISTRATORS, OTHER PROFESSIONALS, AND CLASSIFIED STAFF"),
         ["admin_total_paid", "prof_total_paid", "classified_total_paid"], fy_offset=-1),
    Spec("total_paid",
         re.compile(r"A COMPARISON OF FACULTY"),
         ["total_base", "total_paid", "extra_pay", "extra_pay_pct"], fy_offset=-1),
]


def pdf_text(path: Path) -> list[str]:
    """Text per page, using poppler's layout mode, which keeps columns aligned."""
    out = subprocess.run(["pdftotext", "-layout", str(path), "-"], check=True, capture_output=True, text=True).stdout
    return out.split("\f")


def tokens(text: str) -> list[float | None]:
    vals = []
    for t in TOKEN_RE.findall(text):
        vals.append(None if t in MISSING else float(re.sub(r"[,$\s]", "", t)))
    return vals


def table_number(lines: list[str], i: int) -> str:
    for j in range(i, max(i - 6, -1), -1):
        m = re.match(r"^\s*Table (\d+)\s*$", lines[j])
        if m:
            return "Table " + m.group(1)
    return ""


PRESIDENT_TITLE = re.compile(r"SALARIES OF ADMINISTRATORS AT ILLINOIS PUBLIC COMMUNITY COLLEGES DURING")


LOOSE_ROW_RE = re.compile(r"^\s*(?:(5\d\d)\s+)?([A-Z][A-Z0-9 .&'/-]*?[A-Z.])\*?(?=\s|$)")


def extract_president(pages: list[str], path: Path, fy: int, names: dict[str, str]) -> tuple[list[dict], list[str]]:
    """Table 16 has blank cells, so read the District Executive Officer salary
    by column position: the first figure left of the "Chief Campus
    Administrator" heading."""
    rows, issues, seen = [], [], set()
    for pno, page in enumerate(pages, start=1):
        if not PRESIDENT_TITLE.search(page) or "District Executive Officer" not in page:
            continue
        lines = page.splitlines()
        head = next(ln for ln in lines if "District Executive Officer" in ln)
        cutoff = head.find("Chief Campus Administrator")
        if cutoff < 0:
            issues.append(f"{path.name} p{pno}: Table 16 column headings not found")
            continue
        table = table_number(lines, next(i for i, ln in enumerate(lines) if PRESIDENT_TITLE.search(ln)))
        if not table:
            table = next((m.group(0) for m in [re.search(r"Table \d+", page)] if m), "")
        for ln in lines:
            total = re.match(r"^\s*AVERAGES?\b(.*)$", ln)
            district, end = None, 0
            m = None if total else LOOSE_ROW_RE.match(ln)
            if m and m.group(1):
                district, end = m.group(1), m.end()
            elif m:
                # Older reports print names without district numbers; match the
                # longest name used with a number elsewhere in the same report.
                body = ln.lstrip()
                for name in sorted(names, key=len, reverse=True):
                    if re.match(re.escape(name) + r"\*?(\s|$)", body):
                        district, end = names[name], len(ln) - len(body) + len(name)
                        break
            if district and district not in seen:
                seen.add(district)
                # Chief Campus Administrator: a salary ending between that heading
                # and the Chief Finance Officer heading (numbers are right-aligned).
                cfo = head.find("Chief Finance Officer")
                for tm in TOKEN_RE.finditer(ln, end):
                    t = tm.group(0)
                    v = None if t in MISSING else float(re.sub(r"[,$\s]", "", t))
                    if v is not None and v >= 20000 and cutoff <= tm.end() < cfo:
                        nxt = TOKEN_RE.search(ln, tm.end())
                        cnt = float(nxt.group(0).strip()) if nxt and nxt.group(0).strip().isdigit() else None
                        for measure, val in (("campus_admin_salary", v), ("campus_admin_count", cnt)):
                            rows.append(dict(fy=fy, district=district, measure=measure, value=val,
                                             report=path.name, table=table, page=pno, kind="district"))
                        break
                vals = [v for v in tokens(ln[end:cutoff].lstrip("*")) if v is not None]
                sal = vals[0] if vals and vals[0] >= 20000 else None
                # "#" = people who held the post during the year; ICCB's
                # statewide average counts each of them.
                count = vals[1] if sal is not None and len(vals) > 1 and vals[1] < 20 else None
                for measure, v in (("president_salary", sal), ("president_count", count)):
                    rows.append(dict(fy=fy, district=district, measure=measure, value=v,
                                     report=path.name, table=table, page=pno, kind="district"))
            elif total:
                cfo = head.find("Chief Finance Officer")
                camp = [v for v in tokens(ln[cutoff:cfo + 4]) if v is not None]
                if camp:
                    rows.append(dict(fy=fy, district="state", measure="campus_admin_salary", value=camp[0],
                                     report=path.name, table=table, page=pno, kind="published_average"))
                vals = [v for v in tokens(ln[:cutoff]) if v is not None]
                if vals:
                    rows.append(dict(fy=fy, district="state", measure="president_salary", value=vals[0],
                                     report=path.name, table=table, page=pno, kind="published_average"))
    if len(seen) == 0:
        issues.append(f"{path.name}: president salary table not found")
    return rows, issues


def report_fy(pages: list[str], path: Path) -> int:
    m = re.search(r"salaryrpt(\d\d)", path.name)
    return 2000 + int(m.group(1))


def extract_report(path: Path) -> tuple[list[dict], list[str]]:
    pages = pdf_text(path)
    fy = report_fy(pages, path)
    rows: list[dict] = []
    issues: list[str] = []
    for spec in SPECS:
        found = False
        for pno, page in enumerate(pages, start=1):
            lines = page.splitlines()
            start = next((i for i, ln in enumerate(lines) if spec.title.search(ln)), None)
            if start is None:
                continue
            # Skip narrative pages that only mention the title.
            if not any(ROW_RE.match(ln) for ln in lines[start:]):
                continue
            found = True
            table = table_number(lines, start)
            data_fy = fy + spec.fy_offset
            seen = 0
            for ln in lines[start:]:
                tm = TOTAL_RE.match(ln)
                if tm and seen:
                    vals = tokens(tm.group(2))
                    if len(vals) == len(spec.columns):
                        for col, v in zip(spec.columns, vals):
                            if col and v is not None:
                                rows.append(dict(fy=data_fy, district="state", measure=col, value=v,
                                                 report=path.name, table=table, page=pno, kind="published_" + spec.total_kind))
                    else:
                        issues.append(f"{path.name} {table} p{pno}: statewide row has {len(vals)} values, expected {len(spec.columns)}")
                    break
                m = ROW_RE.match(ln)
                if not m:
                    continue
                seen += 1
                district, name, rest = m.groups()
                vals = tokens(rest)
                if len(vals) != len(spec.columns):
                    issues.append(f"{path.name} {table} p{pno}: district {district} ({name.strip()}) has {len(vals)} values, expected {len(spec.columns)}: {rest.strip()!r}")
                    continue
                for col, v in zip(spec.columns, vals):
                    if col:
                        rows.append(dict(fy=data_fy, district=district, measure=col, value=v,
                                         report=path.name, table=table, page=pno, kind="district"))
            break
        if not found:
            issues.append(f"{path.name}: table for {spec.key!r} not found")
    names = {m.group(2).strip(): m.group(1) for page in pages for ln in page.splitlines() if (m := ROW_RE.match(ln))}
    prows, pissues = extract_president(pages, path, fy, names)
    if len({r["district"] for r in prows if r["kind"] == "district"}) != 39:
        pissues.append(f"{path.name}: president salary found for {len({r['district'] for r in prows if r['kind'] == 'district'})} of 39 districts")
    return rows + prows, issues + pissues


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    reports = sorted(RAW.glob("salaryrpt*.pdf"))
    if not reports:
        print("No Salary Report PDFs in", RAW, file=sys.stderr)
        return 1
    all_rows, all_issues = [], []
    for path in reports:
        rows, issues = extract_report(path)
        print(f"{path.name}: {len(rows)} values, {len(issues)} issues")
        all_rows += rows
        all_issues += issues
    fields = ["fy", "district", "measure", "value", "kind", "report", "table", "page"]
    all_rows.sort(key=lambda r: (r["measure"], r["fy"], r["district"]))
    with (OUT / "salary_report.csv").open("w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=fields)
        w.writeheader()
        for r in all_rows:
            r = dict(r)
            r["value"] = "" if r["value"] is None else (int(r["value"]) if float(r["value"]).is_integer() else r["value"])
            w.writerow({k: r[k] for k in fields})
    (OUT / "salary_report_issues.txt").write_text("\n".join(all_issues) + ("\n" if all_issues else ""))
    for i in all_issues:
        print("  !", i)
    return 0


if __name__ == "__main__":
    sys.exit(main())
