// Sources and methods page.
(function () {
  "use strict";
  const D = window.Dash, el = D.el;
  D.loadData().then(init).catch(D.showError);

  function yearsText(data, m) {
    const ys = D.years(data, m.id);
    return ys.length ? "FY" + ys[0] + "–FY" + ys[ys.length - 1] : "";
  }

  function init(data) {
    D.renderChrome("sources.html", data);

    document.getElementById("measure-rows").replaceChildren(...data.metrics.map((m) => el("tr", {},
      el("td", {}, el("b", { text: m.label })),
      el("td", { text: m.source + (m.tables.default ? ", " + m.tables.default : "") +
        (Object.keys(m.tables).length > 1 ? " (" + Object.entries(m.tables).filter(([k]) => k !== "default").map(([k, v]) => "FY" + k + ": " + v).join(", ") + ")" : "") }),
      el("td", { text: m.definition }),
      el("td", { text: yearsText(data, m) }))));

    const base = data.cpi.base_fy;
    document.getElementById("methods").replaceChildren(
      el("h2", { text: "Colleges and districts" }),
      el("p", { text: data.unit_note + " The site therefore compares 39 districts covering all 48 colleges. Region and ICCB peer group come from data/reference/colleges.csv in the repository." }),
      el("h2", { text: "How figures are extracted and checked" }),
      el("p", { text: "ICCB publishes the Annual Salary Report as a PDF each June. A script reads each table by its title (ICCB renumbers tables between years) and matches rows by ICCB district number. " +
        "Before any data reaches the site, the script recomputes ICCB's statewide figures from the district rows (the headcount-weighted average base salary, and the averages of rates and schedule points) and stops if they differ from the figures ICCB printed." }),
      el("p", { text: "Values ICCB marks as not available are left blank and labelled on the site. Where a college reports total pay below base pay, the figure is flagged as a likely reporting problem." }),
      el("h2", { text: "Adjusting for inflation" }),
      el("p", { text: "Every dollar measure can be shown three ways: actual dollars as paid, FY" + base + " dollars (the last full year before the pandemic), and FY" + data.cpi.latest_fy + " dollars. " +
        "Adjusted pay = actual pay × CPI(target year) ÷ CPI(year paid). Each fiscal year's index is the average of its 12 monthly values, July to June." }),
      el("p", { text: "Cook and collar-county districts use the BLS CPI-U for Chicago-Naperville-Elgin (CUURS23ASA0). Downstate districts use the Midwest region CPI-U (CUUR0200SA0), since BLS publishes no index for smaller Illinois metros. The national CPI-U (CUUR0000SA0) is listed for reference. " +
        "BLS did not collect October 2025 prices during the federal funding lapse, so FY2026 is averaged over 11 months." }),
      el("p", { text: "Real change since FY" + base + " is the percent change in adjusted pay. Percentages, such as raises, are not adjusted." }),
      el("h2", { text: "Comparison groups" }),
      el("p", { text: "Every comparison names its group and lists its members. ICCB peer groups are the default because ICCB defines them from enrollment, location and finances. " +
        "Standard regional groups are fixed rules, listed below, used the same way for every college and every year. Custom groups are made by users on the Groups page, with a reason for each college, and are saved in the browser and in the page link." }),
      el("p", { text: "Group medians are simple medians of the comparison colleges, excluding the selected college. Statewide medians cover every district that reported. ICCB's own statewide averages, where shown, are as ICCB printed them." }),
      el("h2", { text: "Limits" }),
      el("ul", {},
        el("li", { text: "Average salaries change when the mix of staff changes, even if no one's pay changes. Schedule points and raises are better for like-for-like comparisons." }),
        el("li", { text: "ICCB reports data year by fiscal year (July 1 to June 30). Base salary tables describe the current year; total pay paid lags one year, so FY2024 total pay is in the FY2025 Salary Report. Source lines on the site name both the report and the data year." }),
        el("li", { text: "ICCB's total-pay figures drop statewide in FY2023 while base salaries kept rising, with no explanation from ICCB. Treat changes in total pay or extra pay across FY2022 to FY2023 with caution." }),
        el("li", { text: "Notes next to a value come from ICCB's own footnotes (for example interim presidents) or from a review of values that look like reporting errors, such as schedule points out of order. The reviewed notes are in data/reference/source-notes.csv." }),
        el("li", { text: "Per-employee salary data is used only as aggregates. The site never shows named individuals." })),
      el("h2", { text: "Licenses and citation" }),
      el("p", {}, "Code: MIT License. Compiled data: CC BY 4.0. Source data remains under its publishers' terms. The CCCTU seal is not covered by either license. Suggested citation: “Community College Salary Dashboard, compiled from ICCB Annual Salary Reports and BLS CPI-U, ",
        el("a", { href: window.SITE_CONFIG.repo, text: window.SITE_CONFIG.repo.replace("https://", "") }), ", accessed [date].”"));

    const areas = Object.entries(data.cpi.areas);
    document.getElementById("cpi-note").textContent = data.cpi.note;
    document.getElementById("cpi-head").replaceChildren(el("tr", {}, el("th", { scope: "col", text: "Fiscal year" }),
      areas.map(([, a]) => el("th", { scope: "col", class: "num", text: a.label + " (" + a.series + ")" }))));
    const fys = Object.keys(areas[0][1].fy).map(Number).sort((a, b) => a - b);
    document.getElementById("cpi-rows").replaceChildren(...fys.map((fy) => el("tr", { class: fy === base ? "mine" : null },
      el("td", { text: "FY" + fy + (fy === base ? " (base)" : "") }),
      areas.map(([, a]) => el("td", { class: "num" }, a.fy[fy] != null ? a.fy[fy].toFixed(3) : "n/a",
        a.notes[fy] ? el("div", { class: "flag", text: a.notes[fy] }) : null)))));

    document.getElementById("group-rows").replaceChildren(...data.groups.map((g) => el("tr", {},
      el("td", {}, el("b", { text: g.name })),
      el("td", { text: g.why }),
      el("td", { class: "small", text: g.members.map((id) => data.collegeById[id].short_name).join(", ") }))));

    const rawBase = window.SITE_CONFIG.repo + "/blob/main/data/raw/";
    document.getElementById("file-rows").replaceChildren(...data.sources.filter((s) => !s.path.endsWith(".html")).map((s) => el("tr", {},
      el("td", {}, s.source, el("div", { class: "flag" }, el("a", { href: s.url, text: "Original location" }))),
      el("td", { class: "small" }, el("a", { href: rawBase + s.path, text: s.path })),
      el("td", { text: s.downloaded }))));
  }
})();
