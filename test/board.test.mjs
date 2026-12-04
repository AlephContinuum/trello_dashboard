import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanBoard, moveCard, demoBoard, boardAsText, cardStatus, isDoneList, renameList, addDays, todayLocal, ValidationError } from "../lib/board.js";

const TODAY = "2026-12-03";

test("cardStatus: overdue, due soon, behind plan, and never in Done", () => {
  const s = (card, done = false) => cardStatus(card, done, TODAY);
  assert.deepEqual(s({ dueDate: "2026-12-02" }), { overdue: true, dueSoon: false, behindPlan: false });
  assert.deepEqual(s({ dueDate: "2026-12-03" }), { overdue: false, dueSoon: true, behindPlan: false }); // due today
  assert.deepEqual(s({ dueDate: "2026-12-05" }), { overdue: false, dueSoon: true, behindPlan: false }); // 2 days away
  assert.deepEqual(s({ dueDate: "2026-12-06" }), { overdue: false, dueSoon: false, behindPlan: false });
  assert.deepEqual(s({ targetDate: "2026-12-01" }), { overdue: false, dueSoon: false, behindPlan: true });
  assert.deepEqual(s({ dueDate: "2026-11-01", targetDate: "2026-10-01" }, true), { overdue: false, dueSoon: false, behindPlan: false });
  assert.deepEqual(s({}), { overdue: false, dueSoon: false, behindPlan: false });
});

test("dates: addDays crosses months and years, todayLocal uses local time", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
  assert.equal(todayLocal(new Date(2026, 0, 5, 23, 59)), "2026-01-05");
});

test("cleanBoard checks priority and dates, and keeps the Done flag", () => {
  const board = (card, list = {}) => ({ title: "B", lists: [{ id: "l1", title: "L", cards: [{ id: "c1", title: "C", ...card }], ...list }] });
  const out = cleanBoard(board({ priority: "urgent", dueDate: "2026-12-31", targetDate: "" })).lists[0];
  assert.deepEqual(out.cards[0], { id: "c1", title: "C", description: "", priority: "urgent", targetDate: "", dueDate: "2026-12-31", assignee: "" });
  assert.equal(out.isDone, false);
  for (const bad of [{ priority: "panic" }, { dueDate: "2026-02-31" }, { dueDate: "31/12/2026" }, { targetDate: 20261231 }]) {
    assert.throws(() => cleanBoard(board(bad)), ValidationError);
  }
  assert.equal(cleanBoard(board({}, { isDone: true })).lists[0].isDone, true);
  // Boards saved before the flag existed: a list called "Done" still counts as done
  assert.equal(isDoneList({ title: " done " }), true);
  assert.equal(isDoneList({ title: "Done", isDone: false }), false);
  // Renaming: the mark follows the name "Done", and a hand-set mark survives other renames
  assert.equal(renameList({ title: "Done", isDone: true }, "Code Review").isDone, false);
  assert.equal(renameList({ title: "Review", isDone: false }, " done ").isDone, true);
  assert.equal(renameList({ title: "Shipped", isDone: true }, "Shipped v2").isDone, true);
  assert.equal(renameList({ title: "To do", isDone: false }, "Doing").isDone, false);
});

test("boardAsText gives the AI today's date, tags and warnings", () => {
  const text = boardAsText(demoBoard(() => `x${Math.random()}`, TODAY), 12000, TODAY);
  assert.ok(text.startsWith("Today is 2026-12-03."));
  assert.match(text, /Fix mobile layout bugs \[URGENT, due 2026-12-02, OVERDUE\]/);
  assert.match(text, /Prepare launch email \[URGENT, due 2026-12-04, DUE SOON\]/);
  assert.match(text, /Design landing page \[due 2026-12-07, target 2026-12-02, BEHIND PLAN\]/);
  assert.match(text, /List "Done" \(finished work\)/);
});

test("boardAsText is capped for the AI", () => {
  const card = { id: "c", title: "t".repeat(300), description: "d".repeat(5000) };
  const big = { lists: [{ id: "l", title: "L", cards: Array(200).fill(card) }] };
  const text = boardAsText(big);
  assert.ok(text.length < 12100 && text.endsWith("too long to send in full]"));
  assert.ok(!boardAsText(demoBoard(() => "x")).includes("cut off"));
});

let n = 0;
const newId = () => `id${n++}`;

test("demo board passes validation", () => {
  const board = demoBoard(newId, TODAY);
  assert.deepEqual(cleanBoard(board), board);
});

test("rejects bad input", () => {
  const ok = { title: "B", lists: [{ id: "l1", title: "L", cards: [{ id: "c1", title: "C" }] }] };
  assert.equal(cleanBoard(ok).lists[0].cards[0].description, "");
  const bad = [
    null,
    { title: "", lists: [] },
    { title: "B", lists: "x" },
    { title: "B", lists: [{ id: "l1", title: "L", cards: [{ id: "l1", title: "C" }] }] }, // duplicate id
    { title: "B", lists: [{ id: "bad id!", title: "L", cards: [] }] },
    { title: "B", lists: [{ id: "l1", title: "L", cards: [{ id: "c1", title: "C", description: 5 }] }] },
  ];
  for (const input of bad) assert.throws(() => cleanBoard(input), ValidationError);
});

test("strips unknown fields", () => {
  const out = cleanBoard({ title: " B ", owner: "x", lists: [{ id: "l1", title: "L", evil: 1, cards: [] }] });
  assert.deepEqual(out, { title: "B", lists: [{ id: "l1", title: "L", isDone: false, cards: [] }] });
});

test("moveCard moves between lists and within a list", () => {
  const lists = [
    { id: "a", title: "A", cards: [{ id: "1" }, { id: "2" }] },
    { id: "b", title: "B", cards: [{ id: "3" }] },
  ];
  const moved = moveCard(lists, { listId: "a", index: 0 }, { listId: "b", index: 1 });
  assert.deepEqual(moved.map((l) => l.cards.map((c) => c.id)), [["2"], ["3", "1"]]);
  assert.deepEqual(lists[0].cards.map((c) => c.id), ["1", "2"]); // input untouched

  const reordered = moveCard(lists, { listId: "a", index: 0 }, { listId: "a", index: 1 });
  assert.deepEqual(reordered[0].cards.map((c) => c.id), ["2", "1"]);
});
