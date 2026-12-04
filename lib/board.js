// Pure helpers (no database), so they can be unit-tested with `npm test`.

export const LIMITS = { title: 100, cardTitle: 300, description: 5000, lists: 20, cards: 200 };

export class ValidationError extends Error {}

const text = (value, max, field) => {
  if (typeof value !== "string") throw new ValidationError(`${field} must be text`);
  const trimmed = value.trim();
  if (!trimmed) throw new ValidationError(`${field} can't be empty`);
  if (trimmed.length > max) throw new ValidationError(`${field} is longer than ${max} characters`);
  return trimmed;
};

const id = (value) => {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(value)) throw new ValidationError("Invalid id");
  return value;
};

export const cleanTitle = (value) => text(value, LIMITS.title, "Board title");

export const PRIORITIES = ["urgent", "high", "normal", "low"];

/** A calendar day as "YYYY-MM-DD", or "" for no date. Rejects impossible days like 2026-02-31. */
const day = (value, field) => {
  if (value == null || value === "") return "";
  const ok =
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
    new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);
  if (!ok) throw new ValidationError(`${field} must be a date like 2026-12-31`);
  return value;
};

/** Today in the viewer's own time zone, as "YYYY-MM-DD" (a UTC date would flip a day early or late for many users). */
export const todayLocal = (now = new Date()) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

