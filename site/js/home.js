// Home: pick your college, then a row of summary cards against its ICCB peer group.
(function () {
  "use strict";
  const D = window.Dash, el = D.el;
  D.loadData().then(init).catch(D.showError);

  // Cards: [metric id, label]. A card is skipped if its metric is not loaded.
  const CARDS = ["ft_avg_9mo", "pt_rate_ch", "raise_pct"];

  function init(data) {
    D.renderChrome("index.html", data);
    const sel = document.getElementById("home-select");
    sel.replaceChildren(...data.colleges.map((c) => el("option", { value: c.id, text: c.name })));
    let college = D.myCollege(data) || data.default_college;
    sel.value = college;
    sel.addEventListener("change", () => { college = sel.value; D.rememberCollege(college); render(); });
    render();

    function render() {
      D.setParams({ college });
      const c = data.collegeById[college];
      const group = D.resolveGroup(data, "peer", college);
      document.getElementById("home-college").textContent = c.name;
      document.getElementById("home-group").textContent = "Compared with " + group.name + " · " + group.members.filter((x) => x.id !== college).length + " other districts";
      document.getElementById("home-open").href = "compare.html?college=" + encodeURIComponent(college);
      const cards = [];
      CARDS.filter((id) => data.metricById[id]).forEach((id) => cards.push(metricCard(data, data.metricById[id], c, group)));
      const real = realCard(data, c, group);
      if (real) cards.splice(2, 0, real);
      document.getElementById("home-cards").replaceChildren(...cards);
    }
  }

  function latestYear(data, metricId) {
    const ys = D.years(data, metricId);
    return ys[ys.length - 1];
  }

  function rankIn(data, m, fy, collegeId, group, mode) {
    const ids = group.members.map((x) => x.id);
    if (!ids.includes(collegeId)) ids.push(collegeId);
    const vals = ids.map((id) => ({ id, v: D.value(data, m.id, fy, id, mode) })).filter((x) => x.v != null).sort((a, b) => b.v - a.v);
    const i = vals.findIndex((x) => x.id === collegeId);
    const med = D.median(vals.filter((x) => x.id !== collegeId).map((x) => x.v));
    return { rank: i + 1, n: vals.length, med };
  }

  function card(label, value, rankText, vsText, source, href, low) {
    return el("a", { class: "card", href, style: "text-decoration:none;gap:6px;padding:20px" },
      el("span", { class: "small", style: "font-weight:700;color:#5E5A58", text: label }),
      el("span", { class: "stat", text: value }),
      el("span", { style: "font-size:15px" }, el("b", { style: low ? "color:#B3121F" : null, text: rankText }), " ", el("span", { class: "muted", text: vsText })),
      el("span", { class: "stat-source", text: source }));
  }

  function metricCard(data, m, c, group) {
    const fy = latestYear(data, m.id);
    const v = D.rawValue(data, m.id, fy, c.id);
    const href = "compare.html?college=" + c.id + "&metric=" + m.id;
    if (v == null) return card(m.label + ", FY" + fy, "n/a", "Not reported", "", m.source, href);
    const r = rankIn(data, m, fy, c.id, group, "actual");
    let vs = "";
    if (r.med != null) {
      if (m.unit === "pct") vs = "· group median " + D.fmt(m, r.med);
      else {
        const gap = (v - r.med) / r.med;
        vs = "· " + D.pct(Math.abs(gap)) + (gap < 0 ? " below" : " above") + " group median";
      }
    }
    return card(m.label + ", FY" + fy, D.fmt(m, v, { exact: m.unit !== "usd" }), D.ordinal(r.rank) + " of " + r.n, vs,
      m.source + (m.tables && m.tables.default ? ", " + m.tables.default : ""), href, r.rank > Math.ceil(r.n / 2));
  }

  function realCard(data, c, group) {
    const m = data.metricById.ft_avg_9mo;
    if (!m) return null;
    const fy = latestYear(data, m.id), base = data.cpi.base_fy;
    const now = D.value(data, m.id, fy, c.id, "base");
    const then = D.rawValue(data, m.id, base, c.id);
    if (now == null || then == null) return null;
    const chg = now / then - 1;
    const nominal = D.rawValue(data, m.id, fy, c.id) / then - 1;
    const changes = group.members.map((x) => x.id).filter((id) => id !== c.id).map((id) => {
      const a = D.value(data, m.id, fy, id, "base"), b = D.rawValue(data, m.id, base, id);
      return a != null && b ? a / b - 1 : null;
    });
    const all = changes.concat([chg]).filter((x) => x != null).sort((a, b) => b - a);
    return card("Real change in full-time pay since FY" + base, D.pct(chg, true), D.ordinal(all.indexOf(chg) + 1) + " of " + all.length,
      "· actual " + D.pct(nominal, true) + ", group median " + D.pct(D.median(changes), true),
      "ICCB Salary Reports and BLS CPI-U", "compare.html?college=" + c.id + "&metric=ft_avg_9mo&dollars=base", chg < 0);
  }
})();
