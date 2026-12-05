"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn, useSession } from "next-auth/react";
import { motion } from "motion/react";

import { AnimatedNumber, EmptyState, Icon, PALETTE, PALETTE_INK, SOFT, SPRING, Skeleton, colorIndex, timeAgo, useToast } from "@components/ui";
import { BlueprintReveal, ParticleField, useJelly } from "@components/effects";

const greeting = () => {
  const h = new Date().getHours();
  return h < 5 ? "Burning the midnight oil" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
};

export default function Home() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const toast = useToast();
  const [boards, setBoards] = useState(null);
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [creating, setCreating] = useState(false);
  const busy = useRef(false);
  const page = useRef(null);
  useJelly(page, { ready: status === "authenticated" });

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
      toast(`Board “${data.title}” created`);
      router.push(`/boards/${data.id}`); // stays "creating" while the board page opens
    } catch (err) {
      setMessage(err instanceof TypeError ? "Could not reach the server" : err.message);
      busy.current = false;
      setCreating(false);
    }
  };

  if (status === "loading")
    return (
      <div className="mx-auto w-full max-w-6xl space-y-4 px-4 py-10 sm:px-8" aria-label="Loading">
        <Skeleton className="h-10 w-72" />
        <Skeleton className="h-28" />
      </div>
    );

  if (status === "unauthenticated") return <Landing />;

  const firstName = (session.user.name ?? "").split(" ")[0];
  const stats = boards && [
    { label: "Boards", value: boards.length, icon: "board", color: 0 },
    { label: "Cards in play", value: boards.reduce((n, b) => n + b.cardCount, 0), icon: "flag", color: 1 },
    { label: "Shared with you", value: boards.filter((b) => b.role !== "owner").length, icon: "share", color: 2 },
    { label: "Active today", value: boards.filter((b) => new Date(b.updatedAt).toDateString() === new Date().toDateString()).length, icon: "bolt", color: 4 },
  ];
  const recent = boards ? [...boards].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)).slice(0, 5) : [];

  return (
    <section ref={page} className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-8 lg:py-10">
      {/* Greeting + quick create, over the particle floor */}
      <div className="relative isolate flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <ParticleField className="-inset-x-4 -top-8 -bottom-8 sm:-inset-x-8 lg:-top-10" />
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={SOFT}>
          <p className="eyebrow">{new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}</p>
          <h1 className="mt-1 text-4xl font-extrabold tracking-[-0.03em] sm:text-5xl">
            {greeting()}
            {firstName && <>, <span className="orange_gradient">{firstName}</span></>}
          </h1>
          <p className="mt-2 text-ink-mute">Here's your playground. Pick a board, or start something new.</p>
        </motion.div>

        <form onSubmit={create} className="flex w-full gap-2 rounded-2xl border-[1.5px] border-line bg-paper p-1.5 shadow-[var(--shadow-sticker)] lg:w-[400px]">
          <label htmlFor="new-board" className="sr-only">New board</label>
          <input
            id="new-board"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={100}
            placeholder="New board, e.g. Exam prep"
            className="min-w-0 flex-1 bg-transparent px-3 text-sm outline-none placeholder:text-[#9a93a3]"
          />
          <button className="accent_btn" disabled={!title.trim() || creating}>
            <Icon name="plus" size={16} />
            {creating ? "Creating…" : "Create board"}
          </button>
        </form>
      </div>

      {message && <p role="alert" className="mt-5 rounded-2xl border border-danger/30 bg-danger-soft p-3 text-sm text-danger-ink">{message}</p>}

      {/* Stat tiles */}
      <div className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {(stats ?? [0, 1, 2, 3]).map((s, i) =>
          stats ? (
            <motion.div
              key={s.label}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...SOFT, delay: i * 0.06 }}
              whileHover={{ y: -3 }}
            >
            {/* Jelly on an inner layer: motion owns the outer transform */}
            <div className="jelly-y relative h-full overflow-hidden rounded-[20px] border border-line bg-paper p-4 shadow-[var(--shadow-sticker)]" style={{ "--lag": 0.55 + i * 0.12 }}>
              <span
                className="absolute -top-6 -right-6 h-20 w-20 rounded-full opacity-15"
                style={{ background: PALETTE[s.color] }}
                aria-hidden="true"
              />
              <span className="flex h-8 w-8 items-center justify-center rounded-xl text-white" style={{ background: PALETTE[s.color] }}>
                <Icon name={s.icon} size={16} />
              </span>
              <p className="mt-3 text-3xl font-extrabold tracking-tight">
                <AnimatedNumber value={s.value} />
              </p>
              <p className="text-sm font-medium text-ink-mute">{s.label}</p>
            </div>
            </motion.div>
          ) : (
            <Skeleton key={s} className="h-[124px] rounded-[20px]" />
          )
        )}
      </div>

      <div className="mt-10 grid grid-cols-1 gap-8 xl:grid-cols-[1fr_300px]">
        {/* Boards */}
        <div>
          <div className="mb-4 flex items-baseline justify-between">
            <h2 className="text-xl font-extrabold tracking-tight">Your boards</h2>
            {boards?.length > 0 && <p className="text-sm text-ink-mute">{boards.length} total</p>}
          </div>
          {boards === null && !message && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2" aria-label="Loading boards">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-44 rounded-[22px]" />
              ))}
            </div>
          )}
          {boards?.length === 0 && (
            <EmptyState title="No boards yet" text="Name your first board above. Lists for To Do, In Progress and Done come ready to go." />
          )}
          {boards?.length > 0 && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {boards.map((b, i) => (
                <BoardTile key={b.id} board={b} index={i} />
              ))}
            </div>
          )}
        </div>

        {/* Activity */}
        <aside aria-label="Recently active">
          <h2 className="mb-4 text-xl font-extrabold tracking-tight">Recently active</h2>
          <ol className="relative space-y-1 rounded-[22px] border border-line bg-paper p-3 shadow-[var(--shadow-sticker)]">
            {boards === null && [0, 1, 2].map((i) => <Skeleton key={i} className="m-2 h-10" />)}
            {boards?.length === 0 && <li className="p-3 text-sm text-ink-mute">Activity shows up here as you work.</li>}
            {recent.map((b, i) => (
              <motion.li key={b.id} initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} transition={{ ...SOFT, delay: 0.15 + i * 0.05 }}>
                <Link href={`/boards/${b.id}`} className="group flex items-center gap-3 rounded-xl p-2 transition-colors hover:bg-canvas">
                  <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white" style={{ background: PALETTE[colorIndex(b.id)] }}>
                    <Icon name="board" size={16} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{b.title}</span>
                    <span className="block text-xs text-ink-mute">
                      Updated {timeAgo(b.updatedAt)} · {b.cardCount} card{b.cardCount === 1 ? "" : "s"}
                    </span>
                  </span>
                  <Icon name="arrow" size={16} className="text-ink-mute transition-transform group-hover:translate-x-0.5" />
                </Link>
              </motion.li>
            ))}
          </ol>
        </aside>
      </div>
    </section>
  );
}

