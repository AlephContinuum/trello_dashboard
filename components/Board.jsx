"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { DragDropContext, Droppable, Draggable } from "@hello-pangea/dnd";

import { moveCard, LIMITS, PRIORITIES, cardStatus, isDoneList, todayLocal } from "@lib/board";

const newId = () => crypto.randomUUID();

export default function Board({ id }) {
  const router = useRouter();
  const [board, setBoard] = useState(null);
  const [status, setStatus] = useState("loading"); // loading | ready | signin | missing | error
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [openCard, setOpenCard] = useState(null); // { listId, cardId }
  const [summary, setSummary] = useState({ state: "idle", text: "" }); // idle | loading | done | error
  const [sharing, setSharing] = useState(false);

  const boardRef = useRef(null); // latest board, so quick successive changes build on each other
  const queue = useRef(Promise.resolve()); // saves run one after another, in order
  const pending = useRef(0);
  const unsaved = useRef(false); // last save failed; cleared by the next successful save (it sends the whole board)
  const version = useRef(null); // updatedAt of the last save we know about, so others' newer saves aren't overwritten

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

  const leaveBoard = async () => {
    if (!confirm(`Leave "${board.title}"? The owner would have to share it again.`)) return;
    await queue.current;
    const res = await fetch(`/api/boards/${id}/members`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: board.me }),
    }).catch(() => null);
    if (res?.ok) router.push("/");
    else setSaveError("Could not leave the board");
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

  if (status === "loading") return <p className="p-8 text-center text-sm text-gray-500">Loading board…</p>;
  if (status === "signin")
    return (
      <Notice text="Sign in to see this board.">
        <button onClick={() => signIn("google")} className="black_btn">Sign in with Google</button>
      </Notice>
    );
  if (status !== "ready")
    return (
      <Notice text={status === "missing" ? "This board doesn't exist, or it isn't shared with you." : "Could not load the board."}>
        <Link href="/" className="outline_btn">Back to your boards</Link>
      </Notice>
    );

  const open = openCard && board.lists.find((l) => l.id === openCard.listId)?.cards.find((c) => c.id === openCard.cardId);
  const saveState = saving ? "Saving…" : saveError ? "Not saved" : "All changes saved";
  const dot = saving ? "bg-amber-400" : saveError ? "bg-red-500" : "bg-emerald-500";
  const today = todayLocal();
  const canEdit = board.role !== "viewer";
  const isOwner = board.role === "owner";
  const person = (userId) => board.people.find((p) => p.id === userId);

  return (
    <div className="flex flex-1 flex-col">
      {/* Board header */}
      <div className="mx-auto w-full max-w-7xl px-4 pt-4 sm:px-8">
        <Link href="/" className="text-sm text-gray-500 hover:text-black">← All boards</Link>
        <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-3">
          <EditableText
            value={board.title}
            max={LIMITS.title}
            label="Board title"
            onSave={(title) => change((b) => ({ ...b, title }))}
            readOnly={!canEdit}
            className="max-w-full text-2xl font-extrabold sm:text-3xl"
          />
          {!isOwner && (
            <span className="rounded-full border border-gray-200 bg-white px-2.5 py-0.5 text-xs font-medium text-gray-600">
              {canEdit ? "Shared with you" : "View only"}
            </span>
          )}
          <span className="flex items-center gap-1.5 text-xs text-gray-500" aria-live="polite">
            <span className={`h-2 w-2 rounded-full ${dot}`} aria-hidden="true" />
            {saveState}
          </span>
          <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
            <People people={board.people} />
            <button onClick={runSummary} disabled={summary.state === "loading"} className="black_btn">
              {summary.state === "loading" ? "Summarizing…" : "AI summary"}
            </button>
            {isOwner && (
              <button onClick={() => setSharing(true)} className="outline_btn">
                Share
              </button>
            )}
            {isOwner ? (
              <button onClick={deleteBoard} className="outline_btn">Delete board</button>
            ) : (
              <button onClick={leaveBoard} className="outline_btn">Leave board</button>
            )}
          </div>
        </div>

        {saveError && (
          <div role="alert" className="mt-4 flex flex-wrap items-center gap-x-3 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800">
            {saveError}
            <button onClick={() => location.reload()} className="font-medium underline">Reload board</button>
          </div>
        )}

        {(summary.state === "done" || summary.state === "error") && (
          <section className="panel mt-4 max-w-3xl rounded-2xl p-5" aria-live="polite" aria-label="AI board summary">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-gray-500">
                <span className="orange_gradient">AI</span> summary
              </h2>
              <button onClick={() => setSummary({ state: "idle", text: "" })} aria-label="Close summary" className="rounded-full px-2 text-lg leading-none text-gray-500 hover:text-black">
                ×
              </button>
            </div>
            <p className={`whitespace-pre-wrap text-sm leading-relaxed ${summary.state === "error" ? "text-red-700" : "text-gray-700"}`}>{summary.text}</p>
          </section>
        )}
      </div>

      {/* Lists */}
      <DragDropContext onDragEnd={onDragEnd}>
        <div className="mx-auto flex w-full max-w-7xl flex-1 items-start gap-4 overflow-x-auto px-4 py-6 sm:px-8">
          {board.lists.map((list) => (
            // No .panel here: its backdrop-filter re-anchors the dragged card (position: fixed) to the list
            <section key={list.id} className="flex w-72 shrink-0 flex-col rounded-2xl border border-gray-200 bg-white/70 p-3" aria-label={list.title}>
              <div className="mb-2 flex items-center gap-2">
                <EditableText
                  value={list.title}
                  max={LIMITS.title}
                  label="List title"
                  onSave={(title) => updateList(list.id, (l) => ({ ...l, title }))}
                  readOnly={!canEdit}
                  className="flex-1 text-sm font-semibold"
                />
                <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-600">{list.cards.length}</span>
                {canEdit && (
                  <>
                    <button
                      onClick={() => updateList(list.id, (l) => ({ ...l, isDone: !isDoneList(l) }))}
                      aria-pressed={isDoneList(list)}
                      aria-label={`Done column: ${list.title}`}
                      title={isDoneList(list) ? "Done column: its cards never show as late. Click to unmark." : "Mark as the Done column"}
                      className={`rounded-full px-1.5 text-sm leading-none ${isDoneList(list) ? "font-bold text-emerald-700" : "text-gray-500 hover:text-black"}`}
                    >
                      ✓
                    </button>
                    <button
                      onClick={() => deleteList(list)}
                      aria-label={`Delete list ${list.title}`}
                      title="Delete list"
                      className="rounded-full px-1.5 text-lg leading-none text-gray-500 hover:text-black"
                    >
                      ×
                    </button>
                  </>
                )}
              </div>

              <Droppable droppableId={list.id}>
                {(provided, snapshot) => (
                  <ul
                    ref={provided.innerRef}
                    {...provided.droppableProps}
                    // min-h-10: an empty list still has a card-sized drop zone
                    className={`min-h-10 space-y-2 rounded-xl transition-colors ${snapshot.isDraggingOver ? "bg-orange-50 outline-2 outline-dashed outline-orange-300" : ""}`}
                  >
                    {list.cards.map((card, index) => (
                      <Draggable key={card.id} draggableId={card.id} index={index} isDragDisabled={!canEdit}>
                        {(provided, snapshot) => (
                          <li
                            ref={provided.innerRef}
                            {...provided.draggableProps}
                            {...provided.dragHandleProps}
                            // The drag library drops these when dragging is off (viewers), but viewers still open cards
                            tabIndex={0}
                            role="button"
                            onClick={() => setOpenCard({ listId: list.id, cardId: card.id })}
                            // Space picks the card up for keyboard dragging; Enter opens it
                            onKeyDown={(e) => e.key === "Enter" && setOpenCard({ listId: list.id, cardId: card.id })}
                            className={`cursor-pointer rounded-xl border bg-white px-3.5 py-2.5 text-sm transition-colors hover:border-black ${
                              snapshot.isDragging ? "rotate-1 border-black shadow-lg" : "border-gray-200"
                            }`}
                          >
                            <span className="block font-medium break-words">{card.title}</span>
                            {card.description && <span className="mt-1 line-clamp-2 block text-xs text-gray-500">{card.description}</span>}
                            <CardBadges card={card} done={isDoneList(list)} today={today} assignee={person(card.assignee)} />
                          </li>
                        )}
                      </Draggable>
                    ))}
                    {provided.placeholder}
                  </ul>
                )}
              </Droppable>

              {canEdit && list.cards.length < LIMITS.cards && (
                <AddForm
                  label="Add a card"
                  placeholder="Card title"
                  max={LIMITS.cardTitle}
                  onAdd={(title) =>
                    updateCards(list.id, (cards) => [
                      ...cards,
                      { id: newId(), title, description: "", priority: "normal", targetDate: "", dueDate: "", assignee: "" },
                    ])
                  }
                />
              )}
            </section>
          ))}

          {canEdit && board.lists.length < LIMITS.lists && (
            <div className="w-72 shrink-0 rounded-2xl border border-dashed border-gray-300 p-3">
              <AddForm
                label="Add a list"
                placeholder="List title"
                max={LIMITS.title}
                onAdd={(title) => change((b) => ({ ...b, lists: [...b.lists, { id: newId(), title, isDone: false, cards: [] }] }))}
              />
            </div>
          )}
        </div>
      </DragDropContext>

      {open && (
        <CardModal
          card={open}
          listTitle={board.lists.find((l) => l.id === openCard.listId).title}
          people={board.people}
          readOnly={!canEdit}
          onClose={() => setOpenCard(null)}
          onSave={(patch) => updateCards(openCard.listId, (cards) => cards.map((c) => (c.id === open.id ? { ...c, ...patch } : c)))}
          onDelete={() => {
            updateCards(openCard.listId, (cards) => cards.filter((c) => c.id !== open.id));
            setOpenCard(null);
          }}
        />
      )}

      {sharing && <ShareModal boardId={id} people={board.people} onPeople={setPeople} onClose={() => setSharing(false)} />}
    </div>
  );
}

