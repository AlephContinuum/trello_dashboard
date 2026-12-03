import { Schema, model, models } from "mongoose";

const UserSchema = new Schema({
  email: { type: String, required: true, unique: true },
  name: String,
  image: String,
  // Set by an admin on the team overview page; "" means no department yet
  department: { type: String, default: "" },
});

const User = models.User || model("User", UserSchema);

export default User;
