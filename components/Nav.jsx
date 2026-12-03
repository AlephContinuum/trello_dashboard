"use client";
import Link from "next/link";
import { signIn, signOut, useSession } from "next-auth/react";

/** Three columns of cards, the app's mark */
const Logo = () => (
  <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
    <rect width="28" height="28" rx="8" fill="#f97316" />
    <rect x="5" y="6" width="5" height="14" rx="1.5" fill="#fff" />
    <rect x="11.5" y="6" width="5" height="9" rx="1.5" fill="#fff" />
    <rect x="18" y="6" width="5" height="16" rx="1.5" fill="#fff" />
  </svg>
);

export default function Nav() {
  const { data: session, status } = useSession();

  return (
    <header className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between px-4 sm:px-8">
      <Link href="/" className="flex items-center gap-2" aria-label="Trello Dashboard home">
        <Logo />
        {/* Like PromptLab: just the mark on phones, so the account buttons fit */}
        <span className="hidden text-lg font-semibold tracking-wide sm:inline">Trello Dashboard</span>
      </Link>

      {status === "loading" ? null : session ? (
        <div className="flex items-center gap-3">
          {session.user.isAdmin && (
            <Link href="/admin" className="outline_btn">
              Team
            </Link>
          )}
          <button onClick={() => signOut({ callbackUrl: "/" })} className="outline_btn">
            Sign out
          </button>
          {session.user.image && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={session.user.image}
              alt={session.user.name ?? "Your profile"}
              title={session.user.name ?? ""}
              className="h-9 w-9 rounded-full"
              referrerPolicy="no-referrer"
            />
          )}
        </div>
      ) : (
        <button onClick={() => signIn("google")} className="black_btn">
          Sign in
        </button>
      )}
    </header>
  );
}
