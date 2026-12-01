"use client";
import Link from "next/link";
import { signIn, signOut, useSession } from "next-auth/react";

export default function Nav() {
  const { data: session, status } = useSession();

  return (
    <header className="bg-[#0c66e4] text-white">
      <nav className="mx-auto flex h-12 items-center justify-between px-4">
        <Link href="/" className="font-bold tracking-tight">
          ▦ Trello Dashboard
        </Link>
        {status === "loading" ? null : session ? (
          <div className="flex items-center gap-3 text-sm">
            {session.user.image && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={session.user.image} alt="" className="h-7 w-7 rounded-full" referrerPolicy="no-referrer" />
            )}
            <span className="hidden sm:inline">{session.user.name}</span>
            <button onClick={() => signOut({ callbackUrl: "/" })} className="rounded bg-white/20 px-3 py-1 hover:bg-white/30">
              Sign out
            </button>
          </div>
        ) : (
          <button onClick={() => signIn("google")} className="rounded bg-white/20 px-3 py-1 text-sm hover:bg-white/30">
            Sign in
          </button>
        )}
      </nav>
    </header>
  );
}
