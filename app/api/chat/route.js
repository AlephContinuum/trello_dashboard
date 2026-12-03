import Board from "@models/board";
import { connectToDB } from "@utils/database";
import { getSessionUserId } from "@utils/auth";
import { myWorkAsText, viewerDay, ValidationError } from "@lib/board";
import { chat, cleanChat } from "@lib/ai";
import { rateLimit } from "@lib/rateLimit";
import { json, error, visibleTo } from "@utils/api";

// POST /api/chat { messages, today }: the personal AI assistant.
// Only the signed-in person's own cards are sent to the AI; the chat history lives in the browser tab.
export async function POST(req) {
  const userId = await getSessionUserId();
  if (!userId) return error("Please sign in", 401);
  const limit = rateLimit(`chat:${userId}`, { limit: 20, windowMs: 10 * 60 * 1000 });
  if (!limit.ok) return error(`Too many questions, try again in ${limit.retryAfterSec}s`, 429);

  let workText, history;
  try {
    const body = await req.json().catch(() => ({}));
    history = cleanChat(body.messages);
    await connectToDB();
    const boards = await Board.find(visibleTo(userId)).select("owner title lists").lean();
    workText = myWorkAsText(boards, userId, viewerDay(body.today));
  } catch (e) {
    if (e instanceof ValidationError) return error(e.message, 400);
    console.error(e);
    return error("Something went wrong, please try again", 500);
  }

  try {
    return json({ reply: await chat(workText, history) });
  } catch (e) {
    console.error("Chat failed:", e.message);
    return error(e.name === "TimeoutError" ? "The AI took too long, please try again" : e.message, 502);
  }
}
