import { isValidObjectId } from "mongoose";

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
