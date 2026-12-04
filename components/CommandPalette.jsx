"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { AnimatePresence, motion } from "motion/react";

import { Icon, PALETTE, SPRING, colorIndex, useToast } from "@components/ui";

/** Opens the palette from anywhere: window.dispatchEvent(new Event("open-palette")) */
export const openPalette = () => window.dispatchEvent(new Event("open-palette"));

/** ⌘K / Ctrl+K: jump to a board, create one, or go to Home, Team or Ask AI. */
export default function CommandPalette() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [boards, setBoards] = useState([]);
  const [active, setActive] = useState(0);
  const [busy, setBusy] = useState(false);
  const listRef = useRef(null);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("open-palette", onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("open-palette", onOpen);
    };
  }, []);

  useEffect(() => {
    if (!open || status !== "authenticated") return;
    setQuery("");
    setActive(0);
    fetch("/api/boards")
      .then((r) => (r.ok ? r.json() : []))
      .then(setBoards)
      .catch(() => setBoards([]));
  }, [open, status]);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    const go = (href) => () => router.push(href);
    const list = [
      ...boards
        .filter((b) => !q || b.title.toLowerCase().includes(q))
        .map((b) => ({ key: b.id, label: b.title, hint: `${b.cardCount} cards`, color: PALETTE[colorIndex(b.id)], run: go(`/boards/${b.id}`) })),
      ...[
        { key: "home", label: "Go to Home", icon: "home", run: go("/") },
        session?.user?.isAdmin && { key: "team", label: "Open Team overview", icon: "team", run: go("/admin") },
        { key: "ai", label: "Ask AI about my work", icon: "sparkle", run: () => window.dispatchEvent(new Event("open-ask-ai")) },
      ].filter((x) => x && (!q || x.label.toLowerCase().includes(q))),
    ];
    if (q) list.push({ key: "create", label: `Create board “${query.trim()}”`, icon: "plus", create: query.trim() });
    return list;
  }, [boards, query, router, session]);

  useEffect(() => setActive(0), [query]);

  if (status !== "authenticated") return null;

  const run = async (item) => {
    if (!item) return;
    if (item.create) {
      if (busy) return;
      setBusy(true);
      try {
        const res = await fetch("/api/boards", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: item.create }) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Could not create the board");
        toast(`Board “${data.title}” created`);
        setOpen(false);
        router.push(`/boards/${data.id}`);
      } catch (e) {
        toast(e instanceof TypeError ? "Could not reach the server" : e.message, "error");
      } finally {
        setBusy(false);
      }
      return;
    }
    setOpen(false);
    item.run();
  };

  const onKeyDown = (e) => {
    if (e.key === "Escape") {
      // Stop here, so a card editor or the chat underneath doesn't close (and lose edits) too
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    }    else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, items.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      run(items[active]);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[55] flex items-start justify-center bg-[#17131f]/35 p-4 pt-[12vh]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => setOpen(false)}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Command menu"
            onClick={(e) => e.stopPropagation()}
            initial={{ opacity: 0, y: -12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={SPRING}
            className="w-full max-w-xl overflow-hidden rounded-[22px] bg-paper shadow-[var(--shadow-pop)]"
          >
            <div className="flex items-center gap-3 border-b border-line px-4">
              <Icon name="search" className="text-ink-mute" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={onKeyDown}
                placeholder="Jump to a board, or type a new board's name…"
                aria-label="Search boards and actions"
                aria-activedescendant={items[active] ? `cmd-${items[active].key}` : undefined}
                aria-controls="cmd-list"
                className="h-14 flex-1 bg-transparent text-base outline-none placeholder:text-[#9a93a3]"
              />
              <kbd className="rounded-md border border-line px-1.5 py-0.5 text-[11px] text-ink-mute">Esc</kbd>
            </div>
            <ul id="cmd-list" ref={listRef} role="listbox" className="max-h-80 overflow-y-auto p-2">
              {items.length === 0 && <li className="px-3 py-6 text-center text-sm text-ink-mute">No boards yet. Type a name to create one.</li>}
              {items.map((item, i) => (
                <li
                  key={item.key}
                  id={`cmd-${item.key}`}
                  role="option"
                  aria-selected={i === active}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => run(item)}
                  className="relative flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-sm"
                >
                  {i === active && <motion.span layoutId="cmd-active" className="absolute inset-0 rounded-xl bg-accent-soft" transition={SPRING} />}
                  <span className="relative flex h-7 w-7 items-center justify-center rounded-lg" style={{ background: item.color ?? "#17131f", color: "#fff" }}>
                    <Icon name={item.icon ?? "board"} size={15} />
                  </span>
                  <span className="relative min-w-0 flex-1 truncate font-medium">{item.label}</span>
                  {item.hint && <span className="relative text-xs text-ink-mute">{item.hint}</span>}
                  {i === active && <Icon name="arrow" size={16} className="relative text-accent-ink" />}
                </li>
              ))}
            </ul>
            <p className="border-t border-line px-4 py-2 text-[11px] text-ink-mute">↑↓ to move · Enter to open · Ctrl/⌘ K anywhere</p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
