import Board from "@models/board";
import User from "@models/user";
import { viewerDay } from "@lib/board";
import { boardsOf, workStats } from "@lib/admin";
import { json, withAdmin } from "@utils/api";

// GET /api/admin/people?today=YYYY-MM-DD (admins only): everyone, their department and card counts
export const GET = withAdmin(async (req) => {
  const today = viewerDay(new URL(req.url).searchParams.get("today"));
  // shortcut: loads every user and board; fine for one team, count in a MongoDB aggregation if it grows to thousands of boards
  const [users, boards] = await Promise.all([
    User.find({}).select("name email image department").sort({ name: 1 }).lean(),
    Board.find({}).select("owner title members lists").sort({ updatedAt: -1 }).lean(),
  ]);
  const people = users.map((u) => ({
    id: String(u._id),
    name: u.name ?? "",
    email: u.email,
    image: u.image ?? "",
    department: u.department ?? "",
    stats: workStats(boardsOf(boards, u._id), u._id, today),
    // Boards this person owns, so an admin can delete one for everyone
    boards: boards
      .filter((b) => String(b.owner) === String(u._id))
      .map((b) => ({ id: String(b._id), title: b.title, cards: b.lists.reduce((n, l) => n + l.cards.length, 0) })),
  }));
  const departments = [...new Set(people.map((p) => p.department).filter(Boolean))].sort();
  return json({ people, departments });
});
