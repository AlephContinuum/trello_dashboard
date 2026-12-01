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

/**
 * Checks a board sent by the browser and returns only the fields we store.
 * Anything unexpected is rejected, so a client can't save junk or huge payloads.
 */
export function cleanBoard(input) {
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
    return {
      id: unique(id(list.id)),
      title: text(list.title, LIMITS.title, "List title"),
      cards: list.cards.map((card) => {
        const description = card?.description ?? "";
        if (typeof description !== "string" || description.length > LIMITS.description) {
          throw new ValidationError(`Description must be text up to ${LIMITS.description} characters`);
        }
        return { id: unique(id(card.id)), title: text(card.title, LIMITS.cardTitle, "Card title"), description };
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

/**
 * Plain-text version of a board, sent to the AI for the summary.
 * Capped so a big board stays inside the free AI tier's per-request token limit (~3k tokens here).
 */
export function boardAsText(board, maxChars = 12000) {
  const text = board.lists
    .map((list) => {
      const cards = list.cards.length
        ? list.cards.map((c) => `  - ${c.title}${c.description ? `: ${c.description.slice(0, 300)}` : ""}`).join("\n")
        : "  (empty)";
      return `List "${list.title}" (${list.cards.length} cards):\n${cards}`;
    })
    .join("\n\n");
  // shortcut: lists past the cut are left out of the summary; send per-list counts first if huge boards become common
  return text.length > maxChars ? `${text.slice(0, maxChars)}\n\n[Board cut off here: too long to send in full]` : text;
}

/** Sample board every new user gets, so the app isn't empty on first login. */
export function demoBoard(newId) {
  const card = (title, description = "") => ({ id: newId(), title, description });
  return {
    title: "Website Launch (sample)",
    lists: [
      {
        id: newId(),
        title: "To Do",
        cards: [
          card("Write privacy policy", "Needed before we collect sign-ups."),
          card("Set up analytics"),
          card("Prepare launch email", "Draft and send to the mailing list on launch day."),
        ],
      },
      {
        id: newId(),
        title: "In Progress",
        cards: [
          card("Design landing page", "Hero section done, pricing section pending."),
          card("Fix mobile layout bugs", "Blocked: waiting for final logo files from the designer."),
        ],
      },
      {
        id: newId(),
        title: "Done",
        cards: [card("Buy domain name"), card("Set up hosting on Vercel")],
      },
    ],
  };
}
