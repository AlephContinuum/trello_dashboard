"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn, useSession } from "next-auth/react";

export default function Home() {
  const { status } = useSession();
  const router = useRouter();
  const [boards, setBoards] = useState(null);
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [creating, setCreating] = useState(false);
  const busy = useRef(false);

  useEffect(() => {
    if (status !== "authenticated") return;
    fetch("/api/boards")
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then(setBoards)
      .catch(() => setMessage("Could not load your boards. Refresh to try again."));
  }, [status]);

  const create = async (e) => {
    e.preventDefault();
    // A ref, not state: two very fast clicks can run before React re-renders
    if (!title.trim() || busy.current) return;
    busy.current = true;
    setCreating(true);
    try {
      const res = await fetch("/api/boards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not create the board");
      router.push(`/boards/${data.id}`); // stays "creating" while the board page opens
    } catch (err) {
      setMessage(err instanceof TypeError ? "Could not reach the server" : err.message);
      busy.current = false;
      setCreating(false);
    }
  };

  if (status === "loading") return <p className="p-8 text-center text-sm text-gray-500">Loading…</p>;

  if (status === "unauthenticated") {
    return (
      <section className="mx-auto flex max-w-3xl flex-1 flex-col items-center justify-center px-6 pb-24 text-center">
        <h1 className="text-5xl font-extrabold leading-[1.15] sm:text-6xl">
          Plan your projects
          <br />
          <span className="orange_gradient">one card at a time</span>
        </h1>
        <p className="mt-5 max-w-xl text-lg text-gray-600">
          Boards, lists and cards you drag between columns. Everything is saved to your account, and an AI summary
          tells you where each board stands.
        </p>
        <button onClick={() => signIn("google")} className="black_btn mt-8 px-6 py-2.5 text-base">
          Sign in with Google
        </button>
        <p className="mt-3 text-xs text-gray-500">New accounts start with a sample board.</p>
      </section>
    );
  }

  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-8">
      <h1 className="text-3xl font-extrabold">Your boards</h1>
      <p className="mt-1 text-sm text-gray-500">Open a board, or start a new one.</p>
      {message && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{message}</p>}

      <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {boards?.map((b) => (
          <Link
            key={b.id}
            href={`/boards/${b.id}`}
            className="panel group flex h-36 flex-col justify-between rounded-2xl p-5 transition-colors hover:border-black"
          >
            <span className="flex items-start justify-between gap-2">
              <span className="line-clamp-2 text-lg font-semibold break-words">{b.title}</span>
              {(b.role === "member" || b.role === "viewer") && (
                <span className="shrink-0 rounded-full border border-gray-200 bg-white px-2 py-0.5 text-xs font-medium text-gray-600">
                  {b.role === "viewer" ? "View only" : "Shared"}
                </span>
              )}
            </span>
            <span className="flex items-center justify-between text-sm text-gray-500">
              <span>
                {b.cardCount} card{b.cardCount === 1 ? "" : "s"}
                {b.updatedAt && ` · updated ${new Date(b.updatedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`}
              </span>
              <span aria-hidden="true" className="transition-transform group-hover:translate-x-1">→</span>
            </span>
          </Link>
        ))}

        <form onSubmit={create} className="flex h-36 flex-col justify-between rounded-2xl border border-dashed border-gray-300 p-5">
          <label htmlFor="new-board" className="text-sm font-semibold">New board</label>
          <input
            id="new-board"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={100}
            placeholder="e.g. Exam prep, Side project"
            className="field"
          />
          <button className="black_btn self-start" disabled={!title.trim() || creating}>
            {creating ? "Creating…" : "Create board"}
          </button>
        </form>
      </div>
      {boards === null && !message && <p className="mt-6 text-sm text-gray-500">Loading boards…</p>}
    </section>
  );
}