/** A colourful board tile with a doodle of its columns; it tilts toward the pointer. */
function BoardTile({ board: b, index }) {
  const c = colorIndex(b.id);
  const bars = [0, 1, 2].map((k) => 34 + (([...b.id].reduce((h, ch) => h + ch.charCodeAt(0) * (k + 3), 0) % 5) * 9));
  return (
    <motion.div
      initial={{ opacity: 0, y: 18, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ ...SOFT, delay: Math.min(index, 8) * 0.05 }}
      whileHover={{ y: -5, rotate: index % 2 ? 0.6 : -0.6 }}
      whileTap={{ scale: 0.98 }}
    >
      <Link
        href={`/boards/${b.id}`}
        className="jelly-y group relative flex h-44 flex-col justify-between overflow-hidden rounded-[22px] border border-line bg-paper p-5 shadow-[var(--shadow-sticker)] transition-shadow hover:shadow-[var(--shadow-lift)]"
        style={{ "--lag": 1 + Math.floor(index / 2) * 0.15 + (index % 2) * 0.08 }}
      >
        {/* The tile's blueprint: the same layout as line work, under a liquid lens that follows the pointer */}
        <BlueprintReveal>
          <span className="bp-label absolute top-5 left-5">Board · {b.role}</span>
          <span className="absolute top-10 right-24 left-5 line-clamp-2 text-lg leading-snug font-bold break-words">{b.title}</span>
          <span className="bp-label absolute bottom-5 left-5">
            {b.cardCount} card{b.cardCount === 1 ? "" : "s"}
            {b.updatedAt && ` · ${new Date(b.updatedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`}
          </span>
          <span className="absolute right-5 bottom-5 flex items-end gap-1.5">
            {bars.map((h, k) => (
              <span key={k} className="bp-line w-3.5 rounded-full" style={{ height: h }} />
            ))}
          </span>
          <span className="bp-label absolute right-5" style={{ bottom: 28 + Math.max(...bars) }}>
            ↕ {Math.max(...bars)}
          </span>
        </BlueprintReveal>
        <span className="absolute inset-y-0 right-0 w-28 opacity-90" style={{ background: `linear-gradient(135deg, transparent, ${PALETTE[c]}22)` }} aria-hidden="true" />
        <span className="absolute right-5 bottom-5 flex items-end gap-1.5" aria-hidden="true">
          {bars.map((h, k) => (
            <span
              key={k}
              className="w-3.5 origin-bottom rounded-full transition-transform duration-300 group-hover:scale-y-110"
              style={{ height: h, background: PALETTE[(c + k) % PALETTE.length], transitionDelay: `${k * 40}ms` }}
            />
          ))}
        </span>
        <span className="relative flex items-start justify-between gap-2 pr-2">
          <span className="line-clamp-2 text-lg font-extrabold tracking-tight break-words">{b.title}</span>
          {(b.role === "member" || b.role === "viewer") && (
            <span className="chip shrink-0" style={{ background: `${PALETTE[c]}1f`, color: PALETTE_INK[c] }}>
              {b.role === "viewer" ? "View only" : "Shared"}
            </span>
          )}
        </span>
        <span className="relative text-sm text-ink-mute">
          <span className="font-semibold text-ink">{b.cardCount}</span> card{b.cardCount === 1 ? "" : "s"}
          {b.updatedAt && ` · updated ${new Date(b.updatedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`}
          <span className="mt-2 flex items-center gap-1 text-xs font-semibold" style={{ color: PALETTE_INK[c] }}>
            Open board <Icon name="arrow" size={14} className="transition-transform group-hover:translate-x-1" />
          </span>
        </span>
      </Link>
    </motion.div>
  );
}

