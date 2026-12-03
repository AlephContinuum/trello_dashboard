import { isValidObjectId } from "mongoose";
import { getServerSession } from "next-auth";

import Board from "@models/board";
import User from "@models/user";
import { connectToDB } from "@utils/database";
import { getSessionUserId, authOptions } from "@utils/auth";
import { ValidationError } from "@lib/board";
import { roleOf, can } from "@lib/access";
import { isAdmin } from "@lib/admin";

export const json = (data, status = 200) => Response.json(data, { status });
export const error = (message, status) => json({ error: message }, status);

/** Boards this user owns or was added to. */
export const visibleTo = (userId) => ({ $or: [{ owner: userId }, { "members.user": userId }] });

const DENIED = { edit: "Viewers can't change this board", manage: "Only the board owner can do that" };

/**
 * Wraps a board route: checks sign-in, loads the board only if this user is on it,
 * checks their role allows `action` (view, edit or manage), and turns validation errors into 400s.
 */
export const withBoard = (handler, action = "view") => async (req, { params }) => {
  try {
    const userId = await getSessionUserId();
    if (!userId) return error("Please sign in", 401);
    const { id } = await params;
    if (!isValidObjectId(id)) return error("Board not found", 404);
    await connectToDB();
    // Boards this user isn't on look like they don't exist (404, not 403).
    const board = await Board.findOne({ _id: id, ...visibleTo(userId) });
    if (!board) return error("Board not found", 404);
    const role = roleOf(board, userId);
    if (!can(role, action)) return error(DENIED[action], 403);
    return await handler(req, board, userId, role);
  } catch (e) {
    if (e instanceof ValidationError) return error(e.message, 400);
    console.error(e);
    return error("Something went wrong, please try again", 500);
  }
};

/**
 * Wraps an admin route: checks sign-in and that the signed-in email is in ADMIN_EMAILS.
 * The handler gets (req, context, adminUser).
 */
export const withAdmin = (handler) => async (req, context) => {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return error("Please sign in", 401);
    if (!isAdmin(session.user.email)) return error("Admins only", 403);
    await connectToDB();
    return await handler(req, context, session.user);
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

/** The owner and members of a board, with names and photos, owner first. */
export async function boardPeople(board) {
  const entries = [{ user: board.owner, role: "owner" }, ...(board.members ?? [])];
  const users = await User.find({ _id: { $in: entries.map((e) => e.user) } }).select("name email image").lean();
  const byId = new Map(users.map((u) => [String(u._id), u]));
  return entries.map(({ user, role }) => {
    const u = byId.get(String(user)) ?? {};
    return { id: String(user), role, name: u.name ?? "", email: u.email ?? "", image: u.image ?? "" };
  });
}
