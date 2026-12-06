// Compare page: one metric, one year, your college against a comparison group.
(function () {
  "use strict";
  const D = window.Dash, el = D.el;

  D.loadData().then(init).catch(D.showError);

  function init(data) {
    D.renderChrome("compare.html", data);
    const p = D.params();
    const state = {
      college: D.myCollege(data) || data.default_college,
      metric: data.metricById[p.get("metric")] ? p.get("metric") : data.metrics[0].id,
      group: p.get("group") || "peer",
      g: p.get("g") || null,
      fy: Number(p.get("fy")) || null,
      dollars: ["actual", "base", "latest"].includes(p.get("dollars")) ? p.get("dollars") : "actual",
    };

    const collegeSel = document.getElementById("f-college");
    const metricSel = document.getElementById("f-metric");
    const groupSel = document.getElementById("f-group");
    const yearSel = document.getElementById("f-year");
    const dollarBtns = Array.from(document.querySelectorAll("[data-dollars]"));

    collegeSel.replaceChildren(...data.colleges.map((c) => el("option", { value: c.id, text: c.name })));
    const families = [];
    data.metrics.forEach((m) => { if (!families.includes(m.family)) families.push(m.family); });
    metricSel.replaceChildren(...families.map((f) => el("optgroup", { label: f },
      data.metrics.filter((m) => m.family === f).map((m) => el("option", { value: m.id, text: m.label })))));

    function buildGroupOptions() {
      const c = data.collegeById[state.college];
      const opts = [
        el("optgroup", { label: "ICCB peer groups" },
          el("option", { value: "peer", text: "Its ICCB peer group (" + c.peer_group + ")" }),
          data.groups.filter((g) => g.kind === "iccb").map((g) => el("option", { value: g.id, text: g.name }))),
        el("optgroup", { label: "Regional groups" },
          data.groups.filter((g) => g.kind === "regional").map((g) => el("option", { value: g.id, text: g.name }))),
      ];
      const saved = D.savedGroups();
      const custom = [];
      if (state.group === "custom" && state.g) {
        const g = D.decodeGroup(state.g, data);
        if (g) custom.push(el("option", { value: "custom", text: g.name + " (from link)" }));
      }
      saved.forEach((s, i) => custom.push(el("option", { value: "saved:" + i, text: s.name })));
      if (custom.length) opts.push(el("optgroup", { label: "Custom groups" }, custom));
      groupSel.replaceChildren(...opts);
      groupSel.value = state.group === "custom" && state.g ? "custom" : state.group;
      if (!groupSel.value) groupSel.value = "peer";
    }

    function buildYears() {
      const ys = D.years(data, state.metric);
      yearSel.replaceChildren(...ys.slice().reverse().map((y) => el("option", { value: y, text: "FY" + y })));
      if (!ys.includes(state.fy)) state.fy = ys[ys.length - 1];
      yearSel.value = state.fy;
    }

    collegeSel.value = state.college;
    metricSel.value = state.metric;
    buildGroupOptions();
    buildYears();

    collegeSel.addEventListener("change", () => { state.college = collegeSel.value; D.rememberCollege(state.college); buildGroupOptions(); render(); });
    metricSel.addEventListener("change", () => { state.metric = metricSel.value; buildYears(); render(); });

    // Paired measures (faculty total pay and 9-month base): a switch between the two.
    function setMetric(id) { state.metric = id; metricSel.value = id; buildYears(); render(); }
    function renderPair() {
      const m = data.metricById[state.metric];
      const field = document.getElementById("pair-field");
      const other = m.pair && data.metricById[m.pair.id];
      field.style.display = other ? "" : "none";
      if (!other) return;
      document.getElementById("pair-label").textContent = m.pair.toggle;
      const opts = [m, other].sort((a, b) => data.metrics.indexOf(a) - data.metrics.indexOf(b));
      document.getElementById("pair-btns").replaceChildren(...opts.map((x) => {
        const btn = el("button", { type: "button", text: x.pair.label, "aria-pressed": String(x.id === m.id) });
        btn.addEventListener("click", () => { if (x.id !== state.metric) setMetric(x.id); });
        return btn;
      }));
      const ty = D.years(data, m.id), oy = D.years(data, other.id);
      document.getElementById("pair-note").textContent = ty[ty.length - 1] !== oy[oy.length - 1]
        ? "Total pay runs a year behind base salary." : "";
    }
    yearSel.addEventListener("change", () => { state.fy = Number(yearSel.value); render(); });
    groupSel.addEventListener("change", () => {
      const v = groupSel.value;
      if (v.startsWith("saved:")) {
        const s = D.savedGroups()[Number(v.slice(6))];
        state.group = "custom";
        state.g = D.encodeGroup(s.versions[s.versions.length - 1]);
        buildGroupOptions();
      } else if (v !== "custom") {
        state.group = v;
        state.g = null;
      }
      render();
    });
    dollarBtns.forEach((b) => b.addEventListener("click", () => { state.dollars = b.dataset.dollars; render(); }));

    document.getElementById("btn-print").addEventListener("click", () => window.print());
    document.getElementById("btn-csv").addEventListener("click", () => exportCsv(data, state));
    document.getElementById("btn-link").addEventListener("click", () => {
      const status = document.getElementById("link-status");
      navigator.clipboard.writeText(location.href).then(
        () => { status.textContent = "Link copied. It keeps your college, measure, group and year."; },
        () => { status.textContent = "Copy this link from the address bar."; });
    });

    render();

    function render() {
      D.setParams({ college: state.college, metric: state.metric, group: state.group, g: state.group === "custom" ? state.g : null, fy: state.fy, dollars: state.dollars === "actual" ? null : state.dollars });
      const m = data.metricById[state.metric];
      dollarBtns.forEach((b) => {
        b.setAttribute("aria-pressed", String(b.dataset.dollars === state.dollars));
        b.disabled = !m.adjust;
      });
      document.getElementById("dollars-note").textContent = m.adjust ? "" : "Percentages are not adjusted for inflation.";
      document.getElementById("btn-base").textContent = "FY" + data.cpi.base_fy + " $";
      document.getElementById("btn-latest").textContent = "FY" + data.cpi.latest_fy + " $";
      renderPair();
      const result = compute(data, state);
      renderChart(data, state, result);
      renderTable(data, state, result);
      renderNotes(data, state, result);
    }
  }

  // ----- Calculation -----
  function compute(data, state) {
    const m = data.metricById[state.metric];
    const mode = m.adjust ? state.dollars : "actual";
    const group = D.resolveGroup(data, state.group, state.college, state.g);
    const ids = group.members.map((x) => x.id);
    if (!ids.includes(state.college)) ids.push(state.college);
    const base = data.cpi.base_fy;
    const rows = ids.map((id) => {
      const c = data.collegeById[id];
      const actual = D.rawValue(data, m.id, state.fy, id);
      const shown = D.value(data, m.id, state.fy, id, mode);
      const baseActual = D.rawValue(data, m.id, base, id);
      const baseShown = D.value(data, m.id, base, id, mode);
      const adjusted = m.adjust ? D.value(data, m.id, state.fy, id, "base") : null;
      const nominalChg = actual != null && baseActual ? actual / baseActual - 1 : null;
      const realChg = m.adjust && adjusted != null && baseActual ? adjusted / baseActual - 1 : null;
      const why = (group.members.find((x) => x.id === id) || {}).why || "";
      return { id, c, actual, shown, baseShown, adjusted, nominalChg, realChg, why, mine: id === state.college,
        inGroup: group.members.some((x) => x.id === id), flag: D.flag(data, m.id, state.fy, id) };
    });
    rows.sort((a, b) => (b.shown == null) - (a.shown == null) || (b.shown || 0) - (a.shown || 0) || a.c.name.localeCompare(b.c.name));
    const reported = rows.filter((r) => r.shown != null);
    reported.forEach((r, i) => { r.rank = i + 1; });
    const peers = rows.filter((r) => !r.mine && r.inGroup);
    const groupMedian = D.median(peers.map((r) => r.shown));
    const stateMedian = D.median(data.colleges.map((c) => D.value(data, m.id, state.fy, c.id, mode)));
    const stateCount = data.colleges.filter((c) => D.rawValue(data, m.id, state.fy, c.id) != null).length;
    const me = rows.find((r) => r.mine);
    return { m, mode, group, rows, reported, peers, groupMedian, stateMedian, stateCount, me,
      peersReported: peers.filter((r) => r.shown != null).length };
  }

  // ----- Chart and headline -----
  function renderChart(data, state, r) {
    const { m, me } = r;
    document.getElementById("eyebrow").textContent = m.title + " · FY" + state.fy + (m.adjust ? " · " + D.dollarLabel(data, r.mode) : "");
    const badge = document.getElementById("coverage");
    badge.textContent = r.peersReported + " of " + r.peers.length + " comparison colleges reported";
    badge.className = "badge" + (r.peersReported < r.peers.length ? "" : " gray");

    const h = document.getElementById("headline");
    const sub = document.getElementById("subline");
    if (me.shown == null) {
      if (me.actual != null) {
        // Reported, but there is no CPI for this year, so it cannot be shown in adjusted dollars.
        h.textContent = me.c.name + ": " + D.fmt(m, me.actual) + " in actual dollars.";
        sub.textContent = "Inflation data for FY" + state.fy + " is not available, so this year can only be shown in actual dollars.";
      } else {
        h.textContent = me.c.name + " has no reported " + m.short + " for FY" + state.fy + ".";
        sub.textContent = me.flag || "ICCB did not publish a value for this college in this year. Try another year.";
      }
    } else if (r.groupMedian == null) {
      h.textContent = me.c.name + ": " + D.fmt(m, me.shown) + ".";
      sub.textContent = "No comparison colleges reported this measure for FY" + state.fy + ".";
    } else {
      const gap = me.shown - r.groupMedian;
      const isPct = m.unit === "pct";
      const diff = isPct ? Math.abs(gap).toFixed(1) + " percentage points" : Math.abs(gap / r.groupMedian * 100).toFixed(1) + "%";
      h.textContent = me.c.name + " ranks " + D.ordinal(me.rank) + " of " + r.reported.length + " on " + m.short + ", " +
        (Math.abs(gap) < 1e-9 ? "equal to" : diff + (gap < 0 ? " below" : " above")) + " the group median.";
      const parts = [];
      if (m.adjust && me.realChg != null && state.fy !== data.cpi.base_fy) {
        parts.push("After inflation, " + me.c.short_name + (/s$/.test(me.c.short_name) ? "' " : "'s ") + m.short + " has " + (me.realChg < 0 ? "fallen " : "risen ") +
          D.pct(Math.abs(me.realChg)) + " since FY" + data.cpi.base_fy + ", while the actual amount " +
          (me.nominalChg < 0 ? "fell " : "rose ") + D.pct(Math.abs(me.nominalChg)) + ".");
      }
      parts.push("Group median " + D.fmt(m, r.groupMedian) + "; statewide median " + D.fmt(m, r.stateMedian) + " (" + r.stateCount + " colleges).");
      if (me.flag) parts.push("Note: " + me.flag);
      const cav = D.caveat(m, state.fy);
      if (cav) parts.push("Caution: " + cav);
      sub.textContent = parts.join(" ");
    }

    const max = Math.max(...r.rows.map((x) => x.shown || 0), r.stateMedian || 0) * 1.05 || 1;
    const left = (v) => (v / max * 100).toFixed(2) + "%";
    const bars = document.getElementById("bars");
    bars.setAttribute("aria-label", "Ranked bar chart of " + m.title + ", FY" + state.fy + ". " + h.textContent + " Values are in the data table below.");
    bars.replaceChildren(...r.rows.map((row) => {
      const track = el("div", { class: "track" },
        row.shown != null ? el("div", { class: "bar", style: "width:" + left(row.shown) }) : null,
        r.groupMedian != null ? el("span", { class: "ref-line median", style: "left:" + left(r.groupMedian) }) : null,
        r.stateMedian != null ? el("span", { class: "ref-line state", style: "left:" + left(r.stateMedian) }) : null);
      return el("div", { class: "bar-row" + (row.mine ? " mine" : "") + (row.shown == null ? " missing" : "") },
        el("span", { class: "name", text: row.c.name + (row.mine ? " (selected)" : "") }),
        track,
        el("span", { class: "value", text: row.shown == null ? "not reported" : D.fmt(m, row.shown) }));
    }));
    document.getElementById("legend-median").textContent = "Group median " + D.fmt(m, r.groupMedian);
    document.getElementById("legend-state").textContent = "Statewide median " + D.fmt(m, r.stateMedian);
    document.getElementById("legend-mine").textContent = me.c.name;
  }

  // ----- Data table -----
  function renderTable(data, state, r) {
    const { m } = r;
    const base = data.cpi.base_fy;
    const cap = document.getElementById("table-caption");
    cap.textContent = m.title + (m.unit === "usd_per_ch" ? " (dollars per credit hour)" : "") + ", FY" + state.fy + ", " + r.group.name + ". " +
      (m.adjust ? "Adjusted values use each college's regional CPI-U (" + "fiscal-year average)." : "");
    const head = ["Rank", "College", "ICCB peer group",
      "FY" + base + (m.adjust ? " actual" : ""),
      "FY" + state.fy + (m.adjust ? " actual" : "")];
    if (m.adjust) head.push("FY" + state.fy + " in FY" + base + " $", "Actual change since FY" + base, "Real change since FY" + base);
    else head.push("Change since FY" + base + " (points)");
    document.getElementById("thead").replaceChildren(el("tr", {}, head.map((t, i) => el("th", { scope: "col", class: i >= 3 ? "num" : null, text: t }))));
    const tbody = document.getElementById("tbody");
    const rows = r.rows.map((row) => {
      const baseActual = D.rawValue(data, m.id, base, row.id);
      const cells = [
        el("td", { class: "num", text: row.rank || "–" }),
        el("td", { class: "college" }, row.c.name, row.mine ? el("span", { class: "sr-only", text: " (selected college)" }) : null,
          row.flag ? el("div", { class: "flag", text: row.flag }) : null,
          row.why ? el("div", { class: "flag", text: "Why: " + row.why }) : null),
        el("td", { text: row.c.peer_group }),
        el("td", { class: "num", text: D.fmt(m, baseActual, { exact: true, noUnit: true }) }),
        el("td", { class: "num", text: D.fmt(m, row.actual, { exact: true, noUnit: true }) }),
      ];
      if (m.adjust) {
        cells.push(el("td", { class: "num", text: D.fmt(m, row.adjusted, { exact: true, noUnit: true }) }));
        cells.push(el("td", { class: "num" + (row.nominalChg < 0 ? " neg" : ""), text: D.pct(row.nominalChg, true) }));
        cells.push(el("td", { class: "num" + (row.realChg < 0 ? " neg" : ""), text: D.pct(row.realChg, true) }));
      } else {
        const d = row.actual != null && baseActual != null ? row.actual - baseActual : null;
        cells.push(el("td", { class: "num", text: d == null ? "n/a" : (d > 0 ? "+" : "") + d.toFixed(1) }));
      }
      return el("tr", { class: row.mine ? "mine" : null }, cells);
    });
    const span = m.adjust ? 8 : 6;
    rows.push(el("tr", { class: "summary" }, el("td", {}), el("td", { colspan: span - 1,
      text: "Group median (" + r.peersReported + " colleges, excluding the selected college, simple median): " + D.fmt(m, r.groupMedian) +
        (m.adjust && r.mode !== "actual" ? " in " + D.dollarLabel(data, r.mode) : "") +
        ". Statewide median (" + r.stateCount + " colleges): " + D.fmt(m, r.stateMedian) + "." })));
    tbody.replaceChildren(...rows);
  }

  // ----- Group and source notes -----
  function renderNotes(data, state, r) {
    const { m, group } = r;
    document.getElementById("group-name").textContent = "Comparison group: " + group.name;
    document.getElementById("group-why").textContent = group.why;
    const list = document.getElementById("group-members");
    list.replaceChildren(...group.members.map((x) => el("li", {}, data.collegeById[x.id].name, x.why ? " — " + x.why : "")));

    const src = document.getElementById("source-text");
    const cite = D.citation(m, state.fy);
    const cav = m.caveat ? m.caveat.text : null;
    src.replaceChildren(
      el("p", { class: "small muted", style: "margin:0" }, cite + ". " + (m.definition || "")),
      cav ? el("p", { class: "small muted", style: "margin:0" }, cav) : null,
      m.adjust ? el("p", { class: "small muted", style: "margin:0" }, data.cpi.note) : null,
      el("p", { class: "small muted", style: "margin:0" }, el("a", { href: "sources.html" }, "All sources, download dates and methods")));
    document.getElementById("print-footer").textContent =
      "Printed " + new Date().toISOString().slice(0, 10) + " from " + location.href + " · Group: " + group.name + " (" +
      group.members.map((x) => data.collegeById[x.id].short_name).join(", ") + ") · Source: " + cite + ".";
  }

  function exportCsv(data, state) {
    const r = compute(data, state);
    const m = r.m, base = data.cpi.base_fy;
    const head = ["rank", "college", "peer_group", "fiscal_year", "value_actual", "value_fy" + base + "_dollars", "fy" + base + "_actual",
      "change_actual", "change_after_inflation", "in_group", "reason_in_group", "note"];
    const rows = [head].concat(r.rows.map((row) => [row.rank || "", row.c.name, row.c.peer_group, state.fy, row.actual,
      row.adjusted != null ? row.adjusted.toFixed(2) : "", D.rawValue(data, m.id, base, row.id),
      row.nominalChg != null ? (row.nominalChg * 100).toFixed(2) + "%" : "", row.realChg != null ? (row.realChg * 100).toFixed(2) + "%" : "",
      row.inGroup ? "yes" : "selected college", row.why, row.flag || ""]));
    rows.push([]);
    rows.push(["Measure", m.title]);
    rows.push(["Group", r.group.name]);
    rows.push(["Source", D.citation(m, state.fy)]);
    if (m.caveat) rows.push(["Caution", m.caveat.text]);
    if (m.adjust) rows.push(["Inflation", data.cpi.note]);
    rows.push(["Link", location.href]);
    rows.push(["License", "Compiled data CC BY 4.0, " + window.SITE_CONFIG.repo]);
    D.csvDownload(m.id + "-fy" + state.fy + "-" + state.college + ".csv", rows);
  }
})();
