"use strict";
// Pure functions (no DOM) so they can be unit tested with `npm test`.
(function (root) {
  const DAY_MS = 86400000;

  function dateKey(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  // Midnight local time for a "YYYY-MM-DD" string.
  function parseDateKey(key) {
    const [y, m, d] = key.split("-").map(Number);
    return new Date(y, m - 1, d);
  }

  function daysUntil(dueKey, today) {
    const t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    return Math.round((parseDateKey(dueKey) - t) / DAY_MS);
  }

  function taskStatus(task, today) {
    if (task.done) return "done";
    if (!task.due) return "open";
    const n = daysUntil(task.due, today);
    if (n < 0) return "overdue";
    if (n === 0) return "today";
    if (n <= 3) return "soon";
    return "open";
  }

  // Overdue first, then by due date, undated last; done tasks at the bottom.
  function sortTasks(tasks, today) {
    return [...tasks].sort((a, b) => {
      if (a.done !== b.done) return a.done ? 1 : -1;
      if (!a.due && !b.due) return 0;
      if (!a.due) return 1;
      if (!b.due) return -1;
      return a.due < b.due ? -1 : a.due > b.due ? 1 : 0;
    });
  }

  // Minutes studied per day for the last `days` days ending today (oldest first).
  function minutesByDay(sessions, today, days) {
    const out = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
      out.push({ date: dateKey(d), minutes: 0 });
    }
    const index = new Map(out.map((o) => [o.date, o]));
    for (const s of sessions) {
      const bucket = index.get(s.date);
      if (bucket) bucket.minutes += s.minutes;
    }
    return out;
  }

  function minutesByCourse(sessions, today, days) {
    const first = dateKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() - (days - 1)));
    const last = dateKey(today);
    const totals = {};
    for (const s of sessions) {
      if (s.date >= first && s.date <= last) {
        totals[s.course] = (totals[s.course] || 0) + s.minutes;
      }
    }
    return totals;
  }

  // Consecutive days (ending today, or yesterday if nothing yet today) with any study.
  function streak(sessions, today) {
    const days = new Set(sessions.filter((s) => s.minutes > 0).map((s) => s.date));
    let cursor = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    if (!days.has(dateKey(cursor))) cursor.setDate(cursor.getDate() - 1);
    let n = 0;
    while (days.has(dateKey(cursor))) {
      n++;
      cursor.setDate(cursor.getDate() - 1);
    }
    return n;
  }

  function formatMinutes(total) {
    const m = Math.max(0, Math.round(total));
    const h = Math.floor(m / 60);
    const r = m % 60;
    if (h === 0) return `${r}m`;
    return r === 0 ? `${h}h` : `${h}h ${r}m`;
  }

  function goalProgress(weekMinutes, goalHours) {
    if (!goalHours || goalHours <= 0) return 0;
    return Math.min(100, Math.round((weekMinutes / (goalHours * 60)) * 100));
  }

  // Validates imported JSON so a bad file can't break the app.
  function sanitizeState(raw) {
    const s = raw && typeof raw === "object" ? raw : {};
    const str = (v, max) => String(v == null ? "" : v).slice(0, max);
    const courses = Array.isArray(s.courses)
      ? s.courses.map((c) => str(c, 40)).filter(Boolean).slice(0, 30)
      : [];
    const tasks = Array.isArray(s.tasks)
      ? s.tasks
          .filter((t) => t && typeof t === "object" && t.title)
          .slice(0, 500)
          .map((t) => ({
            id: str(t.id, 40) || String(Math.random()).slice(2),
            title: str(t.title, 120),
            course: str(t.course, 40),
            due: /^\d{4}-\d{2}-\d{2}$/.test(t.due) ? t.due : "",
            done: !!t.done,
          }))
      : [];
    const sessions = Array.isArray(s.sessions)
      ? s.sessions
          .filter(
            (x) =>
              x &&
              /^\d{4}-\d{2}-\d{2}$/.test(x.date) &&
              Number.isFinite(x.minutes) &&
              x.minutes > 0 &&
              x.minutes <= 1440
          )
          .slice(0, 5000)
          .map((x) => ({ date: x.date, course: str(x.course, 40), minutes: Math.round(x.minutes) }))
      : [];
    const goal = Number(s.weeklyGoalHours);
    return {
      courses,
      tasks,
      sessions,
      weeklyGoalHours: Number.isFinite(goal) && goal > 0 && goal <= 168 ? goal : 10,
    };
  }

  const api = {
    dateKey,
    parseDateKey,
    daysUntil,
    taskStatus,
    sortTasks,
    minutesByDay,
    minutesByCourse,
    streak,
    formatMinutes,
    goalProgress,
    sanitizeState,
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.StudyLogic = api;
})(typeof self !== "undefined" ? self : this);
