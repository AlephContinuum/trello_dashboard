import { randomUUID } from "node:crypto";

import Board from "@models/board";
import { connectToDB } from "@utils/database";
import { getSessionUserId } from "@utils/auth";
import { cleanTitle, ValidationError } from "@lib/board";
import { roleOf } from "@lib/access";
import { json, error, toClient, visibleTo } from "@utils/api";

const MAX_BOARDS = 50;

// GET /api/boards: boards the signed-in user owns or was added to, newest first
export async function GET() {
  const userId = await getSessionUserId();
  if (!userId) return error("Please sign in", 401);
  try {
    await connectToDB();
    const boards = await Board.find(visibleTo(userId)).sort({ updatedAt: -1 }).lean();
    return json(
      boards.map((b) => ({
        ...toClient(b),
        lists: undefined,
        role: roleOf(b, userId),
        cardCount: b.lists.reduce((n, l) => n + l.cards.length, 0),
      }))
    );
  } catch (e) {
    console.error(e);
    return error("Could not load boards", 500);
  }
}

// POST /api/boards { title }: new board with the usual three lists
export async function POST(req) {
  const userId = await getSessionUserId();
  if (!userId) return error("Please sign in", 401);
  try {
    const { title } = await req.json().catch(() => ({}));
    await connectToDB();
    if ((await Board.countDocuments({ owner: userId })) >= MAX_BOARDS) {
      return error(`You can have at most ${MAX_BOARDS} boards`, 400);
    }
    const board = await Board.create({
      owner: userId,
      title: cleanTitle(title),
      lists: ["To Do", "In Progress", "Done"].map((t) => ({ id: randomUUID(), title: t, cards: [] })),
    });
    return json(toClient(board), 201);
  } catch (e) {
    if (e instanceof ValidationError) return error(e.message, 400);
    console.error(e);
    return error("Could not create the board", 500);
  }
}
