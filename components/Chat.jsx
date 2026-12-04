"use client";
import { useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { AnimatePresence, motion } from "motion/react";

import { todayLocal } from "@lib/board";
import { Icon, SPRING } from "@components/ui";
import AiText from "@components/AiText";

const QUICK = [
  ["My summary", "Give me a short summary of all my work: what's done, in progress and still to do."],
  ["What's overdue?", "Which of my cards are overdue or due in the next two days?"],
  ["Plan my day", "Plan my day: which cards should I work on today, in order, and why?"],
];

/**
 * "Ask AI" button and chat panel, on every page once signed in.
 * The AI only sees your own cards. History lives in this tab and is gone on reload.
 * Opens from the floating button, the sidebar or the command menu (the "open-ask-ai" event).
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
    const onOpen = () => setOpen(true);
    window.addEventListener("open-ask-ai", onOpen);
    return () => window.removeEventListener("open-ask-ai", onOpen);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === "Escape" && !e.defaultPrevented && setOpen(false);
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

  return (
    <AnimatePresence mode="wait" initial={false}>
      {!open ? (
        <motion.button
          key="fab"
          onClick={() => setOpen(true)}
          initial={{ opacity: 0, scale: 0.6 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.6 }}
          whileHover={{ scale: 1.06, rotate: -2 }}
          whileTap={{ scale: 0.94 }}
          transition={SPRING}
          className="fixed right-4 bottom-4 z-40 flex items-center gap-2 rounded-full bg-ink py-3 pr-5 pl-4 text-sm font-bold text-white shadow-[var(--shadow-pop)] sm:right-6 sm:bottom-6"
        >
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-accent">
            <Icon name="sparkle" size={14} />
          </span>
          Ask AI
        </motion.button>
      ) : (
        <motion.section
          key="panel"
          aria-label="AI assistant"
          initial={{ opacity: 0, y: 30, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 20, scale: 0.96 }}
          transition={SPRING}
          style={{ transformOrigin: "bottom right" }}
          className="fixed inset-x-2 bottom-2 z-40 flex max-h-[78vh] flex-col overflow-hidden rounded-[26px] bg-paper shadow-[var(--shadow-pop)] sm:inset-x-auto sm:right-6 sm:bottom-6 sm:w-[400px]"
        >
          <header className="relative flex items-center justify-between overflow-hidden bg-ink px-4 py-3.5 text-white">
            <span className="absolute -top-10 -right-6 h-28 w-28 rounded-full bg-accent opacity-60 blur-2xl" aria-hidden="true" />
            <h2 className="relative flex items-center gap-2 text-sm font-bold">
              <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-accent">
                <Icon name="sparkle" size={15} />
              </span>
              AI assistant
            </h2>
            <button onClick={() => setOpen(false)} aria-label="Close assistant" className="icon_btn relative text-white/80 hover:bg-white/10 hover:text-white">
              <Icon name="close" />
            </button>
          </header>

          <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4 text-sm" aria-live="polite">
            {messages.length === 0 && (
              <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="rounded-2xl bg-canvas p-4">
                <p className="font-bold">Hi! I know your cards.</p>
                <p className="mt-1 text-ink-mute">
                  Ask about your own cards: the ones assigned to you, and unassigned cards on your boards. Other people's cards stay private.
                </p>
              </motion.div>
            )}
            {messages.map((m, i) => (
              <motion.div
                key={i}
                initial={{ opacity: 0, y: 10, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={SPRING}
                className={`max-w-[88%] rounded-[18px] px-3.5 py-2.5 whitespace-pre-wrap ${
                  m.role === "user"
                    ? "ml-auto rounded-br-md bg-accent text-white"
                    : m.error
                      ? "rounded-bl-md border border-danger/30 bg-danger-soft text-danger-ink"
                      : "rounded-bl-md bg-canvas text-ink"
                }`}
              >
                {m.role === "assistant" && !m.error ? <AiText text={m.content} compact /> : m.content}
              </motion.div>
            ))}
            {busy && (
              <p className="flex w-fit items-center gap-1 rounded-[18px] rounded-bl-md bg-canvas px-3.5 py-3">
                <span className="sr-only">Thinking…</span>
                {[0, 1, 2].map((k) => (
                  <span key={k} aria-hidden="true" className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-ink-mute" style={{ animationDelay: `${k * 0.15}s` }} />
                ))}
              </p>
            )}
            <div ref={end} />
          </div>

          <div className="border-t border-line px-4 py-3">
            <div className="mb-2 flex flex-wrap gap-1.5">
              {QUICK.map(([label, question]) => (
                <motion.button
                  key={label}
                  whileHover={{ y: -2 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={() => send(question)}
                  disabled={busy}
                  className="rounded-full border-[1.5px] border-line px-3 py-1 text-xs font-semibold text-ink-soft hover:border-accent hover:text-accent-ink disabled:opacity-50"
                >
                  {label}
                </motion.button>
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
              <button disabled={busy || !text.trim()} className="accent_btn" aria-label="Send">
                Send
              </button>
            </form>
          </div>
        </motion.section>
      )}
    </AnimatePresence>
  );
}
