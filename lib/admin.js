// Admin overview helpers. Pure (no database), so they are unit-tested.
import { ValidationError, capped, cardStatus, isDoneList, isMine, workSections } from "./board.js";
import { roleOf } from "./access.js";

/**
 * Is this email an admin? Admins are listed in the ADMIN_EMAILS setting (comma-separated),
 * so nobody can make themselves an admin from the app.
 */
export const isAdmin = (email, list = process.env.ADMIN_EMAILS ?? "") =>
  typeof email === "string" &&
  list
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
    .includes(email.trim().toLowerCase());

/** A department name: "" for none, otherwise up to 60 characters with spaces tidied. */
export function cleanDepartment(value) {
  if (value == null) return "";
  if (typeof value !== "string") throw new ValidationError("Department must be text");
  const tidy = value.trim().replace(/\s+/g, " ");
  if (tidy.length > 60) throw new ValidationError("Department is longer than 60 characters");
  return tidy;
}

/** An email to invite: trimmed and lower-cased (Google reports addresses in lower case), or a ValidationError. */
export function cleanEmail(value) {
  if (typeof value !== "string") throw new ValidationError("Enter an email address");
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ValidationError("Enter a valid email address");
  return email;
}

/** The boards this person owns or is a member of. A card left assigned to someone removed from a board doesn't count. */
export const boardsOf = (boards, userId) => boards.filter((b) => roleOf(b, userId));

/**
 * One person's own cards (assigned to them, or unassigned on boards they own), each with where it lives and its
 * status. Pass only boards they are on. The Team page lists these; workStats counts them, so the two always agree.
 */
export function workCards(boards, userId, today) {
  const cards = [];
  for (const board of boards) {
    const owns = String(board.owner) === String(userId);
    for (const list of board.lists) {
      const done = isDoneList(list);
      for (const card of list.cards) {
        if (!isMine(card, userId, owns)) continue;
        const s = cardStatus(card, done, today);
        cards.push({
          id: card.id,
          title: card.title,
          priority: card.priority ?? "normal",
          dueDate: card.dueDate ?? "",
          boardId: String(board._id ?? ""),
          boardTitle: board.title ?? "",
          listTitle: list.title,
          done,
          overdue: s.overdue,
          dueSoon: s.dueSoon,
          behindPlan: s.behindPlan,
        });
      }
    }
  }
  return cards;
}

/** Counts of one person's cards: open and done, plus warnings on the open ones. Pass only boards they are on. */
export function workStats(boards, userId, today) {
  const stats = { open: 0, done: 0, overdue: 0, dueSoon: 0, urgent: 0, behindPlan: 0 };
  for (const c of workCards(boards, userId, today)) {
    if (c.done) {
      stats.done += 1;
      continue;
    }
    stats.open += 1;
    if (c.overdue) stats.overdue += 1;
    if (c.dueSoon) stats.dueSoon += 1;
    if (c.behindPlan) stats.behindPlan += 1;
    if (c.priority === "urgent") stats.urgent += 1;
  }
  return stats;
}

/**
 * Several people's work as one text for the AI: a section per person with only their own cards.
 * `people` is [{ id, name, email, department }], `boards` any boards (each person only gets the ones they are on).
 * Each section starts with the person's exact counts, which are never cut, so the AI never has to count.
 */
export function teamAsText(people, boards, today, maxChars = 12000) {
  if (people.length > MAX_TEAM) throw new ValidationError(`That's more than ${MAX_TEAM} people for one summary. Pick a department`);
  // Google names aren't unique: two people with the same name also get their email, so the AI can tell them apart
  const named = new Map();
  for (const p of people) named.set(p.name, (named.get(p.name) ?? 0) + 1);
  // Share the room fairly, so the first people can't crowd out the rest
  // (minus the header, and per person the cut-off note and blank lines)
  const share = Math.floor((maxChars - 100) / Math.max(people.length, 1)) - 80;
  const sections = people.map((p) => {
    const mine = boardsOf(boards, p.id);
    const s = workStats(mine, p.id, today);
    const who =
      `Person: ${p.name}${named.get(p.name) > 1 ? ` <${p.email}>` : ""}${p.department ? ` (${p.department})` : ""}` +
      ` | open ${s.open}, done ${s.done}, overdue ${s.overdue}, due soon ${s.dueSoon}, urgent ${s.urgent}, behind plan ${s.behindPlan}`;
    const { text } = workSections(mine, p.id, today);
    return `${who}\n${capped(text || "(no cards)", Math.max(0, share - who.length), "Cards")}`;
  });
  return `Today is ${today}. ${people.length} people.\n\n${sections.join("\n\n")}`;
}

// Above this, even the count lines alone get close to the AI size limit
export const MAX_TEAM = 40;
