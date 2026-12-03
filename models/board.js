import { Schema, model, models } from "mongoose";

// Lists and cards live inside the board document, so moving a card is one save
// and the whole board loads in one query.
const CardSchema = new Schema(
  {
    id: { type: String, required: true },
    title: { type: String, required: true },
    description: { type: String, default: "" },
    priority: { type: String, enum: ["urgent", "high", "normal", "low"], default: "normal" },
    // Calendar days as "YYYY-MM-DD" strings (not Date objects), so no time zone can shift them
    targetDate: { type: String, default: "" },
    dueDate: { type: String, default: "" },
    // The id of the person doing this card (the owner or a member), or "" for nobody
    assignee: { type: String, default: "" },
  },
  { _id: false }
);

const ListSchema = new Schema(
  {
    id: { type: String, required: true },
    title: { type: String, required: true },
    // No default on purpose: old boards have no flag, and isDoneList() then falls back to a list titled "Done"
    isDone: { type: Boolean },
    cards: [CardSchema],
  },
  { _id: false }
);

// People the owner shared the board with. The owner is not in this list.
const MemberSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    role: { type: String, enum: ["member", "viewer"], required: true },
  },
  { _id: false }
);

const BoardSchema = new Schema(
  {
    owner: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    title: { type: String, required: true },
    members: { type: [MemberSchema], default: [] },
    lists: [ListSchema],
  },
  { timestamps: true }
);
// "Boards shared with me" is a lookup by member
BoardSchema.index({ "members.user": 1 });

const Board = models.Board || model("Board", BoardSchema);

export default Board;
