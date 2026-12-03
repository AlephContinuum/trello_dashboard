import { randomUUID } from "node:crypto";
import GoogleProvider from "next-auth/providers/google";
import { getServerSession } from "next-auth";

import User from "@models/user";
import Board from "@models/board";
import { connectToDB } from "@utils/database";
import { demoBoard } from "@lib/board";
import { isAdmin } from "@lib/admin";

export const authOptions = {
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    }),
  ],
  callbacks: {
    // First sign-in creates the user and a sample board, so reviewers see a filled board.
    async signIn({ profile }) {
      try {
        await connectToDB();
        // Upsert: two tabs finishing their first login at once can't create the user twice
        const result = await User.findOneAndUpdate(
          { email: profile.email },
          { $setOnInsert: { email: profile.email, name: profile.name, image: profile.picture } },
          { upsert: true, new: true, includeResultMetadata: true }
        );
        if (!result.lastErrorObject?.updatedExisting) {
          // The sample board is a nice-to-have: if it fails, still let the user in
          await Board.create({ owner: result.value._id, ...demoBoard(randomUUID) }).catch((error) =>
            console.error("Sample board failed:", error.message)
          );
        }
        return true;
      } catch (error) {
        console.error("Sign-in failed:", error.message);
        return false;
      }
    },

    // Put the database user id in the signed token once, so API routes don't look it up every time.
    async jwt({ token }) {
      if (!token.id && token.email) {
        try {
          await connectToDB();
          const user = await User.findOne({ email: token.email }).select("_id");
          if (user) token.id = user._id.toString();
        } catch (error) {
          console.error("User lookup failed:", error.message); // retried on the next request
        }
      }
      return token;
    },

    async session({ session, token }) {
      if (token?.id) session.user.id = token.id;
      // Only shows or hides the Team link; every admin API checks ADMIN_EMAILS again on the server
      session.user.isAdmin = isAdmin(session.user.email);
      return session;
    },
  },
};

/** The signed-in user's id, taken from the session on the server (never from the request body). */
export const getSessionUserId = async () => {
  const session = await getServerSession(authOptions);
  return session?.user?.id ?? null;
};
