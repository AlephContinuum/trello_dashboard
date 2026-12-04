import { isValidObjectId } from "mongoose";

import Board from "@models/board";
import { error, withAdmin } from "@utils/api";

// DELETE /api/admin/boards/:id (admins only): delete anyone's board, for its owner and everyone it was shared with
export const DELETE = withAdmin(async (req, { params }) => {
  const { id } = await params;
  if (!isValidObjectId(id)) return error("Board not found", 404);
  const board = await Board.findByIdAndDelete(id).select("_id");
  if (!board) return error("Board not found", 404);
  return new Response(null, { status: 204 });
});
