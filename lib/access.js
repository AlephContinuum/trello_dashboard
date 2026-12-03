// Who may do what on a board. Pure (no database), so the permission rules are unit-tested.

// Each role can do everything the roles before it can
export const ROLES = ["viewer", "member", "owner"];
// The roles an owner can give to someone they share with
export const SHARE_ROLES = ["member", "viewer"];

const NEEDS = { view: "viewer", edit: "member", manage: "owner" };

/** "owner", "member", "viewer", or null when this user has no access to the board. */
export function roleOf(board, userId) {
  if (!userId) return null;
  if (String(board.owner) === String(userId)) return "owner";
  return board.members?.find((m) => String(m.user) === String(userId))?.role ?? null;
}

/** view: see the board and its AI summary. edit: change lists and cards. manage: share, delete. */
export function can(role, action) {
  if (!(action in NEEDS)) throw new Error(`Unknown action: ${action}`);
  return ROLES.includes(role) && ROLES.indexOf(role) >= ROLES.indexOf(NEEDS[action]);
}
