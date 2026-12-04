import { test } from "node:test";
import assert from "node:assert/strict";
import { isAdmin, cleanDepartment, boardsOf, workStats, workCards, teamAsText, MAX_TEAM } from "../lib/admin.js";
import { ValidationError } from "../lib/board.js";

const ANA = "a".repeat(24);
const BEN = "b".repeat(24);
const CAT = "c".repeat(24);
const TODAY = "2026-12-03";
const card = (id, assignee = "", extra = {}) => ({ id, title: `Card ${id}`, description: "", assignee, ...extra });

// Ana owns "Launch" and shares it with Ben. Cat isn't on it, but a stale card still names her.
const boards = [
  {
    owner: ANA,
    title: "Launch",
    members: [{ user: BEN, role: "member" }],
    lists: [
      {
        title: "To Do",
        cards: [
          card("1", "", { priority: "urgent", dueDate: "2026-12-01" }), // Ana's (unassigned on her board), overdue + urgent
          card("2", BEN, { dueDate: "2026-12-04" }), // Ben's, due soon
          card("3", BEN, { targetDate: "2026-12-01" }), // Ben's, behind plan
          card("4", CAT), // Cat was removed from the board: not hers any more
        ],
      },
      { title: "Done", cards: [card("5", BEN, { dueDate: "2026-11-01" })] }, // finished: never late
    ],
  },
];

test("isAdmin reads a comma-separated list, ignoring case and spaces", () => {
  const list = " Boss@Example.com , second@example.com,";
  assert.equal(isAdmin("boss@example.com", list), true);
  assert.equal(isAdmin(" SECOND@example.com ", list), true);
  assert.equal(isAdmin("someone@example.com", list), false);
  assert.equal(isAdmin(undefined, list), false);
  assert.equal(isAdmin("", ""), false); // no setting: nobody is an admin
  assert.equal(isAdmin("boss@example.com", ""), false);
});

test("cleanDepartment tidies names and rejects junk", () => {
  assert.equal(cleanDepartment("  Product   Design "), "Product Design");
  assert.equal(cleanDepartment(""), "");
  assert.equal(cleanDepartment(null), "");
  assert.throws(() => cleanDepartment(5), ValidationError);
  assert.throws(() => cleanDepartment({ $ne: "" }), ValidationError);
  assert.throws(() => cleanDepartment("x".repeat(61)), ValidationError);
});

test("workStats counts each person's own cards", () => {
  const stats = (id) => workStats(boardsOf(boards, id), id, TODAY);
  assert.deepEqual(stats(ANA), { open: 1, done: 0, overdue: 1, dueSoon: 0, urgent: 1, behindPlan: 0 });
  assert.deepEqual(stats(BEN), { open: 2, done: 1, overdue: 0, dueSoon: 1, urgent: 0, behindPlan: 1 });
  assert.deepEqual(stats(CAT), { open: 0, done: 0, overdue: 0, dueSoon: 0, urgent: 0, behindPlan: 0 });
});

test("teamAsText gives each person a section with exact counts and only their cards", () => {
  const people = [
    { id: ANA, name: "Ana", email: "ana@example.test", department: "Design" },
    { id: BEN, name: "Ben", email: "ben@example.test", department: "" },
  ];
  const text = teamAsText(people, boards, TODAY);
  assert.ok(text.startsWith("Today is 2026-12-03. 2 people."));
  assert.match(text, /Person: Ana \(Design\) \| open 1, done 0, overdue 1, due soon 0, urgent 1, behind plan 0\nBoard "Launch":\nList "To Do":\n  - Card 1 \[URGENT, due 2026-12-01, OVERDUE\]/);
  assert.match(text, /Person: Ben \| open 2, done 1, overdue 0, due soon 1, urgent 0, behind plan 1/);
  const benSection = text.slice(text.indexOf("Person: Ben"));
  assert.doesNotMatch(benSection, /Card 1|Card 4/);
  assert.match(benSection, /List "Done" \(finished work\):\n  - Card 5/);
  assert.doesNotMatch(text, /Card 4/); // nobody on the board owns Cat's stale card
  assert.doesNotMatch(text, /example\.test/); // emails only when names clash
});

test("teamAsText tells apart people with the same name", () => {
  const twins = [
    { id: ANA, name: "Alex Kim", email: "alex1@example.test", department: "" },
    { id: BEN, name: "Alex Kim", email: "alex2@example.test", department: "" },
  ];
  const text = teamAsText(twins, boards, TODAY);
  assert.match(text, /Person: Alex Kim <alex1@example\.test> \|/);
  assert.match(text, /Person: Alex Kim <alex2@example\.test> \|/);
});

test("teamAsText keeps everyone, with exact counts, when many busy people share the limit", () => {
  for (const n of [8, 25, MAX_TEAM]) {
    const many = Array.from({ length: n }, (_, i) => ({ id: i.toString(16).padStart(24, "0"), name: `P${i}`, email: `p${i}@example.test`, department: "" }));
    const bigBoards = many.map((p) => ({
      owner: p.id,
      title: `Board ${p.name}`,
      members: [],
      lists: [{ title: "To Do", cards: Array.from({ length: 60 }, (_, j) => card(`${p.name}-${j}`, "", { description: "d".repeat(200) })) }],
    }));
    const text = teamAsText(many, bigBoards, TODAY, 12000);
    assert.ok(text.length <= 12000, `${n} people: length ${text.length}`);
    for (const p of many) assert.match(text, new RegExp(`Person: ${p.name} \\| open 60,`), `${n} people: ${p.name} missing`);
  }
  const tooMany = Array.from({ length: MAX_TEAM + 1 }, (_, i) => ({ id: i.toString(16).padStart(24, "0"), name: `P${i}`, email: "", department: "" }));
  assert.throws(() => teamAsText(tooMany, [], TODAY), ValidationError);
});

test("cleanEmail tidies an invite address and rejects bad ones", async () => {
  const { cleanEmail } = await import("../lib/admin.js");
  assert.equal(cleanEmail("  Someone@Example.COM "), "someone@example.com");
  for (const bad of ["", "no-at-sign", "a@b", "two @spaces.com", 42, null, `${"a".repeat(250)}@x.io`]) {
    assert.throws(() => cleanEmail(bad), /email/i);
  }
});

test("workCards lists exactly the cards workStats counts", () => {
  for (const id of [...new Set(boards.flatMap((b) => [String(b.owner), ...b.members.map((m) => String(m.user))]))]) {
    const cards = workCards(boardsOf(boards, id), id, TODAY);
    const stats = workStats(boardsOf(boards, id), id, TODAY);
    assert.equal(cards.filter((c) => !c.done).length, stats.open);
    assert.equal(cards.filter((c) => c.done).length, stats.done);
    assert.equal(cards.filter((c) => c.overdue).length, stats.overdue);
    for (const c of cards) assert.ok(c.title && c.listTitle !== undefined && "boardTitle" in c);
  }
});