/** "YYYY-MM-DD" plus n days. Works in UTC so daylight saving can't skip or repeat a day. */
export const addDays = (isoDay, n) => {
  const d = new Date(`${isoDay}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/**
 * The day the browser says it is, used for "overdue". Every time zone is within one day of the
 * server's UTC date, so anything else (or nothing) falls back to the server's date.
 */
export const viewerDay = (claimed, now = new Date()) => {
  const serverDay = now.toISOString().slice(0, 10);
  return [addDays(serverDay, -1), serverDay, addDays(serverDay, 1)].includes(claimed) ? claimed : serverDay;
};

/** The "Done" column: set explicitly, or (boards made before the flag existed) a list called "Done". */
export const isDoneList = (list) => (typeof list.isDone === "boolean" ? list.isDone : /^done$/i.test(list.title.trim()));

const DONE_NAME = /^done$/i;
/**
 * Rename a list. Its Done mark follows the name when the name is "Done": renamed to "Done" marks it,
 * renamed away from "Done" unmarks it. Any other rename keeps a mark set by hand (e.g. "Shipped").
 */
export function renameList(list, title) {
  const now = DONE_NAME.test(title.trim());
  const was = DONE_NAME.test(list.title.trim());
  return { ...list, title, isDone: now || (was ? false : isDoneList(list)) };
}

/**
 * Date warnings for one card. ISO days compare correctly as plain strings.
 * Cards in the Done column never warn: finished work can't be late.
 */
export function cardStatus(card, inDoneList, today) {
  if (inDoneList) return { overdue: false, dueSoon: false, behindPlan: false };
  const overdue = Boolean(card.dueDate) && card.dueDate < today;
  return {
    overdue,
    dueSoon: Boolean(card.dueDate) && !overdue && card.dueDate <= addDays(today, 2),
    behindPlan: Boolean(card.targetDate) && card.targetDate < today,
  };
}

/**
 * A card's assignee: "" or a user id. With `allowed` (the ids of the people on the board),
 * someone no longer on the board becomes "" instead of failing the save: they may have been
 * removed while another person had the board open.
 */
const assignee = (value, allowed) => {
  if (value == null || value === "") return "";
  if (typeof value !== "string" || !/^[a-f0-9]{24}$/.test(value)) throw new ValidationError("Invalid assignee");
  return !allowed || allowed.has(value) ? value : "";
};

/**
 * Checks a board sent by the browser and returns only the fields we store.
 * Anything unexpected is rejected, so a client can't save junk or huge payloads.
 * `allowedAssignees` is a Set of the user ids on the board.
 */
export function cleanBoard(input, allowedAssignees) {
  if (!input || typeof input !== "object") throw new ValidationError("Invalid board");
  if (!Array.isArray(input.lists)) throw new ValidationError("lists must be an array");
  if (input.lists.length > LIMITS.lists) throw new ValidationError(`A board can have at most ${LIMITS.lists} lists`);

  const seen = new Set();
  const unique = (value) => {
    if (seen.has(value)) throw new ValidationError("Duplicate id");
    seen.add(value);
    return value;
  };

  const lists = input.lists.map((list) => {
    if (!list || !Array.isArray(list.cards)) throw new ValidationError("Each list needs a cards array");
    if (list.cards.length > LIMITS.cards) throw new ValidationError(`A list can have at most ${LIMITS.cards} cards`);
    const title = text(list.title, LIMITS.title, "List title");
    return {
      id: unique(id(list.id)),
      title,
      isDone: isDoneList({ ...list, title }),
      cards: list.cards.map((card) => {
        const description = card?.description ?? "";
        if (typeof description !== "string" || description.length > LIMITS.description) {
          throw new ValidationError(`Description must be text up to ${LIMITS.description} characters`);
        }
        const priority = card.priority ?? "normal";
        if (!PRIORITIES.includes(priority)) throw new ValidationError(`Priority must be one of: ${PRIORITIES.join(", ")}`);
        return {
          id: unique(id(card.id)),
          title: text(card.title, LIMITS.cardTitle, "Card title"),
          description,
          priority,
          targetDate: day(card.targetDate, "Target date"),
          dueDate: day(card.dueDate, "Due date"),
          assignee: assignee(card.assignee, allowedAssignees),
        };
      }),
    };
  });

  return { title: cleanTitle(input.title), lists };
}

/** Moves a card. Returns new lists and leaves the input unchanged (React state). */
export function moveCard(lists, from, to) {
  const next = lists.map((list) => ({ ...list, cards: [...list.cards] }));
  const source = next.find((l) => l.id === from.listId);
  const target = next.find((l) => l.id === to.listId);
  if (!source || !target) return lists;
  const [card] = source.cards.splice(from.index, 1);
  if (!card) return lists;
  target.cards.splice(to.index, 0, card);
  return next;
}

/** One card as a line of text for the AI, with its priority, dates and warnings. */
const cardLine = (c, done, today) => {
  const s = cardStatus(c, done, today);
  const tags = [
    c.priority && c.priority !== "normal" ? c.priority.toUpperCase() : "",
    c.dueDate ? `due ${c.dueDate}` : "",
    c.targetDate ? `target ${c.targetDate}` : "",
    s.overdue ? "OVERDUE" : s.dueSoon ? "DUE SOON" : "",
    s.behindPlan ? "BEHIND PLAN" : "",
  ].filter(Boolean);
  const desc = c.description ? `: ${c.description.slice(0, 300)}` : "";
  return `  - ${c.title}${tags.length ? ` [${tags.join(", ")}]` : ""}${desc}`;
};

// Text sent to the AI is capped so it stays inside the free tier's per-request token limit (~3k tokens).
// shortcut: whatever is past the cut is left out; send per-list counts first if huge boards become common
export const capped = (text, maxChars, what) =>
  text.length > maxChars ? `${text.slice(0, maxChars)}\n\n[${what} cut off here: too long to send in full]` : text;

/**
 * Plain-text version of a board, sent to the AI for the summary.
 * `today` comes from the viewer's browser, so "overdue" matches their calendar.
 */
export function boardAsText(board, maxChars = 12000, today = todayLocal()) {
  const lists = board.lists
    .map((list) => {
      const done = isDoneList(list);
      const cards = list.cards.length ? list.cards.map((c) => cardLine(c, done, today)).join("\n") : "  (empty)";
      return `List "${list.title}"${done ? " (finished work)" : ""} (${list.cards.length} cards):\n${cards}`;
    })
    .join("\n\n");
  return capped(`Today is ${today}.\n\n${lists}`, maxChars, "Board");
}

/** Is this card this person's work? Assigned to them, or nobody's on a board they own. */
export const isMine = (card, userId, ownsBoard) => card.assignee === String(userId) || (ownsBoard && !card.assignee);

/**
 * One person's own cards across the given boards (pass only boards they are on), grouped by board and list.
 * Returns { count, text }.
 */
export function workSections(boards, userId, today) {
  let count = 0;
  const sections = boards.flatMap((board) => {
    const owns = String(board.owner) === String(userId);
    const lists = board.lists.flatMap((list) => {
      const mine = list.cards.filter((c) => isMine(c, userId, owns));
      if (!mine.length) return [];
      count += mine.length;
      const done = isDoneList(list);
      return [`List "${list.title}"${done ? " (finished work)" : ""}:\n${mine.map((c) => cardLine(c, done, today)).join("\n")}`];
    });
    return lists.length ? [`Board "${board.title}":\n${lists.join("\n")}`] : [];
  });
  return { count, text: sections.join("\n\n") };
}

/**
 * One person's own cards across all their boards, as text for the AI chat.
 * Other people's cards are left out, so the AI only sees (and talks about) this person's work.
 */
export function myWorkAsText(boards, userId, today = todayLocal(), maxChars = 12000) {
  const { count, text } = workSections(boards, userId, today);
  return capped(`Today is ${today}. The user has ${count} cards.\n\n${text || "(no cards)"}`, maxChars, "List");
}

/** Sample board every new user gets, so the app isn't empty on first login. Dates are relative to today, so badges show. */
export function demoBoard(newId, today = todayLocal()) {
  const card = (title, description = "", { priority = "normal", due = null, target = null } = {}) => ({
    id: newId(),
    title,
    description,
    priority,
    targetDate: target === null ? "" : addDays(today, target),
    dueDate: due === null ? "" : addDays(today, due),
    assignee: "",
  });
  return {
    title: "Website Launch (sample)",
    lists: [
      {
        id: newId(),
        title: "To Do",
        isDone: false,
        cards: [
          card("Write privacy policy", "Needed before we collect sign-ups.", { priority: "high", due: 5 }),
          card("Set up analytics"),
          card("Prepare launch email", "Draft and send to the mailing list on launch day.", { priority: "urgent", due: 1 }),
        ],
      },
      {
        id: newId(),
        title: "In Progress",
        isDone: false,
        cards: [
          card("Design landing page", "Hero section done, pricing section pending.", { target: -1, due: 4 }),
          card("Fix mobile layout bugs", "Blocked: waiting for final logo files from the designer.", { priority: "urgent", due: -1 }),
        ],
      },
      {
        id: newId(),
        title: "Done",
        isDone: true,
        cards: [card("Buy domain name"), card("Set up hosting on Vercel")],
      },
    ],
  };
}
