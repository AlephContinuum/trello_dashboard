import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanBoard, moveCard, demoBoard, boardAsText, ValidationError } from "../lib/board.js";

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
  const board = demoBoard(newId);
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
  assert.deepEqual(out, { title: "B", lists: [{ id: "l1", title: "L", cards: [] }] });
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
