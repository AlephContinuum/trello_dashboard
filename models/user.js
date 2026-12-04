import { Schema, model, models } from "mongoose";

const UserSchema = new Schema({
  email: { type: String, required: true, unique: true },
  name: String,
  image: String,
  // Set by an admin on the team overview page; "" means no department yet
  department: { type: String, default: "" },
  // Added by an admin before their first sign-in; that sign-in fills in name and photo
  invited: { type: Boolean, default: false },
});

const User = models.User || model("User", UserSchema);

export default User;
