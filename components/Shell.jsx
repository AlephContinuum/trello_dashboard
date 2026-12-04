"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signIn, signOut, useSession } from "next-auth/react";
import { AnimatePresence, motion } from "motion/react";

import Avatar, { displayName } from "@components/Avatar";
import CommandPalette, { openPalette } from "@components/CommandPalette";
import { Icon, Logo, PALETTE, SPRING, colorIndex } from "@components/ui";

/**
 * The app frame: a sidebar on wide screens, a top bar with a drawer on phones.
 * {children} always sits at the same place in the tree, whatever the sign-in status,
 * so a page (and an open board's unsaved state) never remounts when the session changes.
 * Nothing here wraps the board in a transform or filter (that would break card dragging).
 */
export default function Shell({ children }) {
  const { data: session, status } = useSession();
  const authed = status === "authenticated";
  const pathname = usePathname();
  const [boards, setBoards] = useState(null);
  const [drawer, setDrawer] = useState(false);
  const menuButton = useRef(null);
  const drawerRef = useRef(null);

  // The sidebar's board list follows the real boards: reloads on navigation and after deletes or renames
  useEffect(() => {
    if (!authed) return;
    const load = () =>
      fetch("/api/boards")
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then(setBoards)
        .catch(() => setBoards((b) => b ?? []));
    load();
    window.addEventListener("boards-changed", load);
    return () => window.removeEventListener("boards-changed", load);
  }, [authed, pathname]);

  useEffect(() => setDrawer(false), [pathname]);

  // Drawer: focus moves in when it opens, Esc closes it, focus returns to the menu button
  useEffect(() => {
    if (!drawer) return;
    drawerRef.current?.querySelector("a, button")?.focus();
    const onKey = (e) => e.key === "Escape" && setDrawer(false);
    window.addEventListener("keydown", onKey);
    const trigger = menuButton.current;
    return () => {
      window.removeEventListener("keydown", onKey);
      trigger?.focus();
    };
  }, [drawer]);

  return (
    <div className="relative flex min-h-screen">
      {/* Desktop sidebar */}
      {authed && (
        <aside className="sticky top-0 hidden h-screen w-[264px] shrink-0 border-r border-line bg-paper/70 lg:block" aria-label="Main">
          <SidebarContent where="side" session={session} pathname={pathname} boards={boards} />
        </aside>
      )}

      {/* Phone drawer */}
      <AnimatePresence>
        {authed && drawer && (
          <>
            <motion.div className="fixed inset-0 z-40 bg-[#17131f]/40 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setDrawer(false)} />
            <motion.aside
              ref={drawerRef}
              role="dialog"
              aria-modal="true"
              aria-label="Menu"
              className="fixed inset-y-0 left-0 z-50 w-[280px] bg-paper shadow-[var(--shadow-pop)] lg:hidden"
              initial={{ x: -300 }}
              animate={{ x: 0 }}
              exit={{ x: -300 }}
              transition={SPRING}
            >
              <SidebarContent where="drawer" session={session} pathname={pathname} boards={boards} />
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <div className="flex min-w-0 flex-1 flex-col">
        {authed ? (
          // Phone top bar
          <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-canvas/95 px-3 lg:hidden">
            <button ref={menuButton} className="icon_btn" onClick={() => setDrawer(true)} aria-label="Open menu" aria-expanded={drawer}>
              <Icon name="menu" />
            </button>
            <Link href="/" className="flex items-center gap-2" aria-label="Trello Dashboard home">
              <Logo size={28} />
              <span className="font-extrabold tracking-tight">Trello Dashboard</span>
            </Link>
            <button className="icon_btn" onClick={openPalette} aria-label="Search boards">
              <Icon name="search" />
            </button>
          </header>
        ) : (
          <header className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between px-4 sm:px-8">
            <Link href="/" className="flex items-center gap-2.5" aria-label="Trello Dashboard home">
              <Logo />
              <span className="text-lg font-extrabold tracking-tight">Trello Dashboard</span>
            </Link>
            {status === "unauthenticated" && (
              <button onClick={() => signIn("google")} className="black_btn">
                Sign in
              </button>
            )}
          </header>
        )}
        <main className="flex min-w-0 flex-1 flex-col">{children}</main>
      </div>

      {authed && <CommandPalette />}
    </div>
  );
}

function SidebarContent({ where, session, pathname, boards }) {
  const links = [
    { href: "/", label: "Home", icon: "home" },
    session.user.isAdmin && { href: "/admin", label: "Team", icon: "team" },
  ].filter(Boolean);

  return (
    <div className="flex h-full flex-col p-4">
      <Link href="/" className="mb-5 flex items-center gap-2.5 px-1" aria-label="Trello Dashboard home">
        <motion.span whileHover={{ rotate: -8, scale: 1.08 }} transition={SPRING}>
          <Logo size={34} />
        </motion.span>
        <span className="leading-tight">
          <span className="block text-[15px] font-extrabold tracking-tight">Trello Dashboard</span>
          <span className="block text-[11px] font-medium text-ink-mute">your productivity playground</span>
        </span>
      </Link>

      <button
        onClick={openPalette}
        className="mb-4 flex w-full items-center gap-2 rounded-xl border-[1.5px] border-line bg-paper px-3 py-2 text-left text-sm text-ink-mute transition-colors hover:border-line-strong"
      >
        <Icon name="search" size={16} />
        <span className="flex-1">Search or jump…</span>
        <kbd className="rounded-md border border-line px-1.5 text-[10px] font-semibold">Ctrl K</kbd>
      </button>

      <nav className="space-y-1" aria-label="Pages">
        {links.map((l) => {
          const active = pathname === l.href;
          return (
            <Link key={l.href} href={l.href} aria-current={active ? "page" : undefined} className="relative flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold">
              {/* One layoutId per sidebar copy: the hidden desktop one would otherwise animate the drawer's pill from 0,0 */}
              {active && <motion.span layoutId={`${where}-nav-active`} className="absolute inset-0 rounded-xl bg-ink" transition={SPRING} />}
              <span className={`relative flex items-center gap-3 ${active ? "text-white" : "text-ink-soft"}`}>
                <Icon name={l.icon} size={18} />
                {l.label}
              </span>
            </Link>
          );
        })}
      </nav>

      <div className="mt-6 flex items-center justify-between px-3">
        <p className="eyebrow">Your boards</p>
        <button onClick={openPalette} className="icon_btn h-7 w-7" aria-label="New board" title="New board">
          <Icon name="plus" size={16} />
        </button>
      </div>
      <ul className="mt-1 min-h-0 flex-1 space-y-0.5 overflow-y-auto pr-1" aria-label="Your boards">
        {boards === null &&
          [0, 1, 2].map((i) => (
            <li key={i} className="px-3 py-2">
              <div className="skeleton h-5" />
            </li>
          ))}
        {boards?.length === 0 && <li className="px-3 py-2 text-xs text-ink-mute">No boards yet</li>}
        {boards?.map((b) => {
          const active = pathname === `/boards/${b.id}`;
          return (
            <li key={b.id}>
              <Link
                href={`/boards/${b.id}`}
                aria-current={active ? "page" : undefined}
                className={`group flex items-center gap-2.5 rounded-xl px-3 py-1.5 text-sm transition-colors ${active ? "bg-accent-soft font-semibold text-accent-ink" : "text-ink-soft hover:bg-[#17131f]/5"}`}
              >
                <span className="h-2.5 w-2.5 shrink-0 rounded-[4px] transition-transform group-hover:scale-125" style={{ background: PALETTE[colorIndex(b.id)] }} />
                <span className="min-w-0 flex-1 truncate">{b.title}</span>
                {b.role !== "owner" && <span className="text-[10px] font-semibold text-ink-mute">{b.role === "viewer" ? "view" : "shared"}</span>}
              </Link>
            </li>
          );
        })}
      </ul>

      <button onClick={() => window.dispatchEvent(new Event("open-ask-ai"))} className="accent_btn mt-3 w-full">
        <Icon name="sparkle" size={16} />
        Ask AI
      </button>

      <div className="mt-3 flex items-center gap-2.5 rounded-2xl border border-line bg-paper p-2">
        <Avatar person={{ name: session.user.name, email: session.user.email, image: session.user.image }} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{displayName(session.user)}</span>
          <span className="block truncate text-[11px] text-ink-mute">{session.user.isAdmin ? "Admin" : session.user.email}</span>
        </span>
        <button onClick={() => signOut({ callbackUrl: "/" })} className="icon_btn" aria-label="Sign out" title="Sign out">
          <Icon name="logout" size={17} />
        </button>
      </div>
    </div>
  );
}
