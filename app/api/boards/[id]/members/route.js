import User from "@models/user";
import { SHARE_ROLES } from "@lib/access";
import { json, error, withBoard, boardPeople } from "@utils/api";

const MAX_MEMBERS = 20;
// Sharing changes leave updatedAt alone, so they never make someone's open board look out of date
const QUIET = { timestamps: false };

// POST /api/boards/:id/members { email, role }: share the board, or change someone's role (owner only)
export const POST = withBoard(async (req, board) => {
  const { email, role } = await req.json().catch(() => ({}));
  if (!SHARE_ROLES.includes(role)) return error("Role must be member or viewer", 400);
  if (typeof email !== "string" || !email.trim() || email.length > 254) return error("Enter an email address", 400);
  // Case-insensitive match: Google may report the same address with different capitals
  const user = await User.findOne({ email: email.trim() }).collation({ locale: "en", strength: 2 }).select("_id");
  if (!user) return error("No account with that email yet. Ask them to sign in once, then share again", 404);
  if (user._id.equals(board.owner)) return error("That's you, the board owner", 400);

  const existing = board.members.find((m) => m.user.equals(user._id));
  if (existing) existing.role = role;
  else if (board.members.length >= MAX_MEMBERS) return error(`A board can be shared with at most ${MAX_MEMBERS} people`, 400);
  else board.members.push({ user: user._id, role });
  await board.save(QUIET);
  return json({ people: await boardPeople(board) });
}, "manage");

// DELETE /api/boards/:id/members { userId }: the owner removes someone, or a member leaves.
// Their cards stay assigned to them in the database but show as unassigned, and the next save clears them.
export const DELETE = withBoard(async (req, board, userId, role) => {
  const { userId: target } = await req.json().catch(() => ({}));
  if (role !== "owner" && target !== userId) return error("Only the board owner can remove people", 403);
  const before = board.members.length;
  board.members = board.members.filter((m) => String(m.user) !== target);
  if (board.members.length === before) return error("That person isn't on this board", 404);
  await board.save(QUIET);
  return json({ people: await boardPeople(board) });
});
