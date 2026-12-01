import { isValidObjectId } from "mongoose";

import Board from "@models/board";
import { connectToDB } from "@utils/database";
import { getSessionUserId } from "@utils/auth";
import { ValidationError } from "@lib/board";

export const json = (data, status = 200) => Response.json(data, { status });
export const error = (message, status) => json({ error: message }, status);

/**
 * Wraps a board route: checks sign-in, loads the board only if this user owns it,
 * and turns validation errors into 400s.
 */
export const withBoard = (handler) => async (req, { params }) => {
  try {
    const userId = await getSessionUserId();
    if (!userId) return error("Please sign in", 401);
    const { id } = await params;
    if (!isValidObjectId(id)) return error("Board not found", 404);
    await connectToDB();
    // Filtering by owner means other users' boards look like they don't exist (404, not 403).
    const board = await Board.findOne({ _id: id, owner: userId });
    if (!board) return error("Board not found", 404);
    return await handler(req, board, userId);
  } catch (e) {
    if (e instanceof ValidationError) return error(e.message, 400);
    console.error(e);
    return error("Something went wrong, please try again", 500);
  }
};

export const toClient = (board) => ({
  id: board._id.toString(),
  title: board.title,
  lists: board.lists ?? [],
  updatedAt: board.updatedAt,
});
