// Shared helpers: data loading, page chrome, formatting, inflation
// adjustment, comparison groups and saved state.
(function () {
  "use strict";
  const CFG = window.SITE_CONFIG;
  const LS_COLLEGE = "ccsd.college";
  const LS_GROUPS = "ccsd.groups.v1";

  // ---------- Data ----------
  let dataPromise = null;
  function loadData() {
    if (!dataPromise) {
      dataPromise = fetch("data/dashboard.json", { cache: "no-cache" }).then((r) => {
        if (!r.ok) throw new Error("Could not load data/dashboard.json (" + r.status + ")");
        return r.json();
      }).then(index);
    }
    return dataPromise;
  }

  function index(data) {
    data.collegeById = Object.fromEntries(data.colleges.map((c) => [c.id, c]));
    data.metricById = Object.fromEntries(data.metrics.map((m) => [m.id, m]));
    data.groupById = Object.fromEntries(data.groups.map((g) => [g.id, g]));
    data.colleges.sort((a, b) => a.name.localeCompare(b.name));
    return data;
  }

  // ---------- Page chrome ----------
  const NAV = [
    ["index.html", "Home"],
    ["compare.html", "Compare"],
    ["groups.html", "Groups"],
    ["sources.html", "Sources and methods"],
  ];

  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === "class") node.className = v;
      else if (k === "text") node.textContent = v;
      else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v === true ? "" : v);
    }
    for (const c of children.flat()) {
      if (c == null || c === false) continue;
      node.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return node;
  }

  function renderChrome(page, data) {
    const header = document.getElementById("site-header");
    if (header) {
      const brand = el("a", { class: "brand", href: "index.html" },
        CFG.logo ? el("img", { src: CFG.logo.src, alt: CFG.logo.alt, width: 84, height: 84 }) : null,
        el("span", {},
          el("span", { class: "org", text: CFG.org }),
          el("span", { class: "title", text: CFG.title })));
      const nav = el("nav", { class: "site-nav", "aria-label": "Pages" },
        NAV.map(([href, label]) => el("a", { href, "aria-current": href === page ? "page" : null, text: label })),
        data && data.data_through_fy ? el("span", { class: "updated", text: "Data through FY" + data.data_through_fy + " · updated " + data.generated }) : null);
      header.replaceChildren(
        el("a", { class: "skip-link", href: "#main" }, "Skip to content"),
        el("div", { class: "notice", role: "note", text: CFG.notice }),
        el("header", { class: "site-header" }, el("div", { class: "inner" }, brand, nav)));
    }
    const footer = document.getElementById("site-footer");
    if (footer) {
      footer.replaceChildren(el("footer", { class: "site-footer" }, el("div", { class: "inner" },
        el("span", {},
          el("a", { href: CFG.repo }, "Open-source project on GitHub"), " · ",
          el("a", { href: CFG.reportError }, "Report an error"), " · ",
          "Code MIT, compiled data CC BY 4.0"),
        el("span", { text: data ? "Built " + data.generated + " from ICCB and BLS public data" : "" }))));
    }
  }

  // ---------- Formatting ----------
  function fmt(metric, v, opts) {
    if (v == null || Number.isNaN(v)) return "n/a";
    opts = opts || {};
    if (metric.unit === "pct") return (opts.sign && v > 0 ? "+" : "") + v.toFixed(1) + "%";
    const digits = metric.unit === "usd_per_ch" ? 0 : 0;
    const rounded = metric.unit === "usd" && !opts.exact ? Math.round(v / 100) * 100 : Math.round(v);
    return "$" + rounded.toLocaleString("en-US", { maximumFractionDigits: digits }) + (metric.unit === "usd_per_ch" && !opts.noUnit ? "/cr hr" : "");
  }
  function pct(v, sign) {
    if (v == null || !isFinite(v)) return "n/a";
    return (sign && v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v * 100).toFixed(1) + "%";
  }
  function ordinal(n) {
    const s = ["th", "st", "nd", "rd"], v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  }
  function median(xs) {
    const a = xs.filter((x) => x != null && isFinite(x)).sort((p, q) => p - q);
    if (!a.length) return null;
    const m = Math.floor(a.length / 2);
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  }
  function mean(xs) {
    const a = xs.filter((x) => x != null && isFinite(x));
    return a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
  }

  // ---------- Values and inflation ----------
  function rawValue(data, metricId, fy, collegeId) {
    const byFy = data.values[metricId] && data.values[metricId][fy];
    const v = byFy ? byFy[collegeId] : undefined;
    return v == null ? null : v;
  }
  function flag(data, metricId, fy, collegeId) {
    const f = data.flags && data.flags[metricId] && data.flags[metricId][fy];
    return f ? f[collegeId] || null : null;
  }

  // Dollar modes: "actual", "base" (FY2019 dollars), "latest" (today's dollars).
  function cpiFactor(data, area, fy, mode) {
    if (mode === "actual") return 1;
    const series = data.cpi.areas[area];
    if (!series) return null;
    const target = mode === "base" ? data.cpi.base_fy : data.cpi.latest_fy;
    const from = series.fy[fy], to = series.fy[target];
    return from && to ? to / from : null;
  }
  function value(data, metricId, fy, collegeId, mode) {
    const v = rawValue(data, metricId, fy, collegeId);
    if (v == null) return null;
    const m = data.metricById[metricId];
    if (!m.adjust || mode === "actual") return v;
    const c = data.collegeById[collegeId];
    const f = cpiFactor(data, c.cpi_area, fy, mode);
    return f == null ? null : v * f;
  }
  // "ICCB FY2025 Annual Salary Report, Table 20 (FY2024 data)": total pay is published a year late,
  // so name the report as well as the data year.
  function citation(m, fy) {
    const t = m.tables && (m.tables[fy] || m.tables.default);
    const r = m.reports && m.reports[fy];
    const src = r ? "ICCB FY" + r + " Annual Salary Report" : m.source;
    return src + (t ? ", " + t : "") + (r && Number(r) !== Number(fy) ? " (FY" + fy + " data)" : "");
  }
  // Metric-level caveat that applies to this year, or to a change measured across its start year.
  function caveat(m, fy, sinceFy) {
    const c = m.caveat;
    if (!c) return null;
    return fy >= c.from_fy || (sinceFy != null && sinceFy >= c.from_fy) ? c.text : null;
  }
  function years(data, metricId) {
    return Object.keys(data.values[metricId] || {}).map(Number).sort((a, b) => a - b);
  }
  function dollarLabel(data, mode) {
    if (mode === "base") return "FY" + data.cpi.base_fy + " dollars";
    if (mode === "latest") return "FY" + data.cpi.latest_fy + " dollars";
    return "actual dollars";
  }

  // ---------- Custom groups ----------
  function b64urlEncode(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = "";
    bytes.forEach((b) => { bin += String.fromCharCode(b); });
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function b64urlDecode(s) {
    const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
    return new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0)));
  }
  function encodeGroup(g) {
    return b64urlEncode(JSON.stringify({ n: g.name, d: g.saved, v: g.version || 1, m: g.members.map((x) => [x.id, x.why || ""]) }));
  }
  function decodeGroup(s, data) {
    try {
      const o = JSON.parse(b64urlDecode(s));
      const members = (o.m || []).filter((x) => data.collegeById[x[0]]).map((x) => ({ id: x[0], why: String(x[1] || "").slice(0, 200) }));
      if (!members.length) return null;
      return { name: String(o.n || "Custom group").slice(0, 120), saved: String(o.d || "").slice(0, 10), version: Number(o.v) || 1, members };
    } catch (e) {
      return null;
    }
  }
  function savedGroups() {
    try { return JSON.parse(localStorage.getItem(LS_GROUPS)) || []; } catch (e) { return []; }
  }
  function storeGroups(list) {
    try { localStorage.setItem(LS_GROUPS, JSON.stringify(list)); } catch (e) { /* private mode */ }
  }
  // Saving a group with an existing name adds a new version; the old one is kept.
  function saveGroup(group) {
    const list = savedGroups();
    const existing = list.find((x) => x.name === group.name);
    const today = new Date().toISOString().slice(0, 10);
    if (existing) {
      const latest = existing.versions[existing.versions.length - 1];
      const version = { ...group, saved: today, version: latest.version + 1 };
      existing.versions.push(version);
      storeGroups(list);
      return version;
    }
    const version = { ...group, saved: today, version: 1 };
    list.push({ name: group.name, versions: [version] });
    storeGroups(list);
    return version;
  }
  function deleteGroup(name) {
    storeGroups(savedGroups().filter((x) => x.name !== name));
  }

  // Resolve a group selection to {name, kind, why, members:[{id, why}]}.
  function resolveGroup(data, groupId, collegeId, customParam) {
    if (groupId === "custom") {
      const g = customParam ? decodeGroup(customParam, data) : null;
      if (g) {
        return { id: "custom", kind: "custom", name: g.name, saved: g.saved, version: g.version, members: g.members,
          why: "Custom group" + (g.saved ? ", saved " + g.saved : "") + (g.version > 1 ? " (version " + g.version + ")" : "") + ". The reason for each college is listed below." };
      }
      groupId = "peer";
    }
    let note = "";
    if (groupId === "peer") {
      const c = data.collegeById[collegeId];
      groupId = c ? "iccb-" + c.peer_group : "state";
      const pg = data.groupById[groupId];
      // At the district level a peer group can hold only the selected district
      // (City Colleges of Chicago is all of peer group VI). Fall back to Chicago metro.
      if (pg && !pg.members.some((id) => id !== collegeId)) {
        note = "ICCB peer group " + c.peer_group + " holds only " + c.name + " in ICCB's district-level salary tables, so this view uses the Chicago metro group instead. ";
        groupId = "metro";
      }
    }
    const g = data.groupById[groupId] || data.groupById.state;
    return { id: g.id, kind: g.kind, name: g.name, why: note + g.why, members: g.members.map((id) => ({ id, why: "" })) };
  }

  // ---------- Saved state ----------
  function params() { return new URLSearchParams(location.search); }
  function setParams(obj) {
    const p = params();
    for (const [k, v] of Object.entries(obj)) {
      if (v == null || v === "") p.delete(k); else p.set(k, v);
    }
    const qs = p.toString();
    history.replaceState(null, "", location.pathname + (qs ? "?" + qs : ""));
  }
  function myCollege(data) {
    const p = params().get("college");
    if (p && data.collegeById[p]) return p;
    let ls = null;
    try { ls = localStorage.getItem(LS_COLLEGE); } catch (e) { /* ignore */ }
    return ls && data.collegeById[ls] ? ls : null;
  }
  function rememberCollege(id) {
    try { localStorage.setItem(LS_COLLEGE, id); } catch (e) { /* ignore */ }
  }

  function csvDownload(filename, rows) {
    const esc = (v) => {
      const s = v == null ? "" : String(v);
      return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const text = "﻿" + rows.map((r) => r.map(esc).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
    const a = el("a", { href: url, download: filename });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function showError(err) {
    const main = document.getElementById("main");
    if (main) main.replaceChildren(el("div", { class: "card" }, el("h2", { text: "Something went wrong loading the data" }), el("p", { text: String(err.message || err) })));
    console.error(err);
  }

  window.Dash = {
    loadData, renderChrome, el, fmt, pct, ordinal, median, mean, rawValue, value, flag, cpiFactor, years, dollarLabel, citation, caveat,
    encodeGroup, decodeGroup, savedGroups, saveGroup, deleteGroup, resolveGroup, params, setParams,
    myCollege, rememberCollege, csvDownload, showError,
  };
})();
