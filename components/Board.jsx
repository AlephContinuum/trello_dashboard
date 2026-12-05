"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { DragDropContext, Droppable, Draggable } from "@hello-pangea/dnd";
import { AnimatePresence, motion } from "motion/react";

import { moveCard, LIMITS, PRIORITIES, cardStatus, isDoneList, renameList, todayLocal } from "@lib/board";
import Avatar, { displayName } from "@components/Avatar";
import AiText from "@components/AiText";
import { useJelly } from "@components/effects";
import {
  AnimatedNumber,
  CloseButton,
  Icon,
  Modal,
  Notice,
  PALETTE,
  PALETTE_INK,
  ProgressRing,
  SOFT,
  Skeleton,
  useConfetti,
  useToast,
} from "@components/ui";

const newId = () => crypto.randomUUID();
const colOf = (i) => PALETTE[i % PALETTE.length];
const inkOf = (i) => PALETTE_INK[i % PALETTE_INK.length];

// IMPORTANT for drag-and-drop: no transform, filter or backdrop-filter on any ancestor of a card
// (board scroller, columns, lists). The dragged card is position: fixed and would drift.
// Motion lives on each card's inner layer, on overlays, and on the header only.

export default function Board({ id }) {
  const router = useRouter();
  const toast = useToast();
  const confetti = useConfetti();
  const [board, setBoard] = useState(null);
  const [status, setStatus] = useState("loading"); // loading | ready | signin | missing | error
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [openCard, setOpenCard] = useState(null); // { listId, cardId }
  const [newCardList, setNewCardList] = useState(null); // id of the list a new card is being written for
  const [summary, setSummary] = useState({ state: "idle", text: "" }); // idle | loading | done | error
  const [sharing, setSharing] = useState(false);

  const boardRef = useRef(null); // latest board, so quick successive changes build on each other
  const queue = useRef(Promise.resolve()); // saves run one after another, in order
  const pending = useRef(0);
  const unsaved = useRef(false); // last save failed; cleared by the next successful save (it sends the whole board)
  const scroller = useRef(null); // the sideways board scroll, which drives the cards' jelly
  const dragging = useRef(false); // freezes the jelly while a card is dragged
  const version = useRef(null); // updatedAt of the last save we know about, so others' newer saves aren't overwritten
  useJelly(scroller, { axis: "x", sourceRef: scroller, pausedRef: dragging, ready: status === "ready" });
  const [landed, setLanded] = useState(null); // id of the card that just dropped, for its squish
  // Where the pointer grabbed a card, so its drag token folds up around the pointer (--ox, --oy on the card face)
  useEffect(() => {
    const root = scroller.current;
    if (status !== "ready" || !root) return;
    const grab = (e) => {
      const face = e.target.closest?.("[data-rfd-drag-handle-draggable-id]")?.querySelector(".card-face");
      if (!face) return;
      const r = face.getBoundingClientRect();
      face.style.setProperty("--ox", `${Math.round(e.clientX - r.left)}px`);
      face.style.setProperty("--oy", `${Math.round(e.clientY - r.top)}px`);
    };
    // A keyboard drag has no pointer: fold around the card's top instead of a stale grab point
    const key = (e) => {
      const face = e.target.closest?.("[data-rfd-drag-handle-draggable-id]")?.querySelector(".card-face");
      face?.style.removeProperty("--ox");
      face?.style.removeProperty("--oy");
    };
    root.addEventListener("pointerdown", grab);
    root.addEventListener("keydown", key);
    return () => {
      root.removeEventListener("pointerdown", grab);
      root.removeEventListener("keydown", key);
    };
  }, [status]);
  // The colour of the list a dragged card is over: its token takes that colour
  const listColor = (listId) => {
    const k = board?.lists.findIndex((l) => l.id === listId) ?? -1;
    return k < 0 ? null : isDoneList(board.lists[k]) ? "#12b76a" : colOf(k);
  };

  useEffect(() => {
    fetch(`/api/boards/${id}`)
      .then(async (res) => {
        if (res.status === 401) return setStatus("signin");
        if (res.status === 404) return setStatus("missing");
        if (!res.ok) return setStatus("error");
        const data = await res.json();
        version.current = data.updatedAt;
        boardRef.current = data;
        setBoard(data);
        setStatus("ready");
      })
      .catch(() => setStatus("error"));
  }, [id]);

  // Warn before closing the tab while a change is still being saved or failed to save
  useEffect(() => {
    const warn = (e) => {
      if (pending.current > 0 || unsaved.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  /** Applies a change on screen right away, then saves the whole board in the background. */
  const change = (fn) => {
    const next = fn(boardRef.current);
    boardRef.current = next;
    setBoard(next);
    pending.current += 1;
    setSaving(true);
    queue.current = queue.current.then(async () => {
      try {
        const res = await fetch(`/api/boards/${id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          // Read version at send time: the save before this one may have just updated it
          body: JSON.stringify({ title: next.title, lists: next.lists, version: version.current }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Save failed");
        version.current = data.updatedAt;
        unsaved.current = false;
        setSaveError("");
      } catch (e) {
        unsaved.current = true;
        // fetch() throws a TypeError when the network is down
        const reason = e instanceof TypeError ? "Could not reach the server" : e.message;
        setSaveError(`${reason}. Your last change was not saved.`);
      } finally {
        pending.current -= 1;
        if (pending.current === 0) setSaving(false);
      }
    });
  };

  const updateList = (listId, fn) => change((b) => ({ ...b, lists: b.lists.map((l) => (l.id === listId ? fn(l) : l)) }));
  const updateCards = (listId, fn) => updateList(listId, (l) => ({ ...l, cards: fn(l.cards) }));

  /** Confetti from wherever the card now sits on screen, once React has drawn it there. */
  const celebrate = (cardId, title, at, refocus = false) => {
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const el = document.querySelector(`[data-rfd-draggable-id="${cardId}"]`);
        const r = el?.getBoundingClientRect();
        if (r) confetti(r.left + r.width / 2, r.top + 12);
        else if (at) confetti(at.x, at.y);
        // The card re-rendered in another list, so keyboard focus would fall back to the page: keep it on the card
        if (refocus) el?.querySelector("[data-rfd-drag-handle-draggable-id], [role=button]")?.focus();
      })
    );
    toast(`Nice! “${title}” is done`, "celebrate");
  };

  const onDragEnd = ({ source, destination, draggableId }) => {
    if (!destination) return;
    if (source.droppableId === destination.droppableId && source.index === destination.index) return;
    // The server rejects a list over the card limit, so a card dropped into a full list snaps back
    const lists = boardRef.current.lists;
    const target = lists.find((l) => l.id === destination.droppableId);
    if (source.droppableId !== destination.droppableId && target.cards.length >= LIMITS.cards) return;
    const from = lists.find((l) => l.id === source.droppableId);
    const card = from.cards[source.index];
    change((b) => ({
      ...b,
      lists: moveCard(b.lists, { listId: source.droppableId, index: source.index }, { listId: destination.droppableId, index: destination.index }),
    }));
    if (card && isDoneList(target) && !isDoneList(from)) celebrate(draggableId, card.title);
  };

  /** The check button on a card: moves it to the top of the first Done column. */
  const completeCard = (listId, card, at) => {
    const done = boardRef.current.lists.find((l) => isDoneList(l));
    if (!done || done.id === listId || done.cards.length >= LIMITS.cards) return;
    const from = boardRef.current.lists.find((l) => l.id === listId);
    change((b) => ({
      ...b,
      lists: moveCard(b.lists, { listId, index: from.cards.findIndex((c) => c.id === card.id) }, { listId: done.id, index: 0 }),
    }));
    celebrate(card.id, card.title, at, true);
  };

  const deleteList = (list) => {
    const n = list.cards.length;
    if (n && !confirm(`Delete "${list.title}" and its ${n} card${n === 1 ? "" : "s"}?`)) return;
    change((b) => ({ ...b, lists: b.lists.filter((l) => l.id !== list.id) }));
  };

  const deleteBoard = async () => {
    if (!confirm(`Delete the board "${board.title}"? This can't be undone.`)) return;
    await queue.current;
    const res = await fetch(`/api/boards/${id}`, { method: "DELETE" });
    if (res.ok) {
      toast(`Board “${board.title}” deleted`);
      router.push("/");
    } else setSaveError("Could not delete the board");
  };

  const leaveBoard = async () => {
    if (!confirm(`Leave "${board.title}"? The owner would have to share it again.`)) return;
    await queue.current;
    const res = await fetch(`/api/boards/${id}/members`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: board.me }),
    }).catch(() => null);
    if (res?.ok) {
      toast(`You left “${board.title}”`);
      router.push("/");
    } else setSaveError("Could not leave the board");
  };

  // Sharing isn't part of the saved board, so it updates state directly (no PUT)
  const setPeople = (people) => {
    boardRef.current = { ...boardRef.current, people };
    setBoard(boardRef.current);
  };

  const runSummary = async () => {
    setSummary({ state: "loading", text: "" });
    await queue.current; // summarize what is saved, including the latest changes
    try {
      const res = await fetch(`/api/boards/${id}/summary`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // The server can't know the viewer's time zone, so "overdue" uses the browser's date
        body: JSON.stringify({ today: todayLocal() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Summary failed");
      setSummary({ state: "done", text: data.summary });
    } catch (e) {
      setSummary({ state: "error", text: e.message });
    }
  };

  if (status === "loading") return <BoardSkeleton />;
  if (status === "signin")
    return (
      <Notice text="Sign in to see this board.">
        <button onClick={() => signIn("google")} className="accent_btn">Sign in with Google</button>
      </Notice>
    );
  if (status !== "ready")
    return (
      <Notice text={status === "missing" ? "This board doesn't exist, or it isn't shared with you." : "Could not load the board."}>
        <Link href="/" className="outline_btn">Back to your boards</Link>
      </Notice>
    );

  const openIndex = openCard ? board.lists.findIndex((l) => l.id === openCard.listId) : -1;
  const open = openIndex >= 0 && board.lists[openIndex].cards.find((c) => c.id === openCard.cardId);
  const newIndex = newCardList ? board.lists.findIndex((l) => l.id === newCardList) : -1;
  const saveState = saving ? "Saving…" : saveError ? "Not saved" : "All changes saved";
  const dot = saving ? "bg-warn" : saveError ? "bg-danger" : "bg-done";
  const today = todayLocal();
  const canEdit = board.role !== "viewer";
  const isOwner = board.role === "owner";
  const person = (userId) => board.people.find((p) => p.id === userId);
  const hasDone = board.lists.some((l) => isDoneList(l));

  // Board stats, all from the real board
  let total = 0, done = 0, overdue = 0, dueSoon = 0, behind = 0;
  for (const l of board.lists) {
    const isDone = isDoneList(l);
    for (const c of l.cards) {
      total += 1;
      if (isDone) done += 1;
      const s = cardStatus(c, isDone, today);
      if (s.overdue) overdue += 1;
      else if (s.dueSoon) dueSoon += 1;
      if (s.behindPlan) behind += 1;
    }
  }
  const stats = [
    { label: "Cards", value: total, tone: "text-ink" },
    { label: "Done", value: done, tone: "text-done-ink" },
    { label: "Overdue", value: overdue, tone: overdue ? "text-danger-ink" : "text-ink" },
    { label: "Due soon", value: dueSoon, tone: dueSoon ? "text-warn-ink" : "text-ink" },
    { label: "Behind plan", value: behind, tone: behind ? "text-plan-ink" : "text-ink" },
  ];

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      {/* Header plate */}
      <motion.div className="px-4 pt-5 sm:px-8" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} transition={SOFT}>
        <Link href="/" className="inline-flex items-center gap-1 text-sm font-medium text-ink-mute hover:text-ink">
          <Icon name="arrow" size={14} className="rotate-180" /> All boards
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-3">
          <ProgressRing value={total ? done / total : 0} size={54} label={`${done} of ${total} cards done`} />
          <div className="flex min-w-0 flex-col">
            <EditableText
              value={board.title}
              max={LIMITS.title}
              label="Board title"
              onSave={(title) => {
                change((b) => ({ ...b, title }));
                // The sidebar lists board titles: refresh it once the new title is saved
                queue.current.then(() => window.dispatchEvent(new Event("boards-changed")));
              }}
              readOnly={!canEdit}
              className="max-w-full text-2xl font-extrabold tracking-[-0.03em] sm:text-[32px] sm:leading-10"
            />
            <div className="flex flex-wrap items-center gap-2 px-1.5 pt-0.5">
              {!isOwner && (
                <span className="chip bg-accent-soft text-accent-ink">{canEdit ? "Shared with you" : "View only"}</span>
              )}
              <span className="flex items-center gap-1.5 text-xs font-medium text-ink-mute" aria-live="polite">
                <span className={`h-2 w-2 rounded-full ${dot} ${saving ? "animate-pulse-dot" : ""}`} aria-hidden="true" />
                {saveState}
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
            <People people={board.people} />
            <button onClick={runSummary} disabled={summary.state === "loading"} className="accent_btn">
              <Icon name="sparkle" size={16} />
              {summary.state === "loading" ? "Summarizing…" : "AI summary"}
            </button>
            {isOwner && (
              <button onClick={() => setSharing(true)} className="outline_btn">
                <Icon name="share" size={16} />
                Share
              </button>
            )}
            {isOwner ? (
              <button onClick={deleteBoard} className="ghost_btn">
                <Icon name="trash" size={16} />
                Delete board
              </button>
            ) : (
              <button onClick={leaveBoard} className="ghost_btn">
                <Icon name="leave" size={16} />
                Leave board
              </button>
            )}
          </div>
        </div>

        {/* Stats strip */}
        <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-2 rounded-2xl border border-line bg-paper/80 px-4 py-2.5 shadow-[var(--shadow-sticker)] sm:w-fit">
          {stats.map((s, i) => (
            <div key={s.label} className={`flex items-baseline gap-2 ${i ? "sm:border-l sm:border-line sm:pl-6" : ""}`}>
              <dt className="text-xs font-semibold text-ink-mute">{s.label}</dt>
              <dd className={`text-lg font-extrabold ${s.tone}`}>
                <AnimatedNumber value={s.value} />
              </dd>
            </div>
          ))}
        </dl>

        {saveError && (
          <motion.div
            role="alert"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            className="mt-4 flex flex-wrap items-center gap-x-3 rounded-2xl border border-danger/30 bg-danger-soft px-4 py-2.5 text-sm font-medium text-danger-ink"
          >
            {saveError}
            <button onClick={() => location.reload()} className="font-bold underline">Reload board</button>
          </motion.div>
        )}

        <AnimatePresence>
          {summary.state !== "idle" && (
            <motion.section
              key="summary"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={SOFT}
              className="overflow-hidden"
              aria-live="polite"
              aria-label="AI board summary"
            >
              <div className="relative mt-4 max-w-3xl overflow-hidden rounded-[22px] border border-accent/25 bg-paper p-5 shadow-[var(--shadow-sticker)]">
                <span className="absolute inset-y-0 left-0 w-1.5 bg-gradient-to-b from-grape via-bubble to-tangerine" aria-hidden="true" />
                <div className="mb-2 flex items-center justify-between">
                  <h2 className="flex items-center gap-2 text-sm font-bold">
                    <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-accent text-white">
                      <Icon name="sparkle" size={14} />
                    </span>
                    AI summary
                  </h2>
                  {summary.state !== "loading" && <CloseButton onClick={() => setSummary({ state: "idle", text: "" })} label="Close summary" />}
                </div>
                {summary.state === "loading" ? (
                  <div className="space-y-2 py-1" aria-label="Writing the summary">
                    <Skeleton className="h-3.5 w-11/12" />
                    <Skeleton className="h-3.5 w-9/12" />
                    <Skeleton className="h-3.5 w-10/12" />
                  </div>
                ) : summary.state === "error" ? (
                  <p className="text-sm leading-relaxed text-danger-ink">{summary.text}</p>
                ) : (
                  <AiText text={summary.text} />
                )}
              </div>
            </motion.section>
          )}
        </AnimatePresence>
      </motion.div>

      {/* Columns. No transforms or filters from here down to the cards (drag-and-drop) */}
      <DragDropContext
        onBeforeCapture={() => {
          dragging.current = true;
          scroller.current?.style.setProperty("--jelly", "0"); // cards stand still before the drag measures them
        }}
        onDragEnd={(result) => {
          dragging.current = false;
          onDragEnd(result);
          if (result.destination) {
            setLanded(result.draggableId);
            setTimeout(() => setLanded((id) => (id === result.draggableId ? null : id)), 700);
          }
        }}
      >
        <div ref={scroller} className="soft-scroll flex flex-1 items-start gap-4 overflow-x-auto px-4 pt-5 pb-10 sm:px-8">
          {board.lists.map((list, i) => {
            const isDone = isDoneList(list);
            const color = isDone ? "#12b76a" : colOf(i);
            return (
              <section
                key={list.id}
                className="column relative flex w-[296px] shrink-0 flex-col rounded-[22px] p-2.5 pt-3.5"
                style={{ "--col": color }}
                aria-label={list.title}
              >
                <span className="absolute inset-x-5 top-0 h-1 rounded-b-full" style={{ background: color }} aria-hidden="true" />
                <div className="mb-2 flex items-center gap-1.5 px-1">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-white" style={{ background: color }} aria-hidden="true">
                    {isDone ? <Icon name="check" size={14} strokeWidth={2.5} /> : <span className="h-2 w-2 rounded-full bg-white" />}
                  </span>
                  <EditableText
                    value={list.title}
                    max={LIMITS.title}
                    label="List title"
                    onSave={(title) => updateList(list.id, (l) => renameList(l, title))}
                    readOnly={!canEdit}
                    className="flex-1 text-[15px] font-bold tracking-tight"
                  />
                  <span className="rounded-full bg-paper px-2 py-0.5 text-xs font-bold tabular-nums" style={{ color: isDone ? "#067647" : inkOf(i) }}>
                    {list.cards.length}
                  </span>
                  {canEdit && (
                    <>
                      <button
                        onClick={() => updateList(list.id, (l) => ({ ...l, isDone: !isDoneList(l) }))}
                        aria-pressed={isDone}
                        aria-label={`Done column: ${list.title}`}
                        title={isDone ? "Done column: its cards never show as late. Click to unmark." : "Mark as the Done column"}
                        className={`icon_btn ${isDone ? "bg-done-soft text-done-ink" : ""}`}
                      >
                        <Icon name="check" size={16} strokeWidth={isDone ? 2.5 : 1.75} />
                      </button>
                      <button onClick={() => deleteList(list)} aria-label={`Delete list ${list.title}`} title="Delete list" className="icon_btn hover:text-danger-ink">
                        <Icon name="trash" size={16} />
                      </button>
                    </>
                  )}
                </div>

                <Droppable droppableId={list.id}>
                  {(provided, snapshot) => (
                    <ul
                      ref={provided.innerRef}
                      {...provided.droppableProps}
                      // min-h-14: an empty list still has a card-sized drop zone
                      className={`min-h-14 space-y-2 rounded-2xl p-0.5 transition-colors ${snapshot.isDraggingOver ? "drop-glow" : ""}`}
                      style={
                        snapshot.isDraggingOver
                          ? { background: `color-mix(in srgb, ${color} 14%, transparent)`, outline: `2px dashed ${color}`, outlineOffset: 2 }
                          : undefined
                      }
                    >
                      {list.cards.length === 0 && !snapshot.isDraggingOver && (
                        <li className="pointer-events-none rounded-2xl border-[1.5px] border-dashed px-3 py-4 text-center text-xs font-medium text-ink-mute" style={{ borderColor: `${color}55` }} aria-hidden="true">
                          {isDone ? "Drop finished cards here" : "Nothing here yet"}
                        </li>
                      )}
                      {list.cards.map((card, index) => (
                        <Draggable key={card.id} draggableId={card.id} index={index} isDragDisabled={!canEdit}>
                          {(provided, snapshot) => (
                            <li ref={provided.innerRef} {...provided.draggableProps} className="group relative block rounded-[14px]">
                              {/* The card is the drag handle and opens the editor; the check button sits beside it, not inside a button */}
                              <div
                                {...provided.dragHandleProps}
                                // The drag library drops these when dragging is off (viewers), but viewers still open cards
                                tabIndex={0}
                                role="button"
                                onClick={() => setOpenCard({ listId: list.id, cardId: card.id })}
                                // Space picks the card up for keyboard dragging; Enter opens it.
                                // preventDefault: otherwise the same Enter also submits the editor that just opened
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    setOpenCard({ listId: list.id, cardId: card.id });
                                  }
                                }}
                                // Jelly on this inner handle only, never on the li the drag library moves
                                className={`block cursor-pointer rounded-[14px] outline-offset-2 ${snapshot.isDragging ? "" : "jelly-x"}`}
                                style={{ "--lag": 0.7 + (i % 4) * 0.18 }}
                              >
                                {/* The landing squish lives on this inner wrapper, never on the li the drag library moves */}
                                <div className={`rounded-[14px] ${landed === card.id ? "animate-land" : ""}`}>
                                  <CardFace
                                    card={card}
                                    done={isDone}
                                    today={today}
                                    assignee={person(card.assignee)}
                                    dragging={snapshot.isDragging}
                                    // While carried it is a token in the colour of the list below; it unfolds as it drops
                                    shape={snapshot.isDragging && !snapshot.isDropAnimating ? listColor(snapshot.draggingOver) ?? color : null}
                                    color={color}
                                    roomForCheck={canEdit && hasDone && !isDone}
                                  />
                                </div>
                              </div>
                              {canEdit && hasDone && !isDone && !snapshot.isDragging && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    const r = e.currentTarget.getBoundingClientRect();
                                    completeCard(list.id, card, { x: r.left + r.width / 2, y: r.top });
                                  }}
                                  aria-label={`Mark “${card.title}” as done`}
                                  title="Mark as done"
                                  className="absolute top-2 right-2 flex h-7 w-7 items-center justify-center rounded-full border-2 border-line-strong bg-paper text-transparent opacity-0 transition-all duration-200 group-hover:-translate-y-0.5 group-hover:opacity-100 group-focus-within:opacity-100 hover:scale-110 hover:border-done hover:bg-done-soft hover:text-done-ink focus-visible:opacity-100 [@media(hover:none)]:border-[#8f8698] [@media(hover:none)]:text-ink-mute [@media(hover:none)]:opacity-100"
                                >
                                  <Icon name="check" size={14} strokeWidth={3} />
                                </button>
                              )}
                            </li>
                          )}
                        </Draggable>
                      ))}
                      {provided.placeholder}
                    </ul>
                  )}
                </Droppable>

                {canEdit && list.cards.length < LIMITS.cards && (
                  <AddForm label="Add a card" color={color} onOpen={() => setNewCardList(list.id)} />
                )}
              </section>
            );
          })}

          {canEdit && board.lists.length < LIMITS.lists && (
            <div className="w-[296px] shrink-0 rounded-[22px] border-2 border-dashed p-2.5" style={{ borderColor: `${colOf(board.lists.length)}66` }}>
              <AddForm
                label="Add a list"
                placeholder="List title"
                max={LIMITS.title}
                color={colOf(board.lists.length)}
                onAdd={(title) => change((b) => ({ ...b, lists: [...b.lists, { id: newId(), title, isDone: false, cards: [] }] }))}
              />
            </div>
          )}
        </div>
      </DragDropContext>

      <AnimatePresence>
        {open && (
          <CardModal
            key={open.id}
            card={open}
            listTitle={board.lists[openIndex].title}
            color={isDoneList(board.lists[openIndex]) ? "#12b76a" : colOf(openIndex)}
            people={board.people}
            readOnly={!canEdit}
            onClose={() => setOpenCard(null)}
            onSave={(patch) => updateCards(openCard.listId, (cards) => cards.map((c) => (c.id === open.id ? { ...c, ...patch } : c)))}
            onDelete={() => {
              updateCards(openCard.listId, (cards) => cards.filter((c) => c.id !== open.id));
              setOpenCard(null);
              toast("Card deleted", "info");
            }}
          />
        )}
        {newIndex >= 0 && (
          <CardModal
            key="new-card"
            isNew
            card={BLANK_CARD}
            listTitle={board.lists[newIndex].title}
            color={isDoneList(board.lists[newIndex]) ? "#12b76a" : colOf(newIndex)}
            people={board.people}
            onClose={() => setNewCardList(null)}
            onSave={(fields) => updateCards(newCardList, (cards) => [...cards, { id: newId(), ...fields }])}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {sharing && <ShareModal boardId={id} people={board.people} onPeople={setPeople} onClose={() => setSharing(false)} />}
      </AnimatePresence>
    </div>
  );
}

const TONES = {
  danger: "bg-danger-soft text-danger-ink",
  warning: "bg-warn-soft text-warn-ink",
  plan: "bg-plan-soft text-plan-ink",
  quiet: "bg-[#17131f]/[0.05] text-ink-soft",
};
const shortDay = (d) => new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" });
const PRIORITY_STRIPE = { urgent: "#e5484d", high: "#f5a524", low: "#3b8cff" };

/** Priority as a shape first, colour second: 1 to 3 pips, or a red "!" tile for urgent. */
function PriorityGlyph({ priority }) {
  if (priority === "urgent")
    return (
      <span className="flex h-4 w-4 items-center justify-center rounded-[5px] bg-danger text-[10px] font-black text-white" title="Urgent priority" aria-label="Urgent priority">
        !
      </span>
    );
  const n = { high: 3, normal: 2, low: 1 }[priority] ?? 2;
  const color = priority === "high" ? "#f5a524" : priority === "low" ? "#3b8cff" : "#b8b0c2";
  return (
    <span className="flex items-end gap-[2px]" title={`${priority[0].toUpperCase() + priority.slice(1)} priority`} aria-label={`${priority} priority`}>
      {[0, 1, 2].map((k) => (
        <span key={k} className="w-[3px] rounded-full" style={{ height: 5 + k * 3, background: k < n ? color : "#e4dee8" }} />
      ))}
    </span>
  );
}

/**
 * The visible card. Lift, tilt and entrance animate this inner layer only;
 * the <li> around it belongs to the drag library and must not be transformed.
 */
function CardFace({ card, done, today, assignee, dragging, shape, color, roomForCheck }) {
  const s = cardStatus(card, done, today);
  const priority = card.priority ?? "normal";
  const chip = (key, tone, text) => (
    <span key={key} className={`chip ${TONES[tone]}`}>
      {text}
    </span>
  );
  const chips = [
    card.priority === "urgent" && chip("p", "danger", "Urgent"),
    card.priority === "high" && chip("p", "warning", "High"),
    card.dueDate &&
      chip("due", s.overdue ? "danger" : s.dueSoon ? "warning" : "quiet", `${s.overdue ? "Overdue · " : "Due "}${shortDay(card.dueDate)}`),
    s.behindPlan && !s.overdue && chip("plan", "plan", "Behind plan"),
  ].filter(Boolean);

  return (
    <div
      data-shape={shape ? "token" : undefined}
      className={`card-face animate-rise relative overflow-hidden rounded-[14px] border bg-paper px-3.5 py-3 text-sm ${
        dragging
          ? "border-transparent"
          : "border-line shadow-[var(--shadow-sticker)] group-hover:-translate-y-0.5 group-hover:border-line-strong group-hover:shadow-[var(--shadow-lift)]"
      }`}
      style={shape ? { "--shape": shape } : undefined}
    >
      {PRIORITY_STRIPE[priority] && !done && (
        <span className="absolute inset-y-2 left-0 w-1 rounded-r-full" style={{ background: PRIORITY_STRIPE[priority] }} aria-hidden="true" />
      )}
      <div className="flex items-start gap-2">
        {done && (
          <span className="mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full bg-done text-white" aria-label="Done">
            <Icon name="check" size={12} strokeWidth={3} />
          </span>
        )}
        <span className={`block min-w-0 flex-1 font-semibold break-words ${done ? "text-ink-mute" : "text-ink"} ${roomForCheck ? "pr-7" : ""}`}>{card.title}</span>
      </div>
      {/* The body folds away while the card is carried as a token */}
      <div className="card-body">
        <div>
      {card.description && <span className="mt-1 line-clamp-2 block text-xs leading-relaxed text-ink-mute">{card.description}</span>}
      {(chips.length > 0 || assignee || priority !== "normal") && (
        <span className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {priority !== "normal" && !done && <PriorityGlyph priority={priority} />}
          {chips}
          {assignee && (
            <span className="ml-auto">
              <Avatar person={assignee} small />
            </span>
          )}
        </span>
      )}
        </div>
      </div>
    </div>
  );
}

/** Loading state shaped like the board it replaces. */
function BoardSkeleton() {
  return (
    <div className="px-4 pt-6 sm:px-8" aria-label="Loading board">
      <div className="flex items-center gap-4">
        <Skeleton className="h-14 w-14 rounded-full" />
        <Skeleton className="h-9 w-72" />
      </div>
      <Skeleton className="mt-4 h-11 w-[520px] max-w-full rounded-2xl" />
      <div className="mt-6 flex gap-4 overflow-hidden">
        {[4, 2, 3].map((n, i) => (
          <div key={i} className="column w-[296px] shrink-0 space-y-2 rounded-[22px] p-3" style={{ "--col": colOf(i) }}>
            <Skeleton className="h-6 w-32" />
            {Array.from({ length: n }, (_, k) => (
              <Skeleton key={k} className="h-16 rounded-[14px]" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Text that turns into an input when clicked. Enter or leaving the field saves, Esc cancels. */
function EditableText({ value, onSave, max, label, readOnly, className = "" }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  const finish = () => {
    setEditing(false);
    const trimmed = draft.trim();
    if (trimmed && trimmed !== value) onSave(trimmed);
    else setDraft(value);
  };

  if (readOnly) return <span className={`min-w-0 truncate px-1.5 ${className}`}>{value}</span>;

  if (editing)
    return (
      <input
        autoFocus
        aria-label={label}
        value={draft}
        maxLength={max}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={finish}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") {
            setDraft(value);
            setEditing(false);
          }
        }}
        className={`min-w-0 rounded-xl border-[1.5px] border-accent bg-paper px-1.5 shadow-[0_0_0_4px_rgb(109_74_255/0.15)] outline-none ${className}`}
      />
    );

  return (
    <button
      onClick={() => {
        setDraft(value);
        setEditing(true);
      }}
      title={`Rename (${label.toLowerCase()})`}
      className={`min-w-0 truncate rounded-xl border-[1.5px] border-transparent px-1.5 text-left transition-colors hover:border-dashed hover:border-line-strong ${className}`}
    >
      {value}
    </button>
  );
}

/** "+ Add …" row that opens a one-line form, or calls onOpen instead when given (new cards open the full editor). */
function AddForm({ label, placeholder, max, onAdd, onOpen, color }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");

  const submit = (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    onAdd(text.trim());
    setText(""); // stay open, so several cards can be added in a row
  };

  if (!open)
    return (
      <button
        onClick={() => (onOpen ? onOpen() : setOpen(true))}
        className="mt-2 flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-sm font-semibold text-ink-mute transition-colors hover:bg-paper hover:text-ink"
      >
        <span className="flex h-5 w-5 items-center justify-center rounded-md text-white transition-transform group-hover:rotate-90" style={{ background: color }}>
          <Icon name="plus" size={13} strokeWidth={2.5} />
        </span>
        {label}
      </button>
    );

  return (
    <motion.form onSubmit={submit} className="mt-2 space-y-2" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }}>
      <input
        autoFocus
        aria-label={placeholder}
        value={text}
        maxLength={max}
        placeholder={placeholder}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
        className="field"
      />
      <div className="flex items-center gap-2">
        <button className="black_btn">{label}</button>
        <button type="button" onClick={() => setOpen(false)} className="ghost_btn">
          Cancel
        </button>
      </div>
    </motion.form>
  );
}

/** Overlapping photos of everyone on the board, shown only when it's shared. */
function People({ people }) {
  if (people.length < 2) return null;
  return (
    <span className="mr-1 flex -space-x-2" aria-label={`${people.length} people on this board`}>
      {people.slice(0, 5).map((p, i) => (
        <motion.span key={p.id} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }} whileHover={{ y: -3, zIndex: 2 }}>
          <Avatar person={p} />
        </motion.span>
      ))}
      {people.length > 5 && <span className="pl-3 text-xs text-ink-mute">+{people.length - 5}</span>}
    </span>
  );
}

const ROLE_HELP = { member: "can edit", viewer: "can only view" };

/** Owner only: add people by email, change their role, or remove them. */
function ShareModal({ boardId, people, onPeople, onClose }) {
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("member");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const call = async (method, body) => {
    setBusy(true);
    setMessage("");
    try {
      const res = await fetch(`/api/boards/${boardId}/members`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not update sharing");
      onPeople(data.people);
      return true;
    } catch (e) {
      setMessage(e instanceof TypeError ? "Could not reach the server" : e.message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const add = async (e) => {
    e.preventDefault();
    if (email.trim() && (await call("POST", { email: email.trim(), role }))) {
      toast(`Shared with ${email.trim()}`);
      setEmail("");
    }
  };

  return (
    <Modal onClose={onClose} labelledBy="share-title" accent="linear-gradient(90deg,#7c5cff,#ff5c9d,#ff7a45)">
      <div className="flex items-center justify-between">
        <h2 id="share-title" className="text-xl font-extrabold tracking-tight">Share this board</h2>
        <CloseButton onClick={onClose} />
      </div>

      <form onSubmit={add} className="mt-4 flex flex-wrap gap-2">
        <input
          type="email"
          required
          aria-label="Email address"
          placeholder="name@example.com"
          value={email}
          maxLength={254}
          onChange={(e) => setEmail(e.target.value)}
          className="field min-w-0 flex-1"
        />
        <select aria-label="Role for the new person" value={role} onChange={(e) => setRole(e.target.value)} className="field w-auto">
          <option value="member">Member</option>
          <option value="viewer">Viewer</option>
        </select>
        <button disabled={busy || !email.trim()} className="accent_btn">Add</button>
      </form>
      <p className="mt-2 text-xs text-ink-mute">
        Members can edit cards and lists; viewers can only look. People need to have signed in once before you can add them.
      </p>
      <AnimatePresence>
        {message && (
          <motion.p role="alert" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-3 rounded-2xl border border-danger/30 bg-danger-soft p-3 text-sm text-danger-ink">
            {message}
          </motion.p>
        )}
      </AnimatePresence>

      <ul className="mt-5 space-y-1" aria-label="People on this board">
        <AnimatePresence initial={false}>
          {people.map((p) => (
            <motion.li
              key={p.id}
              layout
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 8 }}
              className="flex items-center gap-3 rounded-2xl px-2 py-2 hover:bg-canvas"
            >
              <Avatar person={p} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{displayName(p)}</span>
                <span className="block truncate text-xs text-ink-mute">{p.email}</span>
              </span>
              {p.role === "owner" ? (
                <span className="chip bg-ink text-white">Owner</span>
              ) : (
                <>
                  <select
                    aria-label={`Role for ${displayName(p)}`}
                    title={ROLE_HELP[p.role]}
                    value={p.role}
                    disabled={busy}
                    onChange={(e) => call("POST", { email: p.email, role: e.target.value })}
                    className="rounded-xl border-[1.5px] border-line bg-paper px-2 py-1 text-xs font-semibold"
                  >
                    <option value="member">Member</option>
                    <option value="viewer">Viewer</option>
                  </select>
                  <button
                    disabled={busy}
                    onClick={() => confirm(`Remove ${displayName(p)} from this board?`) && call("DELETE", { userId: p.id })}
                    aria-label={`Remove ${displayName(p)}`}
                    className="icon_btn hover:text-danger-ink"
                  >
                    <Icon name="close" size={16} />
                  </button>
                </>
              )}
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </Modal>
  );
}

const PRIORITY_LABEL = { urgent: "Urgent", high: "High", normal: "Normal", low: "Low" };

const BLANK_CARD = { title: "", description: "", priority: "normal", targetDate: "", dueDate: "", assignee: "" };

/** Card details: edit the title, description, assignee, priority and dates, or delete the card. Read-only for viewers. isNew: writing a new card. */
function CardModal({ card, isNew, listTitle, color, people, readOnly, onClose, onSave, onDelete }) {
  const [title, setTitle] = useState(card.title);
  const [description, setDescription] = useState(card.description);
  // Cards saved before these fields existed come back without them
  const [priority, setPriority] = useState(card.priority ?? "normal");
  const [targetDate, setTargetDate] = useState(card.targetDate ?? "");
  const [dueDate, setDueDate] = useState(card.dueDate ?? "");
  // Someone removed from the board shows as unassigned
  const [assignee, setAssignee] = useState(people.some((p) => p.id === card.assignee) ? card.assignee : "");

  const save = (e) => {
    e.preventDefault();
    if (readOnly || !title.trim()) return;
    onSave({ title: title.trim(), description, priority, targetDate, dueDate, assignee });
    onClose();
  };

  return (
    <Modal onClose={onClose} labelledBy="card-dialog-title" wide accent={color}>
      <form onSubmit={save}>
        <div className="flex items-center justify-between">
          <h2 id="card-dialog-title" className="flex items-center gap-2 text-sm text-ink-mute">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} aria-hidden="true" />
            {isNew ? "New card in" : "In list"} <span className="font-bold text-ink">{listTitle}</span>
            {readOnly && <span className="chip bg-accent-soft text-accent-ink">view only</span>}
          </h2>
          <CloseButton onClick={onClose} />
        </div>

        {/* A disabled fieldset makes every field inside read-only in one place */}
        <fieldset disabled={readOnly} className="mt-3 grid grid-cols-1 gap-5 sm:grid-cols-[1fr_220px]">
          <div className="space-y-4">
            <label className="block">
              <span className="sr-only">Title</span>
              <input
                autoFocus={!readOnly}
                value={title}
                maxLength={LIMITS.cardTitle}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={isNew ? "Card title" : undefined}
                aria-label="Title"
                className="w-full rounded-xl border-[1.5px] border-transparent bg-transparent px-1 py-1 text-2xl font-extrabold tracking-tight outline-none hover:border-line focus:border-accent disabled:text-ink"
              />
            </label>
            <label className="block text-sm font-bold">
              Description
              <textarea
                value={description}
                maxLength={LIMITS.description}
                onChange={(e) => setDescription(e.target.value)}
                rows={7}
                placeholder={readOnly ? "" : "Add more detail…"}
                className="field mt-1.5 font-normal leading-relaxed"
              />
            </label>
          </div>

          <div className="space-y-4 rounded-2xl bg-canvas p-3.5">
            <div>
              <p className="text-xs font-bold text-ink-mute" id="assignee-label">Assigned to</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-labelledby="assignee-label">
                {[{ id: "", name: "Nobody" }, ...people].map((p) => {
                  const on = assignee === p.id;
                  return (
                    <button
                      key={p.id || "none"}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setAssignee(p.id)}
                      className={`flex items-center gap-1.5 rounded-full border-[1.5px] py-0.5 pr-2.5 pl-0.5 text-xs font-semibold transition-all ${
                        on ? "border-accent bg-accent-soft text-accent-ink" : "border-line bg-paper text-ink-soft hover:border-line-strong"
                      } ${p.id ? "" : "pl-2.5"}`}
                    >
                      {p.id && <Avatar person={p} small />}
                      {p.id ? displayName(p).split(" ")[0] : "Nobody"}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="text-xs font-bold text-ink-mute" id="priority-label">Priority</p>
              <div className="mt-1.5 grid grid-cols-2 gap-1.5" role="group" aria-labelledby="priority-label">
                {PRIORITIES.map((p) => {
                  const on = priority === p;
                  return (
                    <button
                      key={p}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setPriority(p)}
                      className={`flex items-center justify-center gap-1.5 rounded-xl border-[1.5px] px-2 py-1.5 text-xs font-bold transition-all ${
                        on ? "border-ink bg-ink text-white" : "border-line bg-paper text-ink-soft hover:border-line-strong"
                      }`}
                    >
                      <PriorityGlyph priority={p} />
                      {PRIORITY_LABEL[p]}
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="block text-xs font-bold text-ink-mute">
              Target date
              <input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} className="field mt-1.5 font-normal" />
            </label>
            <label className="block text-xs font-bold text-ink-mute">
              Due date
              <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="field mt-1.5 font-normal" />
            </label>
            <p className="text-[11px] leading-snug text-ink-mute">
              Target is when you plan to finish; due is the hard deadline.
              {targetDate && dueDate && targetDate > dueDate && <span className="font-semibold text-warn-ink"> The target is after the deadline.</span>}
            </p>
          </div>
        </fieldset>

        {readOnly ? (
          <div className="mt-5 flex justify-end">
            <button type="button" onClick={onClose} className="outline_btn">Close</button>
          </div>
        ) : (
          <div className="mt-5 flex items-center justify-between">
            {isNew ? (
              <span />
            ) : (
              <button type="button" onClick={() => confirm("Delete this card?") && onDelete()} className="ghost_btn text-danger-ink hover:bg-danger-soft hover:text-danger-ink">
                <Icon name="trash" size={16} />
                Delete card
              </button>
            )}
            <div className="flex gap-2">
              <button type="button" onClick={onClose} className="outline_btn">Cancel</button>
              <button disabled={!title.trim()} className="accent_btn">{isNew ? "Add card" : "Save"}</button>
            </div>
          </div>
        )}
      </form>
    </Modal>
  );
}