/** Signed-out landing: a playful hero with a living mini board. */
function Landing() {
  const cols = [
    { title: "To Do", color: 0, cards: ["Sketch the idea", "Invite the team"] },
    { title: "Doing", color: 1, cards: ["Build the board"] },
    { title: "Done", color: 2, cards: ["Sign in with Google", "Get a sample board"] },
  ];
  return (
    <section className="relative isolate mx-auto grid w-full max-w-6xl flex-1 items-center gap-12 px-4 py-10 sm:px-8 lg:grid-cols-2">
      <ParticleField className="inset-0" />
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={SOFT}>
        <span className="chip bg-accent-soft text-accent-ink">
          <Icon name="sparkle" size={13} /> With an AI summary for every board
        </span>
        <h1 className="mt-4 text-5xl leading-[1.05] font-extrabold tracking-[-0.04em] sm:text-6xl">
          Plan your projects
          <br />
          <span className="orange_gradient">one card at a time</span>
        </h1>
        <p className="mt-5 max-w-xl text-lg text-ink-mute">
          Boards, lists and cards you drag between columns. Share with your team, set priorities and deadlines, and ask the AI where
          things stand.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <button onClick={() => signIn("google")} className="accent_btn px-6 py-3 text-base">
            Sign in with Google
          </button>
          <p className="text-xs text-ink-mute">New accounts start with a sample board.</p>
        </div>
      </motion.div>

      <div className="relative" aria-hidden="true">
        <motion.div
          className="absolute -top-8 -left-6 h-40 w-40 rounded-full blur-2xl"
          style={{ background: "#7c5cff33" }}
          animate={{ scale: [1, 1.15, 1] }}
          transition={{ duration: 6, repeat: Infinity }}
        />
        <div className="relative grid grid-cols-3 gap-3 rounded-[28px] border border-line bg-paper p-4 shadow-[var(--shadow-pop)]">
          <BlueprintReveal>
            <span className="absolute inset-4 grid grid-cols-3 gap-3">
              {cols.map((col) => (
                <span key={col.title} className="bp-line block rounded-[18px] p-2.5">
                  <span className="bp-label block">{col.title}</span>
                  {col.cards.map((t) => (
                    <span key={t} className="bp-line mt-2 block rounded-xl p-2 text-[10px]">
                      {t}
                    </span>
                  ))}
                </span>
              ))}
            </span>
          </BlueprintReveal>
          {cols.map((col, ci) => (
            <div key={col.title} className="column rounded-[18px] p-2.5" style={{ "--col": PALETTE[col.color] }}>
              <p className="mb-2 flex items-center gap-1.5 text-xs font-bold">
                <span className="h-2 w-2 rounded-full" style={{ background: PALETTE[col.color] }} />
                {col.title}
              </p>
              {col.cards.map((t, k) => (
                <motion.div
                  key={t}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: [0, -3, 0] }}
                  transition={{ opacity: { delay: 0.3 + (ci * 2 + k) * 0.12 }, y: { duration: 3 + k, repeat: Infinity, delay: ci * 0.4 } }}
                  className="mb-2 rounded-xl bg-paper p-2 text-[11px] font-semibold shadow-[var(--shadow-sticker)]"
                >
                  {col.title === "Done" && <span className="mr-1 text-done">✓</span>}
                  {t}
                </motion.div>
              ))}
            </div>
          ))}
        </div>
        <motion.div
          className="absolute -right-3 -bottom-6 flex items-center gap-2 rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white shadow-[var(--shadow-pop)]"
          initial={{ opacity: 0, scale: 0.8, rotate: -6 }}
          animate={{ opacity: 1, scale: 1, rotate: -3 }}
          transition={{ ...SPRING, delay: 0.9 }}
        >
          <Icon name="sparkle" size={16} /> 2 cards done today
        </motion.div>
      </div>
    </section>
  );
}
