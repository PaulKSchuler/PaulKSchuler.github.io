/* Wall of appreciation
   A world map shaded by how many approved entries each country has, a list of
   entries for the selected country, and a form to add one. Entries live in
   Supabase (see supabase/setup.sql) and only approved ones are readable.
   Without a configured database the page shows a few example entries. */
(function () {
	"use strict";

	var cfg = window.WALL_CONFIG || {};
	var live = !!(cfg.url && cfg.key && cfg.url.indexOf("YOUR-PROJECT") < 0 && cfg.key.indexOf("YOUR-") < 0);
	var API = live ? cfg.url.replace(/\/+$/, "") + "/rest/v1/appreciations" : null;

	var NS = "http://www.w3.org/2000/svg";
	var mapEl = document.getElementById("wall-map");
	var panel = document.getElementById("wall-panel");
	var latest = document.getElementById("wall-latest");
	var jump = document.getElementById("wall-jump");
	var form = document.getElementById("wall-form");
	var tip = document.getElementById("wall-tip");
	var note = document.getElementById("wall-mode");
	if (!mapEl || !form) return;

	var world = null, entries = [], byCountry = {}, names = {}, pathEls = {};
	var selected = null, showAll = false, lastSent = 0;

	var DEMO = [
		{ id: 1, text: "Tap water you can drink straight from the tap, and it tastes of the hills.", country_id: "826", from_country_id: "276", created_at: "2026-11-02T10:00:00Z" },
		{ id: 2, text: "Tomatoes that taste of something.", country_id: "724", from_country_id: "826", created_at: "2026-11-05T10:00:00Z" },
		{ id: 3, text: "Trains that leave when the timetable says they will.", country_id: "756", from_country_id: null, created_at: "2026-11-09T10:00:00Z" },
		{ id: 4, text: "Strangers who chat to you at the bus stop.", country_id: "826", from_country_id: "752", created_at: "2026-11-12T10:00:00Z" },
		{ id: 5, text: "Bread. Real bread, from a bakery on every corner.", country_id: "276", from_country_id: "250", created_at: "2026-11-15T10:00:00Z" },
		{ id: 6, text: "Long summer evenings that nobody wants to end.", country_id: "752", from_country_id: "724", created_at: "2026-11-20T10:00:00Z" }
	];

	function el(tag, cls, text) {
		var e = document.createElement(tag);
		if (cls) e.className = cls;
		if (text != null) e.textContent = text;
		return e;
	}
	function plural(n, w) { return n + " " + w + (n === 1 ? "" : "s"); }
	function nameOf(id) { return names[id] || "Unknown country"; }
	function fmtDate(iso) {
		var d = new Date(iso);
		return isNaN(d) ? "" : d.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
	}

	/* ---------- data ---------- */
	function index() {
		byCountry = {};
		entries.forEach(function (e) { (byCountry[e.country_id] = byCountry[e.country_id] || []).push(e); });
	}

	function loadEntries() {
		if (!live) { entries = DEMO.slice(); return Promise.resolve(); }
		var url = API + "?select=id,text,country_id,from_country_id,created_at&order=created_at.desc&limit=2000";
		return fetch(url, { headers: { apikey: cfg.key } }).then(function (r) {
			if (!r.ok) throw new Error("HTTP " + r.status);
			return r.json();
		}).then(function (rows) { entries = rows; });
	}

	/* ---------- map ---------- */
	function buildMap() {
		var svg = document.createElementNS(NS, "svg");
		svg.setAttribute("viewBox", "0 0 " + world.width + " " + world.height);
		svg.setAttribute("role", "img");
		svg.setAttribute("aria-label", "World map. Countries with entries are shaded. Use the country menu below to browse by keyboard.");
		svg.setAttribute("class", "wall-svg");
		var g = document.createElementNS(NS, "g");
		world.countries.forEach(function (c) {
			var p = document.createElementNS(NS, "path");
			p.setAttribute("d", c.d);
			p.setAttribute("class", "wall-country" + (c.id ? "" : " inert"));
			if (c.id) {
				p.setAttribute("data-id", c.id);
				pathEls[c.id] = p;
			}
			g.appendChild(p);
		});
		svg.appendChild(g);
		mapEl.innerHTML = "";
		mapEl.appendChild(svg);

		svg.addEventListener("click", function (ev) {
			var id = ev.target.getAttribute && ev.target.getAttribute("data-id");
			if (id) select(id, false);
		});
		svg.addEventListener("mousemove", function (ev) {
			var id = ev.target.getAttribute && ev.target.getAttribute("data-id");
			if (!id) { tip.classList.remove("visible"); return; }
			var n = (byCountry[id] || []).length;
			tip.textContent = nameOf(id) + (n ? " · " + plural(n, "entry").replace("entrys", "entries") : "");
			var box = mapEl.getBoundingClientRect();
			tip.style.left = Math.min(ev.clientX - box.left + 12, box.width - 160) + "px";
			tip.style.top = (ev.clientY - box.top + 14) + "px";
			tip.classList.add("visible");
		});
		svg.addEventListener("mouseleave", function () { tip.classList.remove("visible"); });
	}

	function shade() {
		var max = 0;
		Object.keys(byCountry).forEach(function (k) { max = Math.max(max, byCountry[k].length); });
		Object.keys(pathEls).forEach(function (id) {
			var n = (byCountry[id] || []).length, p = pathEls[id];
			p.classList.toggle("has", n > 0);
			p.style.fillOpacity = n ? (0.35 + 0.65 * Math.log(1 + n) / Math.log(1 + max)).toFixed(2) : "";
		});
	}

	/* ---------- panel and lists ---------- */
	function entryItem(e, showTarget) {
		var li = el("li", "wall-entry");
		li.appendChild(el("p", "wall-text", e.text));
		var meta = [];
		if (showTarget) meta.push("About " + nameOf(e.country_id));
		if (e.from_country_id) meta.push("from " + nameOf(e.from_country_id));
		var d = fmtDate(e.created_at);
		if (d) meta.push(d);
		li.appendChild(el("p", "wall-meta", meta.join(" · ")));
		return li;
	}

	function renderPanel() {
		panel.innerHTML = "";
		if (!selected) {
			panel.appendChild(el("p", "muted", "Click a country on the map, or pick one from the menu, to read what people appreciate about it."));
			return;
		}
		var list = byCountry[selected] || [];
		var h = el("h3", null, nameOf(selected));
		panel.appendChild(h);
		if (!list.length) {
			panel.appendChild(el("p", "muted", "Nothing here yet."));
		} else {
			var ul = el("ul", "wall-entries");
			list.forEach(function (e) { ul.appendChild(entryItem(e, false)); });
			panel.appendChild(ul);
		}
		var b = el("button", "button small", "Add something about " + nameOf(selected));
		b.type = "button";
		b.addEventListener("click", function () {
			form.elements.country.value = selected;
			form.scrollIntoView({ behavior: "smooth", block: "center" });
			form.elements.text.focus({ preventScroll: true });
		});
		panel.appendChild(b);
	}

	function renderLatest() {
		latest.innerHTML = "";
		if (!entries.length) { latest.appendChild(el("li", "muted", "No entries yet. Be the first.")); return; }
		var shown = showAll ? entries : entries.slice(0, 8);
		shown.forEach(function (e) { latest.appendChild(entryItem(e, true)); });
		var more = document.getElementById("wall-more");
		more.hidden = entries.length <= 8 || showAll;
	}

	function renderJump() {
		var ids = Object.keys(byCountry).sort(function (a, b) { return nameOf(a).localeCompare(nameOf(b)); });
		jump.innerHTML = "";
		var first = el("option", null, ids.length ? "Choose a country" : "No entries yet");
		first.value = "";
		jump.appendChild(first);
		ids.forEach(function (id) {
			var o = el("option", null, nameOf(id) + " (" + byCountry[id].length + ")");
			o.value = id;
			jump.appendChild(o);
		});
		jump.disabled = !ids.length;
		jump.value = selected && byCountry[selected] ? selected : "";
	}

	function select(id, fromMenu) {
		selected = id || null;
		Object.keys(pathEls).forEach(function (k) { pathEls[k].classList.toggle("selected", k === selected); });
		if (!fromMenu && jump) jump.value = byCountry[selected] ? selected : "";
		renderPanel();
	}

	function render() {
		index(); shade(); renderJump(); renderLatest(); renderPanel();
		document.getElementById("wall-count").textContent =
			entries.length ? plural(entries.length, "appreciation") + " from " + plural(Object.keys(byCountry).length, "country").replace("countrys", "countries") : "";
	}

	/* ---------- form ---------- */
	function fillSelect(sel, optionalLabel) {
		sel.innerHTML = "";
		var first = el("option", null, optionalLabel);
		first.value = "";
		sel.appendChild(first);
		world.countries.filter(function (c) { return c.id; }).forEach(function (c) {
			var o = el("option", null, c.name);
			o.value = c.id;
			sel.appendChild(o);
		});
	}

	function status(msg, kind) {
		var s = document.getElementById("wall-status");
		s.textContent = msg;
		s.className = "wall-status " + (kind || "");
	}

	var textField = form.elements.text, counter = document.getElementById("wall-chars");
	textField.addEventListener("input", function () { counter.textContent = textField.value.length + " / 200"; });

	form.addEventListener("submit", function (ev) {
		ev.preventDefault();
		if (form.elements.website.value) { status("Thank you. Your note is waiting to be read.", "ok"); form.reset(); return; } // honeypot
		var text = textField.value.replace(/\s+/g, " ").trim();
		var country = form.elements.country.value, from = form.elements.from.value || null;
		if (text.length < 3) return status("Please write a few words.", "bad");
		if (!country) return status("Please choose the country you appreciate.", "bad");
		if (/(https?:\/\/|www\.)/i.test(text)) return status("Please leave out links.", "bad");
		if (!live) return status("This is a preview. Submissions are not connected yet.", "bad");
		if (Date.now() - lastSent < 20000) return status("Please wait a moment before sending another.", "bad");

		var btn = form.querySelector("button[type=submit]");
		btn.disabled = true;
		status("Sending…");
		fetch(API, {
			method: "POST",
			headers: { apikey: cfg.key, "Content-Type": "application/json", Prefer: "return=minimal" },
			body: JSON.stringify({ text: text, country_id: country, from_country_id: from })
		}).then(function (r) {
			if (!r.ok) throw new Error("HTTP " + r.status);
			lastSent = Date.now();
			form.reset(); counter.textContent = "0 / 200";
			status("Thank you. I read every note before it appears on the map.", "ok");
		}).catch(function () {
			status("That did not work. Please try again in a few minutes.", "bad");
		}).then(function () { btn.disabled = false; });
	});

	document.getElementById("wall-more").addEventListener("click", function () { showAll = true; renderLatest(); });
	jump.addEventListener("change", function () { select(jump.value, true); });

	/* ---------- start ---------- */
	if (!live) {
		note.hidden = false;
		note.textContent = "Preview mode. The entries below are examples and the form is not connected yet.";
	}
	fetch("../data/world.json").then(function (r) { return r.json(); }).then(function (w) {
		world = w;
		w.countries.forEach(function (c) { if (c.id) names[c.id] = c.name; });
		buildMap();
		fillSelect(form.elements.country, "Choose a country");
		fillSelect(form.elements.from, "Prefer not to say");
		return loadEntries().catch(function () {
			entries = [];
			note.hidden = false;
			note.textContent = "The entries could not be loaded right now. Please try again later.";
		});
	}).then(render).catch(function () {
		mapEl.innerHTML = "";
		mapEl.appendChild(el("p", "muted", "The map could not be loaded. Please try again later."));
	});
})();
