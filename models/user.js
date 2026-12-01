import { Schema, model, models } from "mongoose";

const UserSchema = new Schema({
  email: { type: String, required: true, unique: true },
  name: String,
  image: String,
});

const User = models.User || model("User", UserSchema);

export default User;
