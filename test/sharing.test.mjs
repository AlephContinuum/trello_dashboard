import { test } from "node:test";
import assert from "node:assert/strict";
import { roleOf, can } from "../lib/access.js";
import { cleanBoard, myWorkAsText, isMine, viewerDay, ValidationError } from "../lib/board.js";
import { cleanChat } from "../lib/ai.js";

const OWNER = "a".repeat(24);
const MEMBER = "b".repeat(24);
const VIEWER = "c".repeat(24);
const STRANGER = "d".repeat(24);
const board = { owner: OWNER, members: [{ user: MEMBER, role: "member" }, { user: VIEWER, role: "viewer" }] };

test("roleOf: owner, member, viewer, and nobody else", () => {
  assert.equal(roleOf(board, OWNER), "owner");
  assert.equal(roleOf(board, MEMBER), "member");
  assert.equal(roleOf(board, VIEWER), "viewer");
  assert.equal(roleOf(board, STRANGER), null);
  assert.equal(roleOf(board, null), null);
  assert.equal(roleOf({ owner: OWNER }, MEMBER), null); // old boards have no members field
});

test("can: who may view, edit and manage", () => {
  const table = {
    owner: { view: true, edit: true, manage: true },
    member: { view: true, edit: true, manage: false },
    viewer: { view: true, edit: false, manage: false },
    null: { view: false, edit: false, manage: false },
  };
  for (const [role, actions] of Object.entries(table)) {
    for (const [action, allowed] of Object.entries(actions)) {
      assert.equal(can(role === "null" ? null : role, action), allowed, `${role} ${action}`);
    }
  }
  assert.throws(() => can("owner", "delete-everything")); // a typo must not quietly allow
});

test("cleanBoard: assignee must be a user on the board", () => {
  const withAssignee = (assignee) => ({ title: "B", lists: [{ id: "l", title: "L", cards: [{ id: "c", title: "C", assignee }] }] });
  const onBoard = new Set([OWNER, MEMBER]);
  const out = (a) => cleanBoard(withAssignee(a), onBoard).lists[0].cards[0].assignee;
  assert.equal(out(MEMBER), MEMBER);
  assert.equal(out(""), "");
  assert.equal(out(STRANGER), ""); // removed from the board: unassigned, save still works
  for (const bad of ["nope", 5, { $gt: "" }]) assert.throws(() => cleanBoard(withAssignee(bad), onBoard), ValidationError);
});

test("myWorkAsText: only my cards, from every board I'm on", () => {
  const TODAY = "2026-12-03";
  const card = (id, title, assignee = "", extra = {}) => ({ id, title, description: "", assignee, ...extra });
  const boards = [
    {
      owner: OWNER,
      title: "Mine",
      lists: [
        { title: "To Do", cards: [card("1", "Unassigned on my board"), card("2", "Given to member", MEMBER)] },
        { title: "Done", cards: [card("3", "Finished thing", OWNER)] },
      ],
    },
    {
      owner: STRANGER,
      title: "Theirs",
      lists: [{ title: "Doing", cards: [card("4", "Assigned to me", OWNER, { priority: "urgent", dueDate: "2026-12-01" }), card("5", "Their unassigned")] }],
    },
  ];
  const text = myWorkAsText(boards, OWNER, TODAY);
  assert.ok(text.startsWith("Today is 2026-12-03. The user has 3 cards."));
  assert.match(text, /Unassigned on my board/);
  assert.match(text, /List "Done" \(finished work\):\n  - Finished thing/);
  assert.match(text, /Board "Theirs":\nList "Doing":\n  - Assigned to me \[URGENT, due 2026-12-01, OVERDUE\]/);
  assert.doesNotMatch(text, /Given to member|Their unassigned/);

  assert.equal(isMine({ assignee: "" }, MEMBER, false), false); // unassigned on someone else's board isn't mine
  assert.match(myWorkAsText([], OWNER, TODAY), /has 0 cards\.\n\n\(no cards\)/);
});

test("cleanChat keeps the last 10 messages and needs a question at the end", () => {
  const many = Array.from({ length: 15 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: `m${i}` }));
  const out = cleanChat(many);
  assert.equal(out.length, 10);
  assert.deepEqual(out.at(-1), { role: "user", content: "m14" });
  assert.equal(cleanChat([{ role: "user", content: "x".repeat(5000) }])[0].content.length, 2000);
  for (const bad of [null, [], [{ role: "system", content: "hi" }], [{ role: "user", content: " " }], [{ role: "user", content: "q" }, { role: "assistant", content: "a" }]]) {
    assert.throws(() => cleanChat(bad), ValidationError);
  }
});

test("viewerDay trusts the browser's date only within a day of the server's", () => {
  const now = new Date("2026-12-03T10:00:00Z");
  assert.equal(viewerDay("2026-12-04", now), "2026-12-04");
  assert.equal(viewerDay("2026-12-02", now), "2026-12-02");
  assert.equal(viewerDay("2026-12-10", now), "2026-12-03");
  assert.equal(viewerDay(undefined, now), "2026-12-03");
});
