"use strict";
(function () {
  const L = window.StudyLogic;
  const STORAGE_KEY = "study-dashboard:v1";
  const TIMER_KEY = "study-dashboard:timer";

  const $ = (id) => document.getElementById(id);

  // ---- state (localStorage can be unavailable, so every access is guarded) ----
  function load() {
    try {
      return L.sanitizeState(JSON.parse(localStorage.getItem(STORAGE_KEY)));
    } catch {
      return L.sanitizeState(null);
    }
  }
  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* ignore: app still works for this visit */
    }
  }
  function loadTimer() {
    try {
      const t = JSON.parse(localStorage.getItem(TIMER_KEY));
      return t && Number.isFinite(t.start) ? t : null;
    } catch {
      return null;
    }
  }
  function saveTimer(t) {
    try {
      if (t) localStorage.setItem(TIMER_KEY, JSON.stringify(t));
      else localStorage.removeItem(TIMER_KEY);
    } catch {
      /* ignore */
    }
  }

  let state = load();
  let timer = loadTimer();
  let tick = null;

  // ---- helpers ----
  function el(tag, props, children) {
    const node = document.createElement(tag);
    if (props) {
      for (const [k, v] of Object.entries(props)) {
        if (k === "text") node.textContent = v;
        else if (k === "class") node.className = v;
        else node.setAttribute(k, v);
      }
    }
    for (const c of children || []) node.append(c);
    return node;
  }
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const today = () => new Date();

  function fillCourseSelect(select, includeNone) {
    const prev = select.value;
    select.replaceChildren();
    if (includeNone || state.courses.length === 0) {
      select.append(el("option", { value: "", text: state.courses.length ? "No course" : "General" }));
    }
    for (const c of state.courses) select.append(el("option", { value: c, text: c }));
    if ([...select.options].some((o) => o.value === prev)) select.value = prev;
  }

  // ---- rendering ----
  function render() {
    const now = today();
    const week = L.minutesByDay(state.sessions, now, 7);
    const weekTotal = week.reduce((a, d) => a + d.minutes, 0);
    const todayMin = week[week.length - 1].minutes;

    $("stat-week").textContent = L.formatMinutes(weekTotal);
    $("stat-today").textContent = L.formatMinutes(todayMin);
    const s = L.streak(state.sessions, now);
    $("stat-streak").textContent = `${s} day${s === 1 ? "" : "s"}`;
    $("stat-open").textContent = String(state.tasks.filter((t) => !t.done).length);

    const pct = L.goalProgress(weekTotal, state.weeklyGoalHours);
    $("goal-fill").style.width = pct + "%";
    $("goal-pct").textContent = pct + "%";
    $("goal-meter").setAttribute("aria-valuenow", String(pct));
    $("goal-input").value = state.weeklyGoalHours;

    renderChart(week);
    renderTasks(now);
    renderCourses(now);
    for (const id of ["timer-course", "manual-course", "task-course"]) {
      fillCourseSelect($(id), id === "task-course");
    }
  }

  function renderChart(week) {
    const chart = $("chart");
    chart.replaceChildren();
    const max = Math.max(30, ...week.map((d) => d.minutes));
    week.forEach((d, i) => {
      const bar = el("div", { class: "bar" + (i === week.length - 1 ? " today" : "") });
      bar.style.height = Math.round((d.minutes / max) * 100) + "%";
      const label = L.parseDateKey(d.date).toLocaleDateString(undefined, { weekday: "short" });
      chart.append(
        el("div", { class: "bar-col" }, [
          el("span", { class: "bar-val", text: d.minutes ? L.formatMinutes(d.minutes) : "" }),
          bar,
          el("span", { class: "bar-label", text: label }),
        ])
      );
    });
  }

  function renderTasks(now) {
    const list = $("task-list");
    list.replaceChildren();
    const tasks = L.sortTasks(state.tasks, now);
    $("task-empty").hidden = tasks.length > 0;
    for (const t of tasks) {
      const status = L.taskStatus(t, now);
      const box = el("input", { type: "checkbox", "aria-label": `Mark "${t.title}" done` });
      box.checked = t.done;
      box.addEventListener("change", () => {
        t.done = box.checked;
        save();
        render();
      });
      const li = el("li", { class: t.done ? "done" : "" }, [box, el("span", { class: "task-title", text: t.title })]);
      if (t.course) li.append(el("span", { class: "task-meta", text: t.course }));
      if (t.due && !t.done) {
        const n = L.daysUntil(t.due, now);
        const text = status === "overdue" ? `${-n}d overdue` : status === "today" ? "Due today" : n === 1 ? "Tomorrow" : t.due;
        li.append(el("span", { class: "badge " + status, text }));
      }
      const del = el("button", { type: "button", class: "icon-btn", "aria-label": `Delete "${t.title}"`, text: "✕" });
      del.addEventListener("click", () => {
        state.tasks = state.tasks.filter((x) => x.id !== t.id);
        save();
        render();
      });
      li.append(del);
      list.append(li);
    }
  }

  function renderCourses(now) {
    const list = $("course-list");
    list.replaceChildren();
    for (const c of state.courses) {
      const del = el("button", { type: "button", class: "icon-btn", "aria-label": `Remove course ${c}`, text: "✕" });
      del.addEventListener("click", () => {
        state.courses = state.courses.filter((x) => x !== c);
        save();
        render();
      });
      list.append(el("li", null, [el("span", { text: c }), del]));
    }
    const totals = $("course-totals");
    totals.replaceChildren();
    const byCourse = L.minutesByCourse(state.sessions, now, 7);
    const entries = Object.entries(byCourse).sort((a, b) => b[1] - a[1]);
    if (entries.length === 0) totals.append(el("li", { class: "hint", text: "No sessions logged this week." }));
    for (const [name, mins] of entries) {
      totals.append(el("li", null, [el("span", { text: name || "General" }), el("strong", { text: L.formatMinutes(mins) })]));
    }
  }

  // ---- timer ----
  function elapsedSeconds() {
    return timer ? Math.max(0, Math.floor((Date.now() - timer.start) / 1000)) : 0;
  }
  function paintTimer() {
    const s = elapsedSeconds();
    const p = (n) => String(n).padStart(2, "0");
    $("timer-display").textContent = `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
    $("timer-toggle").textContent = timer ? "Stop" : "Start";
    $("timer-course").disabled = !!timer;
  }
  function startTick() {
    clearInterval(tick);
    tick = setInterval(paintTimer, 1000);
  }
  $("timer-toggle").addEventListener("click", () => {
    if (!timer) {
      timer = { start: Date.now(), course: $("timer-course").value };
      saveTimer(timer);
      startTick();
    } else {
      const minutes = Math.round(elapsedSeconds() / 60);
      if (minutes >= 1) {
        state.sessions.push({ date: L.dateKey(today()), course: timer.course || "", minutes });
        save();
      }
      timer = null;
      saveTimer(null);
      clearInterval(tick);
      render();
    }
    paintTimer();
  });

  // ---- forms ----
  $("manual-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const minutes = Number($("manual-minutes").value);
    const date = $("manual-date").value;
    if (!(minutes > 0 && minutes <= 1440) || !date) return;
    state.sessions.push({ date, course: $("manual-course").value, minutes: Math.round(minutes) });
    save();
    $("manual-minutes").value = "";
    render();
  });

  $("task-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const title = $("task-title").value.trim();
    if (!title) return;
    state.tasks.push({ id: uid(), title, course: $("task-course").value, due: $("task-due").value, done: false });
    save();
    $("task-title").value = "";
    $("task-due").value = "";
    render();
  });

  $("course-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = $("course-name").value.trim();
    if (name && !state.courses.includes(name)) {
      state.courses.push(name);
      save();
    }
    $("course-name").value = "";
    render();
  });

  $("goal-input").addEventListener("change", () => {
    const v = Number($("goal-input").value);
    if (v > 0 && v <= 168) {
      state.weeklyGoalHours = v;
      save();
    }
    render();
  });

  // ---- export / import ----
  $("export-btn").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = el("a", { href: url, download: `study-dashboard-${L.dateKey(today())}.json` });
    document.body.append(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });

  $("import-input").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    try {
      const next = L.sanitizeState(JSON.parse(await file.text()));
      if (!confirm("Replace your current data with this file?")) return;
      state = next;
      save();
      render();
    } catch {
      alert("That file could not be read as study dashboard data.");
    }
  });

  // ---- environment label (from the server's health endpoint) ----
  fetch("/healthz")
    .then((r) => r.json())
    .then((j) => ($("env-label").textContent = j.environment))
    .catch(() => ($("env-label").textContent = "unknown"));

  $("manual-date").value = L.dateKey(today());
  render();
  paintTimer();
  if (timer) startTick();
})();
