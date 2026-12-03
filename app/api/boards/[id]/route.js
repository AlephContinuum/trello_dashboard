import Board from "@models/board";
import { cleanBoard } from "@lib/board";
import { json, error, withBoard, toClient, boardPeople } from "@utils/api";

// GET /api/boards/:id: the board, your role on it, and the people on it (for sharing and assignees)
export const GET = withBoard(async (req, board, userId, role) =>
  json({ ...toClient(board), role, me: userId, people: await boardPeople(board) })
);

// PUT /api/boards/:id { title, lists, version }: the browser sends the whole board after every change.
// `version` is the updatedAt the browser last saw. If someone else saved since, this save is refused
// instead of silently overwriting their work.
export const PUT = withBoard(async (req, board) => {
  const body = await req.json().catch(() => null);
  const onBoard = new Set([board.owner, ...board.members.map((m) => m.user)].map(String));
  const { title, lists } = cleanBoard(body, onBoard);
  const version = body.version;
  if (typeof version !== "string" || Number.isNaN(Date.parse(version))) return error("Please reload the board", 409);
  // One atomic check-and-write, so two saves arriving together can't both pass the check
  const saved = await Board.findOneAndUpdate(
    { _id: board._id, updatedAt: new Date(version) },
    { $set: { title, lists } },
    { new: true, runValidators: true }
  );
  if (!saved) return error("Someone else changed this board. Reload to see their changes", 409);
  return json({ updatedAt: saved.updatedAt });
}, "edit");

// DELETE /api/boards/:id (owner only)
export const DELETE = withBoard(async (req, board) => {
  await board.deleteOne();
  return new Response(null, { status: 204 });
}, "manage");
