# Community College Salary Dashboard

A free, public dashboard for comparing pay for every employee group (presidents, administrators, faculty, professional staff and support staff) at Illinois public community colleges, built for bargaining teams and anyone else who wants a defensible comparison on paper. It covers all 39 community college districts (48 colleges), using public records from the Illinois Community College Board (ICCB) and the U.S. Bureau of Labor Statistics (BLS).

- **Live site:** published to GitHub Pages from `main` (see [Publishing](#publishing)).
- **Who it is for:** union bargaining teams, all college employees, journalists and researchers. There are no logins; everything on the site is public.

> Figures are compiled from public records, may contain errors, and are not an official statement of CCCTU Local 1600, IFT or any college. Check the linked source before relying on a figure.

## What it shows

| Measure | Source | Years |
| --- | --- | --- |
| College president salary (head of college; for City Colleges and Illinois Eastern, the average of their college presidents) | ICCB Salary Report, Table 16 | FY2016–FY2026 |
| District chief executive salary (president, or chancellor in multi-college districts) | ICCB Salary Report, Table 16 | FY2016–FY2026 |
| Average salary of administrators; of 12-month professional staff | ICCB Salary Report, Tables 14 and 12 | FY2016–FY2026 |
| Average total pay of support (classified) staff | ICCB Salary Report, Table 21 | FY2015–FY2025 |
| Average and median 9-month base salary, full-time faculty | ICCB Salary Report, Table 2 | FY2016–FY2026 |
| Salary schedule points: MA+0 start, MA+0 at 5 years, MA max hours at 5 years, top of schedule | ICCB Salary Report, Table 7 | FY2016–FY2026 |
| Average raise for administrators, teaching faculty, professional staff and support staff | ICCB Salary Report, Table 19 | FY2016–FY2026 |
| Average total pay including overload and extra assignments; extra pay as % of base | ICCB Salary Report, Table 20 | FY2015–FY2025 |
| Part-time rate, overload rate and summer rate per credit hour | ICCB Salary Report, Table 5 | FY2016–FY2026 |

Every dollar figure can be shown in actual dollars, FY2019 dollars, or today's dollars, using the BLS CPI-U for Chicago (Cook and collar-county districts) or the Midwest region (downstate), averaged over the July–June fiscal year.

ICCB reports salaries by district, so City Colleges of Chicago (7 colleges) and Illinois Eastern Community Colleges (4 colleges) each appear as one row.

### Pages

- **Home:** pick your college; pay by job classification (president, administrators, faculty, professional staff, support staff) with rank in its comparison group, latest raise and change since FY2019 after inflation, then one inflation card per group. Faculty pay defaults to average total pay (including overload), with a switch to 9-month base salary.
- **Compare:** one measure (faculty total pay and 9-month base salary have a one-click switch), one year, a ranked bar chart and data table against a comparison group, with a plain-language headline, print-ready one-page sheet, CSV download and a shareable link.
- **Groups:** build a custom comparison group with a one-line reason for each college. Groups are saved in your browser and carried in the page link, so sending the link shares the group.
- **Sources and methods:** every source file with its download date, the inflation method, the comparison group rules, and definitions.

## Comparison groups

- **ICCB peer groups I–VII** (the default), defined by ICCB from enrollment, location and finances. City Colleges of Chicago is the only district in peer group VI, so its default falls back to the Chicago metro group.
- **Regional groups:** Cook County; Chicago metro (Cook plus DuPage, Kane, Lake, McHenry and Will); downstate; statewide.
- **Custom groups:** made by users, each with a reason per college. Saving again under the same name adds a new version and keeps the old one.

Region and peer group for each college are in [`data/reference/colleges.csv`](data/reference/colleges.csv).

## How the data is built

```
data/raw/          archived source files, logged in data/raw/manifest.csv (URL, date, SHA-256)
data/reference/    colleges, districts, regions and ICCB peer groups
data/processed/    clean CSVs and the validation report
pipeline/          fetch.py (download), extract_salary_report.py (PDF tables), build.py (CPI, validation, site data)
site/              the static website; site/data/dashboard.json is generated
brand/             the CCCTU seal (all rights reserved; not open-licensed)
contracts/         coded contract terms (phase 3)
```

1. `python pipeline/fetch.py` downloads the ICCB Salary Reports, Data Book Sections II and IV, and the BLS CPI series.
2. `python pipeline/build.py` extracts the Salary Report tables, averages CPI to fiscal years, validates, and writes `site/data/dashboard.json`.

The extraction finds each table by its title, because ICCB renumbers tables between years, and matches rows by ICCB district number. **Validation:** the build recomputes ICCB's printed statewide figures from the district rows (the headcount-weighted average base salary, and the averages of rates and schedule points) for every year, and fails if any differ. The latest results are in [`data/processed/validation-report.md`](data/processed/validation-report.md).

### Automatic updates

The **Fetch source data** workflow runs monthly (for CPI) and can be run by hand from the Actions tab. It downloads new files, rebuilds and validates the data, and opens a pull request for a person to review. ICCB publishes the Salary Report each June and the Data Book each January.

### Run it locally

```sh
pip install -r pipeline/requirements.txt   # also needs poppler-utils for pdftotext
python pipeline/fetch.py
python pipeline/build.py
mkdir -p _site && cp -r site/. _site/ && cp -r brand _site/brand
python -m http.server -d _site 8000        # open http://localhost:8000
```

### Privacy

ICCB's per-employee salary files name individuals. The site shows only aggregates by college, and the pipeline never commits named rows (`data/raw/iccb/portal/` is git-ignored).

## Publishing

The **Publish site** workflow deploys `site/` and `brand/` to GitHub Pages on every push to `main`. One-time setup: in the repository's Settings > Pages, set the source to **GitHub Actions**.

## Branding

Branding follows the CCCTU Local 1600 Legislative Dashboard: Public Sans, union red `#B3121F` for "your college", ink `#17171A`, warm gray background. The seal, title and notice text are set in [`site/js/config.js`](site/js/config.js). The seal is pending Local 1600 executive board approval; see [`brand/README.md`](brand/README.md) to swap or remove it.

## Contributing and corrections

- **Report an error:** use the "Report an error" link on any page, or open an issue with the page link and a source.
- **Code and data changes:** open a pull request. Data changes need a second person to check them against the source before merging.

## Citing

> Community College Salary Dashboard, compiled from ICCB Annual Salary Reports and BLS CPI-U, https://github.com/troyaswanson/comcollegesalarydashboard, accessed [date].

## Licenses

- Code: [MIT](LICENSE)
- Compiled data: [CC BY 4.0](LICENSE-DATA.md)
- Source files in `data/raw/`: their publishers' terms (ICCB; BLS data is public domain)
- `brand/`: all rights reserved, excluded from both licenses
