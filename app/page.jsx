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

  if (status === "loading") return <p className="p-8 text-gray-500">Loading…</p>;

  if (status === "unauthenticated") {
    return (
      <section className="mx-auto flex max-w-xl flex-1 flex-col items-center justify-center gap-5 p-8 text-center">
        <h1 className="text-4xl font-bold">Organize any project, one card at a time</h1>
        <p className="text-gray-600">
          Boards, lists and cards you can drag between columns, saved to your account, plus an AI summary of where
          each board stands.
        </p>
        <button onClick={() => signIn("google")} className="rounded bg-[#0c66e4] px-5 py-2.5 font-medium text-white hover:bg-[#0055cc]">
          Sign in with Google
        </button>
        <p className="text-xs text-gray-500">New accounts start with a sample board.</p>
      </section>
    );
  }

  return (
    <section className="mx-auto w-full max-w-5xl p-6">
      <h1 className="mb-4 text-xl font-semibold">Your boards</h1>
      {message && <p role="alert" className="mb-4 rounded bg-red-50 p-3 text-sm text-red-700">{message}</p>}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {boards?.map((b) => (
          <Link
            key={b.id}
            href={`/boards/${b.id}`}
            className="flex h-28 flex-col justify-between rounded-lg bg-gradient-to-br from-[#0c66e4] to-[#6e5dc6] p-3 text-white shadow hover:opacity-90"
          >
            <span className="font-semibold break-words">{b.title}</span>
            <span className="text-xs opacity-80">{b.cardCount} cards</span>
          </Link>
        ))}

        <form onSubmit={create} className="flex h-28 flex-col justify-between rounded-lg bg-white p-3 shadow">
          <label htmlFor="new-board" className="text-sm font-medium text-gray-700">Create a board</label>
          <input
            id="new-board"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={100}
            placeholder="Board title"
            className="rounded border border-gray-300 px-2 py-1 text-sm"
          />
          <button className="rounded bg-[#0c66e4] py-1 text-sm text-white hover:bg-[#0055cc] disabled:opacity-50" disabled={!title.trim() || creating}>
            {creating ? "Creating…" : "Create"}
          </button>
        </form>
      </div>
      {boards === null && !message && <p className="mt-4 text-gray-500">Loading boards…</p>}
    </section>
  );
}
