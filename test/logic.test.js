"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../public/logic.js");

const TODAY = new Date(2026, 10, 9); // Mon 9 Nov 2026

test("dateKey and parseDateKey round-trip", () => {
  assert.equal(L.dateKey(TODAY), "2026-11-09");
  assert.equal(L.dateKey(L.parseDateKey("2026-01-05")), "2026-01-05");
});

test("daysUntil counts calendar days", () => {
  assert.equal(L.daysUntil("2026-11-09", TODAY), 0);
  assert.equal(L.daysUntil("2026-11-12", TODAY), 3);
  assert.equal(L.daysUntil("2026-11-08", TODAY), -1);
});

test("daysUntil is stable across the daylight-saving change (Nov 1 2026)", () => {
  assert.equal(L.daysUntil("2026-11-09", new Date(2026, 9, 30)), 10);
});

test("taskStatus", () => {
  assert.equal(L.taskStatus({ done: true, due: "2020-01-01" }, TODAY), "done");
  assert.equal(L.taskStatus({ done: false, due: "" }, TODAY), "open");
  assert.equal(L.taskStatus({ done: false, due: "2026-11-08" }, TODAY), "overdue");
  assert.equal(L.taskStatus({ done: false, due: "2026-11-09" }, TODAY), "today");
  assert.equal(L.taskStatus({ done: false, due: "2026-11-12" }, TODAY), "soon");
  assert.equal(L.taskStatus({ done: false, due: "2026-11-13" }, TODAY), "open");
});

test("sortTasks: earliest due first, undated last, done at the bottom", () => {
  const tasks = [
    { id: "a", due: "", done: false },
    { id: "b", due: "2026-11-20", done: false },
    { id: "c", due: "2026-11-10", done: true },
    { id: "d", due: "2026-11-05", done: false },
  ];
  assert.deepEqual(L.sortTasks(tasks, TODAY).map((t) => t.id), ["d", "b", "a", "c"]);
  assert.equal(tasks[0].id, "a", "input is not mutated");
});

test("minutesByDay returns 7 zero-filled days, oldest first, and ignores older sessions", () => {
  const sessions = [
    { date: "2026-11-09", course: "A", minutes: 30 },
    { date: "2026-11-09", course: "B", minutes: 15 },
    { date: "2026-11-05", course: "A", minutes: 60 },
    { date: "2026-10-01", course: "A", minutes: 999 },
  ];
  const out = L.minutesByDay(sessions, TODAY, 7);
  assert.equal(out.length, 7);
  assert.equal(out[0].date, "2026-11-03");
  assert.equal(out[6].date, "2026-11-09");
  assert.equal(out[6].minutes, 45);
  assert.equal(out.find((d) => d.date === "2026-11-05").minutes, 60);
  assert.equal(out.reduce((a, d) => a + d.minutes, 0), 105);
});

test("minutesByCourse sums only the window", () => {
  const sessions = [
    { date: "2026-11-09", course: "A", minutes: 30 },
    { date: "2026-11-04", course: "A", minutes: 20 },
    { date: "2026-11-02", course: "A", minutes: 500 }, // 8 days ago
    { date: "2026-11-08", course: "B", minutes: 10 },
  ];
  assert.deepEqual(L.minutesByCourse(sessions, TODAY, 7), { A: 50, B: 10 });
});

test("streak", () => {
  const s = (date) => ({ date, course: "", minutes: 10 });
  assert.equal(L.streak([], TODAY), 0);
  assert.equal(L.streak([s("2026-11-09"), s("2026-11-08"), s("2026-11-07")], TODAY), 3);
  // Nothing yet today: the streak from yesterday still counts.
  assert.equal(L.streak([s("2026-11-08"), s("2026-11-07")], TODAY), 2);
  // A gap breaks it.
  assert.equal(L.streak([s("2026-11-09"), s("2026-11-07")], TODAY), 1);
  assert.equal(L.streak([s("2026-11-05")], TODAY), 0);
});

test("formatMinutes", () => {
  assert.equal(L.formatMinutes(0), "0m");
  assert.equal(L.formatMinutes(45), "45m");
  assert.equal(L.formatMinutes(60), "1h");
  assert.equal(L.formatMinutes(95), "1h 35m");
});

test("goalProgress caps at 100 and handles a bad goal", () => {
  assert.equal(L.goalProgress(300, 10), 50);
  assert.equal(L.goalProgress(1200, 10), 100);
  assert.equal(L.goalProgress(100, 0), 0);
});

test("sanitizeState rejects junk and keeps valid data", () => {
  assert.deepEqual(L.sanitizeState(null), { courses: [], tasks: [], sessions: [], weeklyGoalHours: 10 });
  const s = L.sanitizeState({
    courses: ["Psych", "", 5],
    tasks: [{ title: "Essay", due: "not-a-date", done: 1 }, { nope: true }],
    sessions: [
      { date: "2026-11-09", course: "Psych", minutes: 30 },
      { date: "2026-11-09", course: "x", minutes: -5 },
      { date: "bad", minutes: 10 },
      { date: "2026-11-09", minutes: 99999 },
    ],
    weeklyGoalHours: 500,
  });
  assert.deepEqual(s.courses, ["Psych", "5"]);
  assert.equal(s.tasks.length, 1);
  assert.equal(s.tasks[0].due, "");
  assert.equal(s.tasks[0].done, true);
  assert.equal(s.sessions.length, 1);
  assert.equal(s.weeklyGoalHours, 10);
});
