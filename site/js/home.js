// Home: pick your college, then pay for every employee group against its ICCB peer group.
// Every group gets the same treatment: no group is the yardstick for the others.
(function () {
  "use strict";
  const D = window.Dash, el = D.el;
  D.loadData().then(init).catch(D.showError);

  // Employee groups, in the order bargaining teams asked for, each with its matching raise measure.
  const GROUPS = [
    { id: "college_president_salary", label: "President", raise: null },
    { id: "admin_avg", label: "Administrators (average)", raise: "raise_admin_pct" },
    { id: "total_paid", label: "Full-time faculty (average total pay)", raise: "raise_pct", faculty: true },
    { id: "prof_avg_12mo", label: "Professional staff (average, 12-month)", raise: "raise_otherprof_pct" },
    { id: "classified_total_paid", label: "Support staff (average total pay)", raise: "raise_classified_pct" },
  ];

  function init(data) {
    D.renderChrome("index.html", data);
    const sel = document.getElementById("home-select");
    sel.replaceChildren(...data.colleges.map((c) => el("option", { value: c.id, text: c.name })));
    let college = D.myCollege(data) || data.default_college;
    // Faculty pay defaults to total pay actually paid; "9-month base" switches to contractual base salary.
    let faculty = D.params().get("faculty") === "base" ? "base" : "total";
    const facBtns = Array.from(document.querySelectorAll("[data-faculty]"));
    facBtns.forEach((b) => b.addEventListener("click", () => { faculty = b.dataset.faculty; render(); }));
    sel.value = college;
    sel.addEventListener("change", () => { college = sel.value; D.rememberCollege(college); render(); });
    render();

    function render() {
      D.setParams({ college, faculty: faculty === "base" ? "base" : null });
      facBtns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.faculty === faculty)));
      const c = data.collegeById[college];
      const group = D.resolveGroup(data, "peer", college);
      document.getElementById("home-college").textContent = c.name;
      document.getElementById("home-group").textContent = "Compared with " + group.name + " · " + group.members.filter((x) => x.id !== college).length + " other districts";
      document.getElementById("home-open").href = "compare.html?college=" + encodeURIComponent(college);
      const groups = groupsFor(data, c, faculty);
      renderTable(data, c, group, groups, faculty);
      document.getElementById("home-cards").replaceChildren(...groups.map((g) => realCard(data, c, group, g)).filter(Boolean));
    }
  }

  // Multi-college districts (City Colleges, Illinois Eastern) also have a chancellor over the
  // college presidents; show that post on its own row, first.
  function groupsFor(data, c, faculty) {
    let gs = GROUPS.map((g) => g.faculty && faculty === "base"
      ? Object.assign({}, g, { id: "ft_avg_9mo", label: "Full-time faculty (average base salary, 9-month)" }) : g);
    if (c.colleges.length > 1) {
      gs = [{ id: "president_salary", label: "Chancellor (district chief executive)", raise: null }].concat(
        gs.map((g) => g.id === "college_president_salary" ? Object.assign({}, g, { label: "College presidents (average)" }) : g));
    }
    return gs.filter((g) => data.metricById[g.id]);
  }

  function latestYear(data, metricId) {
    const ys = D.years(data, metricId);
    return ys[ys.length - 1];
  }

  function rankIn(data, metricId, fy, collegeId, group, fn) {
    const ids = group.members.map((x) => x.id);
    if (!ids.includes(collegeId)) ids.push(collegeId);
    const vals = ids.map((id) => ({ id, v: fn(id) })).filter((x) => x.v != null).sort((a, b) => b.v - a.v);
    const i = vals.findIndex((x) => x.id === collegeId);
    const others = vals.filter((x) => x.id !== collegeId).map((x) => x.v);
    return { rank: i + 1, n: vals.length, med: others.length ? D.median(others) : null, mine: i >= 0 ? vals[i].v : null };
  }

  // Change from the FY2019 base to fy, in FY2019 dollars (after inflation) or actual dollars.
  function realChange(data, metricId, fy, id) {
    const now = D.value(data, metricId, fy, id, "base"), then = D.rawValue(data, metricId, data.cpi.base_fy, id);
    return now != null && then ? now / then - 1 : null;
  }
  function nominalChange(data, metricId, fy, id) {
    const now = D.rawValue(data, metricId, fy, id), then = D.rawValue(data, metricId, data.cpi.base_fy, id);
    return now != null && then ? now / then - 1 : null;
  }

  function renderTable(data, c, group, groups, faculty) {
    const base = data.cpi.base_fy;
    document.getElementById("class-group").textContent = "Compared with " + group.name;
    document.getElementById("class-col-mine").textContent = c.short_name;
    document.getElementById("class-col-real").textContent = "Real change since FY" + base;
    const rows = groups.map((g) => {
      const m = data.metricById[g.id];
      const fy = latestYear(data, g.id);
      const v = D.rawValue(data, g.id, fy, c.id);
      const r = rankIn(data, g.id, fy, c.id, group, (id) => D.rawValue(data, g.id, fy, id));
      const n = data.counts && data.counts[g.id] && data.counts[g.id][fy] ? data.counts[g.id][fy][c.id] : null;
      const gap = v != null && r.med ? v / r.med - 1 : null;
      const note = D.flag(data, g.id, fy, c.id);
      const href = "compare.html?college=" + encodeURIComponent(c.id) + "&metric=" + g.id + "&fy=" + fy;
      const real = realChange(data, g.id, fy, c.id);
      // Faculty: show the other faculty figure underneath, so total pay and base salary sit side by side.
      let alt = null;
      const pm = g.faculty && m.pair && data.metricById[m.pair.id];
      if (pm) {
        const pfy = latestYear(data, pm.id), pv = D.rawValue(data, pm.id, pfy, c.id);
        if (pv != null) alt = el("div", { class: "flag", text: m.pair.other_label + ": " + D.fmt(pm, pv, { exact: true }) + " (FY" + pfy + ")" });
      }

      let raiseCell = el("td", { class: "num muted", text: "not reported" });
      const rm = g.raise && data.metricById[g.raise];
      if (rm) {
        const rfy = latestYear(data, rm.id);
        const rv = D.rawValue(data, rm.id, rfy, c.id);
        raiseCell = el("td", { class: "num" },
          rv == null ? "–" : el("a", { href: "compare.html?college=" + encodeURIComponent(c.id) + "&metric=" + rm.id + "&fy=" + rfy, text: D.fmt(rm, rv) }),
          el("div", { class: "flag", text: "FY" + rfy }));
      } else if (!g.raise) {
        raiseCell = el("td", { class: "num muted", text: "–" });
      }

      return el("tr", {},
        el("th", { scope: "row", style: "background:none;color:inherit;font-weight:700;padding:9px 12px;min-width:200px" },
          el("a", { href, text: g.label }),
          el("div", { class: "flag", text: D.citation(m, fy).replace(/^ICCB /, "") })),
        el("td", { class: "num", style: "font-weight:700" }, v == null ? "not reported" : D.fmt(m, v, { exact: true }),
          alt, note ? el("div", { class: "flag", style: "white-space:normal;max-width:220px;margin-left:auto", text: note }) : null),
        el("td", { class: "num", text: n != null ? Math.round(n).toLocaleString("en-US") : "–" }),
        el("td", { class: "num", text: D.fmt(m, r.med, { exact: true }) }),
        el("td", { class: "num", text: gap == null ? "n/a" : D.pct(gap, true) }),
        el("td", { class: "num", text: v == null ? "–" : D.ordinal(r.rank) + " of " + r.n }),
        raiseCell,
        el("td", { class: "num", text: real == null ? "n/a" : D.pct(real, true) }));
    });
    document.getElementById("class-rows").replaceChildren(...rows);
    document.getElementById("class-caption").textContent =
      "Actual dollars, latest year ICCB has published for each group (shown under each group). Select a group to compare it across colleges and see other years.";
    document.getElementById("class-notes").textContent =
      "Source: ICCB Annual Salary Report, tables as listed. Averages are for full-time staff. " +
      "Faculty pay is shown as " + (faculty === "base"
        ? "average 9-month contractual base salary; switch to Total pay to include overload and extra assignments. "
        : "average total pay actually paid to full-time faculty, including overload and extra assignments, which runs one year behind; switch to 9-month base for contractual base salary. ") +
      "Latest raise is ICCB's mean percentage salary increase for that group; ICCB does not report one for presidents. " +
      "Real change since FY" + base + " compares the latest year with FY" + base + " after adjusting for regional inflation (BLS CPI-U). " +
      "Support staff pay is total pay actually paid, the only classified-staff pay ICCB publishes, and runs one year behind; " +
      "ICCB's total-pay figures (faculty and support staff) dropped statewide in FY2023 with no explanation, so compare them with earlier years with care. " +
      (c.colleges.length > 1 ? c.name + " has a chancellor over " + c.colleges.length + " colleges, each with its own president. " +
        "The college presidents' average is compared with other colleges' presidents, head of college to head of college; the chancellor is compared with other districts' chief executives, who in one-college districts are the presidents. " : "") +
      "Rank 1 is the highest.";
  }

  // One card per employee group: how its pay has moved since the base year after inflation.
  function realCard(data, c, group, g) {
    const m = data.metricById[g.id];
    const fy = latestYear(data, g.id), base = data.cpi.base_fy;
    const href = "compare.html?college=" + encodeURIComponent(c.id) + "&metric=" + g.id + "&dollars=base";
    const chg = realChange(data, g.id, fy, c.id);
    const r = rankIn(data, g.id, fy, c.id, group, (id) => realChange(data, g.id, fy, id));
    const flagged = D.flag(data, g.id, fy, c.id) || D.flag(data, g.id, base, c.id);
    const warn = D.caveat(m, fy, base) ? "This change spans a known break in ICCB's figures; see the note under the table." : (flagged ? "See the note in the table above." : null);
    const body = chg == null
      ? [el("span", { class: "stat", text: "n/a" }), el("span", { class: "muted", style: "font-size:15px", text: "Not reported for FY" + base + " or FY" + fy })]
      : [el("span", { class: "stat", text: D.pct(chg, true) }),
         el("span", { style: "font-size:15px" }, el("b", { text: D.ordinal(r.rank) + " of " + r.n }), " ",
           el("span", { class: "muted", text: "· actual " + D.pct(nominalChange(data, g.id, fy, c.id), true) + ", group median " + (r.med == null ? "n/a" : D.pct(r.med, true)) }))];
    return el("a", { class: "card", href, style: "text-decoration:none;gap:6px;padding:20px" },
      el("span", { class: "small", style: "font-weight:700;color:#5E5A58", text: g.label + ", FY" + base + " to FY" + fy }),
      ...body,
      el("span", { class: "stat-source", text: (warn ? warn + " " : "") + "ICCB Salary Reports and BLS CPI-U" }));
  }
})();