const TONES = {
  danger: "border-red-200 bg-red-50 text-red-700",
  warning: "border-amber-200 bg-amber-50 text-amber-800",
  quiet: "border-gray-200 bg-gray-50 text-gray-600",
};
const shortDay = (d) => new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" });

/** Small chips under a card: Urgent/High, the due date (red when overdue, amber when due soon), Behind plan, and who's on it. */
function CardBadges({ card, done, today, assignee }) {
  const s = cardStatus(card, done, today);
  const chip = (key, tone, text) => (
    <span key={key} className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${TONES[tone]}`}>
      {text}
    </span>
  );
  const chips = [
    card.priority === "urgent" && chip("p", "danger", "Urgent"),
    card.priority === "high" && chip("p", "warning", "High"),
    card.dueDate &&
      chip("due", s.overdue ? "danger" : s.dueSoon ? "warning" : "quiet", `${s.overdue ? "Overdue · " : "Due "}${shortDay(card.dueDate)}`),
    s.behindPlan && !s.overdue && chip("plan", "warning", "Behind plan"),
    assignee && (
      <span key="who" className="ml-auto">
        <Avatar person={assignee} small />
      </span>
    ),
  ].filter(Boolean);
  return chips.length ? <span className="mt-2 flex flex-wrap gap-1.5">{chips}</span> : null;
}

/** Centered message with one action, for sign-in and not-found states. */
function Notice({ text, children }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
      <p className="text-gray-600">{text}</p>
      {children}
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
        className={`min-w-0 rounded-lg border border-black bg-white px-1.5 outline-none ${className}`}
      />
    );

  return (
    <button
      onClick={() => {
        setDraft(value);
        setEditing(true);
      }}
      title={`Rename (${label.toLowerCase()})`}
      className={`min-w-0 truncate rounded-lg border border-transparent px-1.5 text-left hover:border-gray-300 ${className}`}
    >
      {value}
    </button>
  );
}

/** "+ Add …" button that opens a one-line form. */
function AddForm({ label, placeholder, max, onAdd }) {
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
      <button onClick={() => setOpen(true)} className="mt-2 w-full rounded-xl px-2 py-2 text-left text-sm text-gray-500 hover:bg-white hover:text-black">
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
        className="field"
      />
      <div className="flex items-center gap-2">
        <button className="black_btn">{label}</button>
        <button type="button" onClick={() => setOpen(false)} className="px-2 text-sm text-gray-500 hover:text-black">
          Cancel
        </button>
      </div>
    </form>
  );
}

/** Dimmed overlay with a dialog box. Click outside or Esc closes it. */
function Modal({ onClose, labelledBy, children }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    // overflow-y-auto: on a short screen (sideways phone, keyboard open) the dialog scrolls, so its buttons stay reachable
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/30 p-4 backdrop-blur-sm sm:pt-20" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl border border-gray-200 bg-white p-6 shadow-xl"
      >
        {children}
      </div>
    </div>
  );
}

const CloseButton = ({ onClick }) => (
  <button type="button" onClick={onClick} aria-label="Close" className="rounded-full px-2 text-xl leading-none text-gray-500 hover:text-black">
    ×
  </button>
);

const displayName = (p) => p.name || p.email || "Someone";

/** A person's Google photo, or their initial when there is none. */
function Avatar({ person, small }) {
  const size = small ? "h-5 w-5 text-[10px]" : "h-7 w-7 text-xs";
  const label = displayName(person);
  return person.image ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={person.image} alt={label} title={label} referrerPolicy="no-referrer" className={`${size} rounded-full ring-2 ring-white`} />
  ) : (
    <span role="img" aria-label={label} title={label} className={`${size} inline-flex items-center justify-center rounded-full bg-orange-100 font-semibold text-orange-800 ring-2 ring-white`}>
      {label[0].toUpperCase()}
    </span>
  );
}

/** Overlapping photos of everyone on the board, shown only when it's shared. */
function People({ people }) {
  if (people.length < 2) return null;
  return (
    <span className="mr-1 flex -space-x-2" aria-label={`${people.length} people on this board`}>
      {people.slice(0, 5).map((p) => (
        <Avatar key={p.id} person={p} />
      ))}
      {people.length > 5 && <span className="pl-3 text-xs text-gray-500">+{people.length - 5}</span>}
    </span>
  );
}

const ROLE_HELP = { member: "can edit", viewer: "can only view" };

/** Owner only: add people by email, change their role, or remove them. */
function ShareModal({ boardId, people, onPeople, onClose }) {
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
    if (email.trim() && (await call("POST", { email: email.trim(), role }))) setEmail("");
  };

  return (
    <Modal onClose={onClose} labelledBy="share-title">
      <div className="flex items-center justify-between">
        <h2 id="share-title" className="text-lg font-bold">Share this board</h2>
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
        <button disabled={busy || !email.trim()} className="black_btn">Add</button>
      </form>
      <p className="mt-2 text-xs text-gray-500">
        Members can edit cards and lists; viewers can only look. People need to have signed in once before you can add them.
      </p>
      {message && <p role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{message}</p>}

      <ul className="mt-5 divide-y divide-gray-100" aria-label="People on this board">
        {people.map((p) => (
          <li key={p.id} className="flex items-center gap-3 py-2.5">
            <Avatar person={p} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{displayName(p)}</span>
              <span className="block truncate text-xs text-gray-500">{p.email}</span>
            </span>
            {p.role === "owner" ? (
              <span className="text-xs font-medium text-gray-500">Owner</span>
            ) : (
              <>
                <select
                  aria-label={`Role for ${displayName(p)}`}
                  title={ROLE_HELP[p.role]}
                  value={p.role}
                  disabled={busy}
                  onChange={(e) => call("POST", { email: p.email, role: e.target.value })}
                  className="rounded-lg border border-gray-200 bg-white px-2 py-1 text-xs"
                >
                  <option value="member">Member</option>
                  <option value="viewer">Viewer</option>
                </select>
                <button
                  disabled={busy}
                  onClick={() => confirm(`Remove ${displayName(p)} from this board?`) && call("DELETE", { userId: p.id })}
                  aria-label={`Remove ${displayName(p)}`}
                  className="rounded-full px-1.5 text-lg leading-none text-gray-500 hover:text-black"
                >
                  ×
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
    </Modal>
  );
}

/** Card details: edit the title, description, assignee, priority and dates, or delete the card. Read-only for viewers. */
function CardModal({ card, listTitle, people, readOnly, onClose, onSave, onDelete }) {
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
    <Modal onClose={onClose} labelledBy="card-dialog-title">
      <form onSubmit={save} className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 id="card-dialog-title" className="text-sm text-gray-500">
            In list <span className="font-semibold text-black">{listTitle}</span>
            {readOnly && " · view only"}
          </h2>
          <CloseButton onClick={onClose} />
        </div>
        {/* A disabled fieldset makes every field inside read-only in one place */}
        <fieldset disabled={readOnly} className="space-y-4">
          <label className="block text-sm font-semibold">
            Title
            <input autoFocus={!readOnly} value={title} maxLength={LIMITS.cardTitle} onChange={(e) => setTitle(e.target.value)} className="field mt-1.5 font-normal" />
          </label>
          <label className="block text-sm font-semibold">
            Description
            <textarea
              value={description}
              maxLength={LIMITS.description}
              onChange={(e) => setDescription(e.target.value)}
              rows={5}
              placeholder={readOnly ? "" : "Add more detail…"}
              className="field mt-1.5 font-normal"
            />
          </label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-sm font-semibold">
              Assigned to
              <select value={assignee} onChange={(e) => setAssignee(e.target.value)} className="field mt-1.5 font-normal">
                <option value="">Nobody</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {displayName(p)}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-semibold">
              Priority
              <select value={priority} onChange={(e) => setPriority(e.target.value)} className="field mt-1.5 font-normal">
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p[0].toUpperCase() + p.slice(1)}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-semibold">
              Target date
              <input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} className="field mt-1.5 font-normal" />
            </label>
            <label className="block text-sm font-semibold">
              Due date
              <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="field mt-1.5 font-normal" />
            </label>
          </div>
        </fieldset>
        <p className="-mt-1 text-xs text-gray-500">
          Target date is when you plan to finish; due date is the hard deadline.
          {targetDate && dueDate && targetDate > dueDate && <span className="text-amber-800"> The target is after the deadline.</span>}
        </p>
        {readOnly ? (
          <div className="flex justify-end pt-1">
            <button type="button" onClick={onClose} className="outline_btn">Close</button>
          </div>
        ) : (
          <div className="flex items-center justify-between pt-1">
            <button type="button" onClick={() => confirm("Delete this card?") && onDelete()} className="text-sm text-red-600 hover:underline">
              Delete card
            </button>
            <div className="flex gap-2">
              <button type="button" onClick={onClose} className="outline_btn">Cancel</button>
              <button disabled={!title.trim()} className="black_btn">Save</button>
            </div>
          </div>
        )}
      </form>
    </Modal>
  );
}
