// Groups: build, save and share custom comparison groups (browser only).
(function () {
  "use strict";
  const D = window.Dash, el = D.el;
  D.loadData().then(init).catch(D.showError);

  const REGION = { cook: "Cook County", collar: "Collar counties", downstate: "Downstate" };

  function init(data) {
    D.renderChrome("groups.html", data);
    const chosen = new Map(); // id -> reason
    const nameIn = document.getElementById("g-name");
    const peerSel = document.getElementById("g-filter-peer");
    const regionSel = document.getElementById("g-filter-region");
    const search = document.getElementById("g-search");
    const status = document.getElementById("g-status");

    ["I", "II", "III", "IV", "V", "VI", "VII"].forEach((p) => peerSel.append(el("option", { value: p, text: "Peer group " + p })));
    Object.entries(REGION).forEach(([k, v]) => regionSel.append(el("option", { value: k, text: v })));

    // Start from a group passed in the link (?g=...), if any.
    const incoming = D.params().get("g");
    if (incoming) {
      const g = D.decodeGroup(incoming, data);
      if (g) load(g);
    }

    function load(g) {
      chosen.clear();
      g.members.forEach((x) => chosen.set(x.id, x.why || ""));
      nameIn.value = g.name;
      renderList();
    }

    function renderList() {
      const q = search.value.trim().toLowerCase();
      const items = data.colleges.filter((c) =>
        chosen.has(c.id) ||
        ((!peerSel.value || c.peer_group === peerSel.value) &&
         (!regionSel.value || c.region === regionSel.value) &&
         (!q || c.name.toLowerCase().includes(q) || c.county.toLowerCase().includes(q))));
      document.getElementById("g-count").textContent = chosen.size + " selected · showing " + items.length + " of " + data.colleges.length + " colleges (selected colleges always show)";
      document.getElementById("g-list").replaceChildren(...items.map((c) => {
        const box = el("input", { type: "checkbox", id: "c-" + c.id, checked: chosen.has(c.id) });
        const why = el("input", { type: "text", maxlength: 200, "aria-label": "Why " + c.name + " is in this group",
          placeholder: "Why it belongs, e.g. adjacent district", value: chosen.get(c.id) || "", disabled: !chosen.has(c.id) });
        box.addEventListener("change", () => {
          if (box.checked) chosen.set(c.id, why.value); else chosen.delete(c.id);
          why.disabled = !box.checked;
          if (box.checked) why.focus();
          document.getElementById("g-count").textContent = chosen.size + " selected";
        });
        why.addEventListener("input", () => { if (chosen.has(c.id)) chosen.set(c.id, why.value); });
        return el("li", {},
          el("label", { for: "c-" + c.id }, box, el("span", {}, c.name,
            el("span", { class: "meta", text: "Peer group " + c.peer_group + " · " + REGION[c.region] + " · " + c.county + " County" +
              (c.colleges.length > 1 ? " · " + c.colleges.length + " colleges: " + c.colleges.join(", ") : "") }))),
          el("span", { class: "meta", text: c.city }),
          why);
      }));
    }

    function current() {
      return { name: nameIn.value.trim(), members: Array.from(chosen, ([id, why]) => ({ id, why: why.trim() })) };
    }

    function save() {
      const g = current();
      if (!g.name) { status.textContent = "Give the group a name first."; nameIn.focus(); return null; }
      if (g.members.length < 2) { status.textContent = "Pick at least two colleges."; return null; }
      const missing = g.members.filter((x) => !x.why).length;
      const v = D.saveGroup(g);
      status.textContent = "Saved “" + g.name + "” as version " + v.version + "." + (missing ? " " + missing + " college" + (missing > 1 ? "s have" : " has") + " no reason yet." : "");
      renderSaved();
      return v;
    }

    document.getElementById("g-save").addEventListener("click", save);
    document.getElementById("g-open").addEventListener("click", () => {
      const v = save();
      if (v) location.href = "compare.html?group=custom&g=" + D.encodeGroup(v);
    });
    document.getElementById("g-clear").addEventListener("click", () => { chosen.clear(); nameIn.value = ""; status.textContent = ""; renderList(); });
    [peerSel, regionSel].forEach((s) => s.addEventListener("change", renderList));
    search.addEventListener("input", renderList);

    function renderSaved() {
      const list = D.savedGroups();
      const box = document.getElementById("saved-list");
      if (!list.length) { box.replaceChildren(el("p", { class: "muted", style: "margin:0", text: "No saved groups in this browser yet." })); return; }
      box.replaceChildren(el("ul", { class: "college-list" }, list.map((s) => {
        const v = s.versions[s.versions.length - 1];
        return el("li", { style: "grid-template-columns:minmax(0,1fr) auto" },
          el("div", {},
            el("b", { text: s.name }),
            el("span", { class: "meta", text: v.members.length + " colleges · version " + v.version + ", saved " + v.saved +
              (s.versions.length > 1 ? " · " + (s.versions.length - 1) + " earlier version" + (s.versions.length > 2 ? "s" : "") + " kept" : "") }),
            el("span", { class: "meta", text: v.members.map((x) => data.collegeById[x.id] ? data.collegeById[x.id].short_name : x.id).join(", ") })),
          el("div", { style: "display:flex;flex-wrap:wrap;gap:8px" },
            el("a", { class: "btn small", href: "compare.html?group=custom&g=" + D.encodeGroup(v) }, "Compare"),
            el("button", { type: "button", class: "btn small", onclick: () => { load(v); nameIn.focus(); } }, "Edit"),
            el("button", { type: "button", class: "btn small", onclick: () => {
              D.deleteGroup(s.name); renderSaved(); status.textContent = "Deleted “" + s.name + "” from this browser.";
            } }, "Delete")));
      })));
    }

    renderSaved();
    renderList();
  }
})();
