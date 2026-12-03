import { isValidObjectId } from "mongoose";

import Board from "@models/board";
import User from "@models/user";
import { viewerDay } from "@lib/board";
import { cleanDepartment, teamAsText } from "@lib/admin";
import { teamSummary } from "@lib/ai";
import { rateLimit } from "@lib/rateLimit";
import { json, error, withAdmin } from "@utils/api";

// POST /api/admin/summary { userId } | { department } | {} for everyone, plus { today } (admins only).
// One AI call covers the whole choice, with a short briefing per person.
export const POST = withAdmin(async (req, context, admin) => {
  const limit = rateLimit(`admin-summary:${admin.id}`, { limit: 10, windowMs: 10 * 60 * 1000 });
  if (!limit.ok) return error(`Too many summaries, try again in ${limit.retryAfterSec}s`, 429);

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return error("Send what to summarize", 400);
  let filter = {};
  if (body.userId !== undefined) {
    if (!isValidObjectId(body.userId)) return error("Person not found", 404);
    filter = { _id: body.userId };
  } else if (body.department !== undefined) {
    const department = cleanDepartment(body.department);
    if (!department) return error("Pick a department", 400);
    filter = { department };
  }

  const users = await User.find(filter).select("name email department").sort({ name: 1 }).lean();
  if (!users.length) return error("Nobody matches that choice", 404);
  const ids = users.map((u) => u._id);
  const boards = await Board.find({ $or: [{ owner: { $in: ids } }, { "members.user": { $in: ids } }] })
    .select("owner title members lists")
    .lean();
  const people = users.map((u) => ({ id: String(u._id), name: u.name || u.email, email: u.email, department: u.department ?? "" }));
  // Outside the try below: too many people is the admin's choice to fix (400), not an AI failure (502)
  const teamText = teamAsText(people, boards, viewerDay(body.today));

  try {
    return json({ summary: await teamSummary(teamText) });
  } catch (e) {
    console.error("Team summary failed:", e.message);
    return error(e.name === "TimeoutError" ? "The AI took too long, please try again" : e.message, 502);
  }
});
