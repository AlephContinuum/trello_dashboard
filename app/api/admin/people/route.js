import Board from "@models/board";
import User from "@models/user";
import { viewerDay } from "@lib/board";
import { boardsOf, cleanDepartment, cleanEmail, workCards, workStats } from "@lib/admin";
import { roleOf } from "@lib/access";
import { json, error, withAdmin } from "@utils/api";

// GET /api/admin/people?today=YYYY-MM-DD (admins only): everyone, their department, card counts and the cards behind them
export const GET = withAdmin(async (req, context, admin) => {
  const today = viewerDay(new URL(req.url).searchParams.get("today"));
  // shortcut: loads every user and board; fine for one team, count in a MongoDB aggregation if it grows to thousands of boards
  const [users, boards] = await Promise.all([
    User.find({}).select("name email image department invited").sort({ name: 1 }).lean(),
    Board.find({}).select("owner title members lists").sort({ updatedAt: -1 }).lean(),
  ]);
  // Boards the admin is on, so the Team page links only to boards that will open for them
  const mine = new Set(boards.filter((b) => roleOf(b, admin.id)).map((b) => String(b._id)));
  const people = users.map((u) => ({
    id: String(u._id),
    name: u.name ?? "",
    email: u.email,
    image: u.image ?? "",
    department: u.department ?? "",
    invited: Boolean(u.invited),
    stats: workStats(boardsOf(boards, u._id), u._id, today),
    cards: workCards(boardsOf(boards, u._id), u._id, today).map((c) => ({ ...c, canOpen: mine.has(c.boardId) })),
    // Boards this person owns, so an admin can delete one for everyone
    boards: boards
      .filter((b) => String(b.owner) === String(u._id))
      .map((b) => ({ id: String(b._id), title: b.title, cards: b.lists.reduce((n, l) => n + l.cards.length, 0) })),
  }));
  const departments = [...new Set(people.map((p) => p.department).filter(Boolean))].sort();
  return json({ people, departments });
});

// POST /api/admin/people { email, department? } (admins only): invite someone. They appear on the team, and boards
// can be shared with them, before their first sign-in; that sign-in fills in their name and gives them a sample board.
export const POST = withAdmin(async (req) => {
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return error("Send an email address", 400);
  const email = cleanEmail(body.email);
  const department = cleanDepartment(body.department);
  const taken = await User.exists({ email }).collation({ locale: "en", strength: 2 });
  if (taken) return error("That person is already on the team", 409);
  try {
    const user = await User.create({ email, name: "", department, invited: true });
    return json({ id: String(user._id), email, department }, 201);
  } catch (e) {
    if (e?.code === 11000) return error("That person is already on the team", 409); // two invites at once
    throw e;
  }
});
