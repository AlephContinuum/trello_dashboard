import { cleanBoard } from "@lib/board";
import { json, withBoard, toClient } from "@utils/api";

// GET /api/boards/:id
export const GET = withBoard(async (req, board) => json(toClient(board)));

// PUT /api/boards/:id { title, lists }: the browser sends the whole board after every change.
// shortcut: last write wins, so two tabs editing at once can overwrite each other; add a version check if boards get shared.
export const PUT = withBoard(async (req, board) => {
  const { title, lists } = cleanBoard(await req.json().catch(() => null));
  board.title = title;
  board.lists = lists;
  await board.save();
  return json(toClient(board));
});

// DELETE /api/boards/:id
export const DELETE = withBoard(async (req, board) => {
  await board.deleteOne();
  return new Response(null, { status: 204 });
});
