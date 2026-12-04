import { test } from "node:test";
import assert from "node:assert/strict";
import { parseAiText, parseInline, sectionTone, tagTone } from "../lib/aiFormat.js";

test("parseAiText splits a board summary into headings and items", () => {
  const blocks = parseAiText(
    "Overall progress: 3 cards, 1 done.\n\nDone:\n- **Buy domain**\nRisks:\n- **Fix login** [URGENT, due 2026-12-03, OVERDUE]\nNext: none"
  );
  assert.deepEqual(
    blocks.map((b) => [b.kind, b.label ?? null, b.tone ?? null]),
    [
      ["heading", "Overall progress", "summary"],
      ["heading", "Done", "done"],
      ["item", null, null],
      ["heading", "Risks", "risk"],
      ["item", null, null],
      ["heading", "Next", "next"],
    ]
  );
  assert.equal(blocks[0].rest[0].v, "3 cards, 1 done.");
  assert.deepEqual(blocks[4].inline, [
    { t: "bold", v: "Fix login" },
    { t: "text", v: " " },
    { t: "tag", v: "URGENT", tone: "danger" },
    { t: "tag", v: "due Dec 3", tone: "quiet" },
    { t: "tag", v: "OVERDUE", tone: "danger" },
  ]);
  assert.equal(blocks[5].rest[0].v, "none");
});

test("parseAiText copes with markdown leftovers and plain sentences", () => {
  const blocks = parseAiText("## Plan for today\n* first thing\n1. second thing\nDo the hosting card first: it is overdue and blocks launch.\nMeet at 10:30 with design");
  assert.equal(blocks[0].kind, "heading");
  assert.equal(blocks[0].label, "Plan for today");
  assert.equal(blocks[1].kind, "item");
  assert.equal(blocks[2].kind, "item");
  // A long clause before a colon, or a time like 10:30, is not a heading
  assert.equal(blocks[3].kind, "text");
  assert.equal(blocks[4].kind, "text");
});

test("parseInline drops stray asterisks and keeps unknown text as is", () => {
  assert.deepEqual(parseInline("a *loose* star"), [{ t: "text", v: "a loose star" }]);
  assert.deepEqual(parseInline(""), []);
});

test("tones for tags and section labels", () => {
  assert.equal(tagTone("DUE SOON"), "warning");
  assert.equal(tagTone("BEHIND PLAN"), "plan");
  assert.equal(tagTone("LOW"), "info");
  assert.equal(tagTone("target 2026-12-01"), "quiet");
  assert.equal(sectionTone("In progress"), "progress");
  assert.equal(sectionTone("Team"), "team");
  assert.equal(sectionTone("Aanvi Sharma (Design)"), "group");
});
