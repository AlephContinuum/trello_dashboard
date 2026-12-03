import { boardAsText, addDays } from "@lib/board";
import { summarize } from "@lib/ai";
import { rateLimit } from "@lib/rateLimit";
import { json, error, withBoard } from "@utils/api";

// POST /api/boards/:id/summary: AI summary of the saved board
export const POST = withBoard(async (req, board, userId) => {
  const limit = rateLimit(`summary:${userId}`, { limit: 10, windowMs: 10 * 60 * 1000 });
  if (!limit.ok) return error(`Too many summaries, try again in ${limit.retryAfterSec}s`, 429);

  const cardCount = board.lists.reduce((n, l) => n + l.cards.length, 0);
  if (cardCount === 0) return json({ summary: "This board has no cards yet, so there's nothing to summarize." });

  // "Overdue" depends on the viewer's calendar, so the browser sends its local date.
  // Every time zone is within one day of the server's UTC date; anything else falls back to the server's date.
  const { today } = await req.json().catch(() => ({}));
  const serverDay = new Date().toISOString().slice(0, 10);
  const day = [addDays(serverDay, -1), serverDay, addDays(serverDay, 1)].includes(today) ? today : serverDay;

  try {
    return json({ summary: await summarize(boardAsText(board, 12000, day), board.title) });
  } catch (e) {
    console.error("Summary failed:", e.message);
    return error(e.name === "TimeoutError" ? "The AI took too long, please try again" : e.message, 502);
  }
});
