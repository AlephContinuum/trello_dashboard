"use client";
import { useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";

import { todayLocal } from "@lib/board";

const QUICK = [
  ["My summary", "Give me a short summary of all my work: what's done, in progress and still to do."],
  ["What's overdue?", "Which of my cards are overdue or due in the next two days?"],
  ["Plan my day", "Plan my day: which cards should I work on today, in order, and why?"],
];

/**
 * "Ask AI" button and chat panel, on every page once signed in.
 * The AI only sees your own cards. History lives in this tab and is gone on reload.
 */
export default function Chat() {
  const { status } = useSession();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]); // { role: "user" | "assistant", content, error? }
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef(null);

  // Braces matter: newer browsers return a Promise from scrollIntoView, and an effect may only return a cleanup function
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages, busy]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (status !== "authenticated") return null;

  const send = async (question) => {
    if (!question.trim() || busy) return;
    const next = [...messages, { role: "user", content: question.trim() }];
    setMessages(next);
    setText("");
    setBusy(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          // Error notes are for the screen only, not part of the conversation
          messages: next.filter((m) => !m.error).map(({ role, content }) => ({ role, content })),
          today: todayLocal(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "The assistant could not answer");
      setMessages((m) => [...m, { role: "assistant", content: data.reply }]);
    } catch (e) {
      const reason = e instanceof TypeError ? "Could not reach the server" : e.message;
      setMessages((m) => [...m, { role: "assistant", content: reason, error: true }]);
    } finally {
      setBusy(false);
    }
  };

  if (!open)
    return (
      <button onClick={() => setOpen(true)} className="black_btn fixed right-4 bottom-4 z-40 px-5 py-2.5 shadow-lg sm:right-6 sm:bottom-6">
        Ask AI
      </button>
    );

  return (
    <section
      aria-label="AI assistant"
      className="fixed inset-x-2 bottom-2 z-40 flex max-h-[75vh] flex-col rounded-2xl border border-gray-200 bg-white shadow-xl sm:inset-x-auto sm:right-6 sm:bottom-6 sm:w-96"
    >
      <header className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
        <h2 className="text-sm font-semibold">
          <span className="orange_gradient">AI</span> assistant
        </h2>
        <button onClick={() => setOpen(false)} aria-label="Close assistant" className="rounded-full px-2 text-xl leading-none text-gray-500 hover:text-black">
          ×
        </button>
      </header>

      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3 text-sm" aria-live="polite">
        {messages.length === 0 && (
          <p className="text-gray-500">
            Ask about your own cards: the ones assigned to you, and unassigned cards on your boards. Other people's cards stay private.
          </p>
        )}
        {messages.map((m, i) => (
          <p
            key={i}
            className={`max-w-[90%] rounded-2xl px-3 py-2 whitespace-pre-wrap ${
              m.role === "user" ? "ml-auto bg-black text-white" : m.error ? "border border-red-200 bg-red-50 text-red-700" : "bg-gray-100 text-gray-800"
            }`}
          >
            {m.content}
          </p>
        ))}
        {busy && <p className="text-gray-500">Thinking…</p>}
        <div ref={end} />
      </div>

      <div className="border-t border-gray-100 px-4 py-3">
        <div className="mb-2 flex flex-wrap gap-1.5">
          {QUICK.map(([label, question]) => (
            <button
              key={label}
              onClick={() => send(question)}
              disabled={busy}
              className="rounded-full border border-gray-200 px-2.5 py-1 text-xs font-medium text-gray-700 hover:border-black disabled:opacity-50"
            >
              {label}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send(text);
          }}
          className="flex gap-2"
        >
          <input
            autoFocus
            aria-label="Ask about your work"
            value={text}
            maxLength={1000}
            onChange={(e) => setText(e.target.value)}
            placeholder="Ask about your work…"
            className="field min-w-0 flex-1"
          />
          <button disabled={busy || !text.trim()} className="black_btn">Send</button>
        </form>
      </div>
    </section>
  );
}
