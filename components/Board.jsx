"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { DragDropContext, Droppable, Draggable } from "@hello-pangea/dnd";

import { moveCard, LIMITS } from "@lib/board";

const newId = () => crypto.randomUUID();

export default function Board({ id }) {
  const router = useRouter();
  const [board, setBoard] = useState(null);
  const [status, setStatus] = useState("loading"); // loading | ready | signin | missing | error
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [openCard, setOpenCard] = useState(null); // { listId, cardId }
  const [summary, setSummary] = useState({ state: "idle", text: "" }); // idle | loading | done | error

  const boardRef = useRef(null); // latest board, so quick successive changes build on each other
  const queue = useRef(Promise.resolve()); // saves run one after another, in order
  const pending = useRef(0);
  const unsaved = useRef(false); // last save failed; cleared by the next successful save (it sends the whole board)

  useEffect(() => {
    fetch(`/api/boards/${id}`)
      .then(async (res) => {
        if (res.status === 401) return setStatus("signin");
        if (res.status === 404) return setStatus("missing");
        if (!res.ok) return setStatus("error");
        const data = await res.json();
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
          body: JSON.stringify({ title: next.title, lists: next.lists }),
        });
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Save failed");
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

  const onDragEnd = ({ source, destination }) => {
    if (!destination) return;
    if (source.droppableId === destination.droppableId && source.index === destination.index) return;
    // The server rejects a list over the card limit, so a card dropped into a full list snaps back
    const target = boardRef.current.lists.find((l) => l.id === destination.droppableId);
    if (source.droppableId !== destination.droppableId && target.cards.length >= LIMITS.cards) return;
    change((b) => ({
      ...b,
      lists: moveCard(b.lists, { listId: source.droppableId, index: source.index }, { listId: destination.droppableId, index: destination.index }),
    }));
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
    if (res.ok) router.push("/");
    else setSaveError("Could not delete the board");
  };

  const runSummary = async () => {
    setSummary({ state: "loading", text: "" });
    await queue.current; // summarize what is saved, including the latest changes
    try {
      const res = await fetch(`/api/boards/${id}/summary`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Summary failed");
      setSummary({ state: "done", text: data.summary });
    } catch (e) {
      setSummary({ state: "error", text: e.message });
    }
  };

  if (status === "loading") return <p className="p-8 text-gray-500">Loading board…</p>;
  if (status === "signin")
    return (
      <p className="p-8">
        Please{" "}
        <button onClick={() => signIn("google")} className="text-[#0c66e4] underline">
          sign in
        </button>{" "}
        to see this board.
      </p>
    );
  if (status !== "ready")
    return (
      <p className="p-8">
        {status === "missing" ? "This board doesn't exist or isn't yours." : "Could not load the board."}{" "}
        <Link href="/" className="text-[#0c66e4] underline">Back to your boards</Link>
      </p>
    );

  const open = openCard && board.lists.find((l) => l.id === openCard.listId)?.cards.find((c) => c.id === openCard.cardId);

  return (
    <div className="flex flex-1 flex-col bg-gradient-to-br from-[#0c66e4] to-[#6e5dc6]">
      {/* Board header */}
      <div className="flex flex-wrap items-center gap-3 bg-black/15 px-4 py-2 text-white">
        <Link href="/" className="text-sm hover:underline">← Boards</Link>
        <EditableText
          value={board.title}
          max={LIMITS.title}
          label="Board title"
          onSave={(title) => change((b) => ({ ...b, title }))}
          className="text-lg font-bold"
          inputClassName="text-gray-900"
        />
        <span className="text-xs opacity-80" aria-live="polite">{saving ? "Saving…" : saveError ? "Not saved" : "All changes saved"}</span>
        <div className="ml-auto flex gap-2">
          <button
            onClick={runSummary}
            disabled={summary.state === "loading"}
            className="rounded bg-white/20 px-3 py-1 text-sm hover:bg-white/30 disabled:opacity-60"
          >
            {summary.state === "loading" ? "Summarizing…" : "✨ AI summary"}
          </button>
          <button onClick={deleteBoard} className="rounded bg-white/20 px-3 py-1 text-sm hover:bg-red-500/70">
            Delete board
          </button>
        </div>
      </div>

      {saveError && (
        <div role="alert" className="flex items-center gap-3 bg-red-100 px-4 py-2 text-sm text-red-800">
          {saveError}
          <button onClick={() => location.reload()} className="underline">Reload board</button>
        </div>
      )}

      {(summary.state === "done" || summary.state === "error") && (
        <div className="mx-4 mt-3 max-w-3xl rounded-lg bg-white p-4 shadow" aria-live="polite">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-semibold">✨ AI board summary</h2>
            <button onClick={() => setSummary({ state: "idle", text: "" })} aria-label="Close summary" className="px-2 text-gray-500 hover:text-gray-900">
              ✕
            </button>
          </div>
          <p className={`whitespace-pre-wrap text-sm ${summary.state === "error" ? "text-red-700" : "text-gray-800"}`}>{summary.text}</p>
        </div>
      )}

      {/* Lists */}
      <DragDropContext onDragEnd={onDragEnd}>
        <div className="flex flex-1 items-start gap-3 overflow-x-auto p-4">
          {board.lists.map((list) => (
            <section key={list.id} className="flex max-h-full w-72 shrink-0 flex-col rounded-xl bg-[#f1f2f4] p-2 shadow" aria-label={list.title}>
              <div className="mb-2 flex items-center gap-1 px-1">
                <EditableText
                  value={list.title}
                  max={LIMITS.title}
                  label="List title"
                  onSave={(title) => updateList(list.id, (l) => ({ ...l, title }))}
                  className="flex-1 font-semibold text-sm"
                />
                <span className="text-xs text-gray-500">{list.cards.length}</span>
                <button onClick={() => deleteList(list)} aria-label={`Delete list ${list.title}`} className="rounded px-1.5 text-gray-500 hover:bg-gray-300">
                  ✕
                </button>
              </div>

              <Droppable droppableId={list.id}>
                {(provided, snapshot) => (
                  <ul
                    ref={provided.innerRef}
                    {...provided.droppableProps}
                    // min-h-10: an empty list still has a card-sized drop zone
                    className={`min-h-10 space-y-2 rounded-lg p-0.5 ${snapshot.isDraggingOver ? "bg-blue-100" : ""}`}
                  >
                    {list.cards.map((card, index) => (
                      <Draggable key={card.id} draggableId={card.id} index={index}>
                        {(provided, snapshot) => (
                          <li
                            ref={provided.innerRef}
                            {...provided.draggableProps}
                            {...provided.dragHandleProps}
                            onClick={() => setOpenCard({ listId: list.id, cardId: card.id })}
                            // Space picks the card up for keyboard dragging; Enter opens it
                            onKeyDown={(e) => e.key === "Enter" && setOpenCard({ listId: list.id, cardId: card.id })}
                            className={`cursor-pointer rounded-lg bg-white px-3 py-2 text-sm shadow-sm hover:ring-2 hover:ring-[#0c66e4] ${snapshot.isDragging ? "rotate-2 shadow-lg" : ""}`}
                          >
                            <span className="break-words">{card.title}</span>
                            {card.description && <span className="mt-1 block text-xs text-gray-500" title="Has a description">☰</span>}
                          </li>
                        )}
                      </Draggable>
                    ))}
                    {provided.placeholder}
                  </ul>
                )}
              </Droppable>

              {list.cards.length < LIMITS.cards && (
                <AddForm
                  label="Add a card"
                  placeholder="Card title"
                  max={LIMITS.cardTitle}
                  onAdd={(title) => updateCards(list.id, (cards) => [...cards, { id: newId(), title, description: "" }])}
                />
              )}
            </section>
          ))}

          {board.lists.length < LIMITS.lists && (
            <div className="w-72 shrink-0 rounded-xl bg-white/25 p-2">
              <AddForm
                label="Add a list"
                placeholder="List title"
                max={LIMITS.title}
                light
                onAdd={(title) => change((b) => ({ ...b, lists: [...b.lists, { id: newId(), title, cards: [] }] }))}
              />
            </div>
          )}
        </div>
      </DragDropContext>

      {open && (
        <CardModal
          card={open}
          listTitle={board.lists.find((l) => l.id === openCard.listId).title}
          onClose={() => setOpenCard(null)}
          onSave={(patch) => updateCards(openCard.listId, (cards) => cards.map((c) => (c.id === open.id ? { ...c, ...patch } : c)))}
          onDelete={() => {
            updateCards(openCard.listId, (cards) => cards.filter((c) => c.id !== open.id));
            setOpenCard(null);
          }}
        />
      )}
    </div>
  );
}

/** Text that turns into an input when clicked. Enter or leaving the field saves, Esc cancels. */
function EditableText({ value, onSave, max, label, className = "", inputClassName = "" }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  const finish = () => {
    setEditing(false);
    const trimmed = draft.trim();
    if (trimmed && trimmed !== value) onSave(trimmed);
    else setDraft(value);
  };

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
        className={`min-w-0 rounded px-1 ${className} ${inputClassName}`}
      />
    );

  return (
    <button
      onClick={() => {
        setDraft(value);
        setEditing(true);
      }}
      title={`Rename (${label.toLowerCase()})`}
      className={`min-w-0 truncate rounded px-1 text-left hover:bg-black/10 ${className}`}
    >
      {value}
    </button>
  );
}

/** "+ Add …" button that opens a one-line form. */
function AddForm({ label, placeholder, max, onAdd, light = false }) {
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
        onClick={() => setOpen(true)}
        className={`mt-2 w-full rounded-lg px-2 py-1.5 text-left text-sm ${light ? "text-white hover:bg-white/20" : "text-gray-600 hover:bg-gray-300"}`}
      >
        + {label}
      </button>
    );

  return (
    <form onSubmit={submit} className="mt-2 space-y-2">
      <input
        autoFocus
        aria-label={placeholder}
        value={text}
        maxLength={max}
        placeholder={placeholder}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
        className="w-full rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-sm text-gray-900"
      />
      <div className="flex gap-2">
        <button className="rounded bg-[#0c66e4] px-3 py-1 text-sm text-white hover:bg-[#0055cc]">{label}</button>
        <button type="button" onClick={() => setOpen(false)} className={`px-2 text-sm ${light ? "text-white" : "text-gray-600"}`}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** Card details: edit the title and description, or delete the card. */
function CardModal({ card, listTitle, onClose, onSave, onDelete }) {
  const [title, setTitle] = useState(card.title);
  const [description, setDescription] = useState(card.description);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const save = (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    onSave({ title: title.trim(), description });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 pt-20" onClick={onClose}>
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="card-dialog-title"
        onSubmit={save}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg space-y-3 rounded-xl bg-white p-5 shadow-xl"
      >
        <div className="flex items-center justify-between">
          <h2 id="card-dialog-title" className="text-sm text-gray-500">
            Card in <strong>{listTitle}</strong>
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="px-2 text-gray-500 hover:text-gray-900">✕</button>
        </div>
        <label className="block text-sm font-medium">
          Title
          <input
            autoFocus
            value={title}
            maxLength={LIMITS.cardTitle}
            onChange={(e) => setTitle(e.target.value)}
            className="mt-1 w-full rounded border border-gray-300 px-2 py-1.5 font-normal"
          />
        </label>
        <label className="block text-sm font-medium">
          Description
          <textarea
            value={description}
            maxLength={LIMITS.description}
            onChange={(e) => setDescription(e.target.value)}
            rows={6}
            placeholder="Add more detail…"
            className="mt-1 w-full rounded border border-gray-300 px-2 py-1.5 font-normal"
          />
        </label>
        <div className="flex justify-between">
          <button
            type="button"
            onClick={() => confirm("Delete this card?") && onDelete()}
            className="rounded px-3 py-1.5 text-sm text-red-700 hover:bg-red-50"
          >
            Delete card
          </button>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="rounded px-3 py-1.5 text-sm hover:bg-gray-100">Cancel</button>
            <button disabled={!title.trim()} className="rounded bg-[#0c66e4] px-4 py-1.5 text-sm text-white hover:bg-[#0055cc] disabled:opacity-50">
              Save
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
