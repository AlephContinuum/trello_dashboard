import { Schema, model, models } from "mongoose";

// Lists and cards live inside the board document, so moving a card is one save
// and the whole board loads in one query.
const CardSchema = new Schema(
  { id: { type: String, required: true }, title: { type: String, required: true }, description: { type: String, default: "" } },
  { _id: false }
);

const ListSchema = new Schema(
  { id: { type: String, required: true }, title: { type: String, required: true }, cards: [CardSchema] },
  { _id: false }
);

const BoardSchema = new Schema(
  {
    owner: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    title: { type: String, required: true },
    lists: [ListSchema],
  },
  { timestamps: true }
);

const Board = models.Board || model("Board", BoardSchema);

export default Board;
