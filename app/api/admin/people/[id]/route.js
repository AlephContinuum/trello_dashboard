import { isValidObjectId } from "mongoose";

import Board from "@models/board";
import User from "@models/user";
import { cleanDepartment } from "@lib/admin";
import { json, error, withAdmin } from "@utils/api";

// PATCH /api/admin/people/:id { department } (admins only): put someone in a department, or "" for none
export const PATCH = withAdmin(async (req, { params }) => {
  const { id } = await params;
  if (!isValidObjectId(id)) return error("Person not found", 404);
  const body = await req.json().catch(() => null);
  // A missing or broken body must not quietly clear someone's department
  if (!body || typeof body !== "object" || !("department" in body)) return error("Send a department", 400);
  const clean = cleanDepartment(body.department);
  const user = await User.findByIdAndUpdate(id, { $set: { department: clean } }, { new: true }).select("department");
  if (!user) return error("Person not found", 404);
  return json({ id, department: user.department });
});

// DELETE /api/admin/people/:id (admins only): delete a profile, the boards it owns (for everyone they were
// shared with), and its place on other people's boards. Cards assigned to it show as unassigned.
export const DELETE = withAdmin(async (req, { params }, admin) => {
  const { id } = await params;
  if (!isValidObjectId(id)) return error("Person not found", 404);
  if (id === admin.id) return error("You can't delete your own profile", 400);
  const user = await User.findById(id).select("_id");
  if (!user) return error("Person not found", 404);
  const { deletedCount } = await Board.deleteMany({ owner: user._id });
  // Leaving updatedAt alone, so this doesn't make anyone's open board look out of date
  await Board.updateMany({ "members.user": user._id }, { $pull: { members: { user: user._id } } }, { timestamps: false });
  await User.deleteOne({ _id: user._id });
  return json({ id, deletedBoards: deletedCount });
});
