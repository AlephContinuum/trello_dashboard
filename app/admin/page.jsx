"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { signIn, useSession } from "next-auth/react";
import { AnimatePresence, motion } from "motion/react";

import { todayLocal } from "@lib/board";
import Avatar, { displayName } from "@components/Avatar";
import AiText from "@components/AiText";
import { AnimatedNumber, CloseButton, Icon, Notice, PALETTE, PALETTE_INK, SOFT, Skeleton, colorIndex, useToast } from "@components/ui";

const TONES = {
  danger: "bg-danger-soft text-danger-ink",
  warning: "bg-warn-soft text-warn-ink",
  plan: "bg-plan-soft text-plan-ink",
  quiet: "bg-[#17131f]/[0.05] text-ink-soft",
};
// Warnings shown only when above zero, most serious first
const WARNINGS = [
  ["overdue", "overdue", "danger"],
  ["urgent", "urgent", "danger"],
  ["dueSoon", "due soon", "warning"],
  ["behindPlan", "behind plan", "plan"],
];

/** Team overview for admins: everyone's card counts, departments, and an AI briefing per person. */
export default function AdminPage() {
  const { data: session, status } = useSession();
  const toast = useToast();
  const isAdmin = Boolean(session?.user?.isAdmin);
  const [people, setPeople] = useState(null);
  const [message, setMessage] = useState("");
  const [choice, setPick] = useState("all"); // "all" | "dept:<name>" | "person:<id>"
  const [summary, setSummary] = useState({ state: "idle", text: "", label: "" }); // idle | loading | done | error
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviting, setInviting] = useState(false);
  const [invited, setInvited] = useState(""); // the last email invited, for the "send invite email" link

  const loadPeople = () =>
    fetch(`/api/admin/people?today=${todayLocal()}`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Could not load the team");
        setPeople(data.people);
      })
      .catch((e) => setMessage(e instanceof TypeError ? "Could not reach the server" : e.message));

  useEffect(() => {
    if (isAdmin) loadPeople();
  }, [isAdmin]);

  const departments = useMemo(() => [...new Set((people ?? []).map((p) => p.department).filter(Boolean))].sort(), [people]);

  // A department emptied by renaming, or a missing person, falls back to everyone
  const pick =
    choice === "all" || (choice.startsWith("dept:") ? departments.includes(choice.slice(5)) : people?.some((p) => p.id === choice.slice(7)))
      ? choice
      : "all";
  // Make the fallback stick, so the old filter doesn't come back by itself if that department reappears
  useEffect(() => {
    if (people && pick !== choice) setPick("all");
  }, [people, pick, choice]);

  if (status === "loading")
    return (
      <div className="mx-auto w-full max-w-6xl space-y-4 px-4 py-10 sm:px-8" aria-label="Loading">
        <Skeleton className="h-10 w-72" />
        <Skeleton className="h-28" />
      </div>
    );
  if (status === "unauthenticated")
    return (
      <Notice text="Sign in to see the team overview.">
        <button onClick={() => signIn("google")} className="accent_btn">Sign in with Google</button>
      </Notice>
    );
  if (!isAdmin)
    return (
      <Notice text="The team overview is for admins only.">
        <Link href="/" className="outline_btn">Back to your boards</Link>
      </Notice>
    );

  const labelOf = (choice) => {
    if (choice === "all") return "everyone";
    if (choice.startsWith("dept:")) return `the ${choice.slice(5)} department`;
    const person = people?.find((p) => p.id === choice.slice(7));
    return person ? displayName(person) : "this person";
  };

  const shown = (people ?? []).filter((p) =>
    pick === "all" ? true : pick.startsWith("dept:") ? p.department === pick.slice(5) : p.id === pick.slice(7)
  );

  const runSummary = async (choice) => {
    const label = labelOf(choice);
    setSummary({ state: "loading", text: "", label });
    const target = choice === "all" ? {} : choice.startsWith("dept:") ? { department: choice.slice(5) } : { userId: choice.slice(7) };
    try {
      const res = await fetch("/api/admin/summary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...target, today: todayLocal() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Summary failed");
      setSummary({ state: "done", text: data.summary, label });
    } catch (e) {
      setSummary({ state: "error", text: e instanceof TypeError ? "Could not reach the server" : e.message, label });
    }
  };

  const setDepartment = async (person, value) => {
    const department = value.trim().replace(/\s+/g, " ");
    if (department === person.department) return;
    // Change the shown value only if it is still `from`: a newer edit to the same person wins over this one's late answer
    const swap = (from, to) => setPeople((list) => list.map((p) => (p.id === person.id && p.department === from ? { ...p, department: to } : p)));
    swap(person.department, department); // show it at once; put it back if the save fails
    setMessage("");
    try {
      const res = await fetch(`/api/admin/people/${person.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ department }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not save the department");
      swap(department, data.department);
      toast(data.department ? `${displayName(person)} is in ${data.department}` : `${displayName(person)} has no department`);
    } catch (e) {
      swap(department, person.department);
      setMessage(`${displayName(person)}: ${e instanceof TypeError ? "Could not reach the server" : e.message}`);
    }
  };

  // Deletes the board for its owner and everyone it was shared with, then reloads the counts
  const deleteBoard = async (person, board) => {
    if (!confirm(`Delete "${board.title}" (owned by ${displayName(person)}) for everyone? This can't be undone.`)) return;
    setMessage("");
    try {
      const res = await fetch(`/api/admin/boards/${board.id}`, { method: "DELETE" });
      if (!res.ok && res.status !== 404) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Could not delete the board");
      }
      toast(`Board “${board.title}” deleted`);
      window.dispatchEvent(new Event("boards-changed"));
    } catch (e) {
      setMessage(`${board.title}: ${e instanceof TypeError ? "Could not reach the server" : e.message}`);
    }
    await loadPeople();
  };

  // Deletes a profile, the boards it owns (for everyone) and its place on other boards
  const deleteProfile = async (person) => {
    const n = person.boards.length;
    if (!confirm(`Delete ${displayName(person)}'s profile${n ? ` and their ${n} board${n === 1 ? "" : "s"}, for everyone` : ""}? This can't be undone.`)) return;
    setMessage("");
    try {
      const res = await fetch(`/api/admin/people/${person.id}`, { method: "DELETE" });
      if (!res.ok && res.status !== 404) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Could not delete the profile");
      }
      toast(`${displayName(person)}'s profile deleted`);
      window.dispatchEvent(new Event("boards-changed"));
    } catch (e) {
      setMessage(`${displayName(person)}: ${e instanceof TypeError ? "Could not reach the server" : e.message}`);
    }
    await loadPeople();
  };

  const invite = async (e) => {
    e.preventDefault();
    const email = inviteEmail.trim();
    if (!email || inviting) return;
    setInviting(true);
    setMessage("");
    try {
      const res = await fetch("/api/admin/people", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not invite them");
      setInviteEmail("");
      setInvited(data.email);
      toast(`${data.email} invited`);
      await loadPeople();
    } catch (e) {
      setMessage(e instanceof TypeError ? "Could not reach the server" : e.message);
    } finally {
      setInviting(false);
    }
  };

  const busy = summary.state === "loading";
  const totals = people && {
    people: people.length,
    open: people.reduce((n, p) => n + p.stats.open, 0),
    done: people.reduce((n, p) => n + p.stats.done, 0),
    overdue: people.reduce((n, p) => n + p.stats.overdue, 0),
  };

  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-8 lg:py-10">
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={SOFT}>
        <p className="eyebrow">Admin</p>
        <h1 className="mt-1 text-4xl font-extrabold tracking-[-0.03em] sm:text-5xl">
          Team <span className="orange_gradient">overview</span>
        </h1>
        <p className="mt-2 max-w-2xl text-ink-mute">
          Each person's own cards across all boards: the ones assigned to them, plus unassigned cards on boards they own. Put people in
          departments to summarize a whole department at once.
        </p>
      </motion.div>

      {/* Team totals */}
      <div className="mt-7 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ["People", totals?.people, "team", 0],
          ["Open cards", totals?.open, "flag", 1],
          ["Done", totals?.done, "check", 2],
          ["Overdue", totals?.overdue, "calendar", 4],
        ].map(([label, value, icon, c], i) =>
          totals ? (
            <motion.div
              key={label}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...SOFT, delay: i * 0.06 }}
              whileHover={{ y: -3 }}
              className="flex items-center gap-3 rounded-[20px] border border-line bg-paper p-4 shadow-[var(--shadow-sticker)]"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-2xl text-white" style={{ background: PALETTE[c] }}>
                <Icon name={icon} size={18} />
              </span>
              <span>
                <span className="block text-2xl font-extrabold tracking-tight">
                  <AnimatedNumber value={value} />
                </span>
                <span className="block text-xs font-semibold text-ink-mute">{label}</span>
              </span>
            </motion.div>
          ) : (
            <Skeleton key={label} className="h-[76px] rounded-[20px]" />
          )
        )}
      </div>

      {/* Controls: filter + briefing, invite */}
      <div className="mt-6 grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="flex flex-wrap items-end gap-3 rounded-[22px] border border-line bg-paper p-4 shadow-[var(--shadow-sticker)]">
          <label className="text-sm font-bold">
            Show
            <select value={pick} onChange={(e) => setPick(e.target.value)} className="field mt-1.5 block w-auto min-w-56 font-normal">
              <option value="all">Everyone</option>
              {departments.length > 0 && (
                <optgroup label="Departments">
                  {departments.map((d) => (
                    <option key={d} value={`dept:${d}`}>{d}</option>
                  ))}
                </optgroup>
              )}
              {people?.length > 0 && (
                <optgroup label="People">
                  {people.map((p) => (
                    <option key={p.id} value={`person:${p.id}`}>{displayName(p)}</option>
                  ))}
                </optgroup>
              )}
            </select>
          </label>
          <button onClick={() => runSummary(pick)} disabled={busy || !people?.length} className="accent_btn">
            <Icon name="sparkle" size={16} />
            {busy ? "Summarizing…" : `AI summary for ${labelOf(pick)}`}
          </button>
        </div>

        <form onSubmit={invite} className="flex flex-wrap items-end gap-3 rounded-[22px] border border-line bg-paper p-4 shadow-[var(--shadow-sticker)]">
          <label className="min-w-0 flex-1 text-sm font-bold">
            Invite someone
            <input
              type="email"
              value={inviteEmail}
              maxLength={254}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="name@example.com"
              className="field mt-1.5 block font-normal"
            />
          </label>
          <button type="submit" disabled={inviting || !inviteEmail.trim()} className="black_btn">
            <Icon name="mail" size={16} />
            {inviting ? "Inviting…" : "Invite"}
          </button>
        </form>
      </div>

      <AnimatePresence>
        {invited && (
          <motion.p
            role="status"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl border border-done/30 bg-done-soft p-3 text-sm text-done-ink"
          >
            <Icon name="check" size={16} strokeWidth={2.5} />
            {invited} is on the team. You can share boards with them now.
            <a href={inviteMail(invited, session.user.name)} className="font-bold underline">Send invite email</a>
          </motion.p>
        )}
      </AnimatePresence>

      {message && (
        <p role="alert" className="mt-4 rounded-2xl border border-danger/30 bg-danger-soft p-3 text-sm text-danger-ink">
          {message}
        </p>
      )}

      <AnimatePresence>
        {summary.state !== "idle" && (
          <motion.section
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={SOFT}
            className="overflow-hidden"
            aria-live="polite"
            aria-label="AI team summary"
          >
            <div className="relative mt-5 max-w-3xl overflow-hidden rounded-[22px] border border-accent/25 bg-paper p-5 shadow-[var(--shadow-sticker)]">
              <span className="absolute inset-y-0 left-0 w-1.5 bg-gradient-to-b from-grape via-bubble to-tangerine" aria-hidden="true" />
              <div className="mb-2 flex items-center justify-between gap-3">
                <h2 className="flex items-center gap-2 text-sm font-bold">
                  <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-accent text-white">
                    <Icon name="sparkle" size={14} />
                  </span>
                  AI summary · {summary.label}
                </h2>
                {summary.state !== "loading" && <CloseButton onClick={() => setSummary({ state: "idle", text: "", label: "" })} label="Close summary" />}
              </div>
              {summary.state === "loading" ? (
                <div className="space-y-2 py-1" aria-label="Writing the summary">
                  <Skeleton className="h-3.5 w-11/12" />
                  <Skeleton className="h-3.5 w-8/12" />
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

      <datalist id="departments">
        {departments.map((d) => (
          <option key={d} value={d} />
        ))}
      </datalist>

      {people === null && !message && (
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-label="Loading the team">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-64 rounded-[22px]" />
          ))}
        </div>
      )}
      <motion.div layout className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <AnimatePresence initial={false}>
          {shown.map((p, i) => {
            const c = colorIndex(p.id);
            return (
              <motion.article
                key={p.id}
                layout
                initial={{ opacity: 0, y: 16, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ ...SOFT, delay: Math.min(i, 8) * 0.04 }}
                className="relative flex flex-col overflow-hidden rounded-[22px] border border-line bg-paper p-4 shadow-[var(--shadow-sticker)]"
                aria-label={displayName(p)}
              >
                <span className="absolute inset-x-0 top-0 h-16" style={{ background: `linear-gradient(180deg, ${PALETTE[c]}26, transparent)` }} aria-hidden="true" />
                <div className="relative flex items-center gap-3">
                  <span className="rounded-full p-0.5" style={{ background: PALETTE[c] }}>
                    <Avatar person={p} large />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate font-extrabold tracking-tight">{displayName(p)}</span>
                    <span className="block truncate text-xs text-ink-mute">{p.email}</span>
                  </span>
                </div>
                {p.invited && (
                  <p className="relative mt-2 text-xs text-ink-mute">
                    <span className="chip bg-warn-soft text-warn-ink">Invited</span> Hasn't signed in yet ·{" "}
                    <a href={inviteMail(p.email, session.user.name)} className="font-semibold underline">Send invite email</a>
                  </p>
                )}

                <label className="relative mt-3 block text-xs font-bold text-ink-mute">
                  Department
                  <DepartmentInput person={p} onSave={(value) => setDepartment(p, value)} />
                </label>

                <div className="relative mt-3 flex flex-wrap gap-1.5">
                  <span className={`chip ${TONES.quiet}`}>{p.stats.open} open</span>
                  <span className="chip bg-done-soft text-done-ink">{p.stats.done} done</span>
                  {WARNINGS.filter(([key]) => p.stats[key] > 0).map(([key, text, tone]) => (
                    <span key={key} className={`chip ${TONES[tone]}`}>
                      {p.stats[key]} {text}
                    </span>
                  ))}
                </div>

                {p.boards.length > 0 && (
                  <div className="relative mt-3">
                    <p className="text-xs font-bold text-ink-mute">Boards they own</p>
                    <ul className="mt-1 space-y-0.5">
                      {p.boards.map((b) => (
                        <li key={b.id} className="group flex items-center justify-between gap-2 rounded-xl px-1.5 py-1 text-sm hover:bg-canvas">
                          <span className="flex min-w-0 items-center gap-2 truncate">
                            <span className="h-2 w-2 shrink-0 rounded-[3px]" style={{ background: PALETTE[colorIndex(b.id)] }} aria-hidden="true" />
                            <span className="truncate">{b.title}</span>
                            <span className="shrink-0 text-xs text-ink-mute">· {b.cards} cards</span>
                          </span>
                          <button
                            onClick={() => deleteBoard(p, b)}
                            aria-label={`Delete board ${b.title} for everyone`}
                            className="shrink-0 rounded-lg px-2 py-1 text-xs font-semibold text-danger-ink hover:bg-danger-soft"
                          >
                            Delete
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="relative mt-auto flex flex-wrap items-center justify-between gap-2 pt-4">
                  <button onClick={() => runSummary(`person:${p.id}`)} disabled={busy} className="outline_btn" style={{ borderColor: `${PALETTE[c]}88`, color: PALETTE_INK[c] }}>
                    <Icon name="sparkle" size={15} />
                    AI summary
                  </button>
                  {p.id !== session.user.id && (
                    <button onClick={() => deleteProfile(p)} className="rounded-lg px-2 py-1 text-xs font-semibold text-danger-ink hover:bg-danger-soft">
                      Delete profile
                    </button>
                  )}
                </div>
              </motion.article>
            );
          })}
        </AnimatePresence>
      </motion.div>
    </section>
  );
}

/** Department box: saves when you leave it or press Enter; Esc undoes the typing. */
function DepartmentInput({ person, onSave }) {
  const [value, setValue] = useState(person.department);
  // Follow the saved value (e.g. put back after a failed save)
  useEffect(() => {
    setValue(person.department);
  }, [person.department]);

  return (
    <input
      list="departments"
      value={value}
      maxLength={60}
      placeholder="e.g. Design"
      aria-label={`Department for ${displayName(person)}`}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => onSave(value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") setValue(person.department);
      }}
      className="field mt-1 font-normal"
    />
  );
}

/** A mailto link that opens the admin's own email app with the invite written out. */
function inviteMail(email, from) {
  const body = `Hi,\n\nYou're invited to Trello Dashboard, our team's project board.\nSign in with Google as ${email} here: ${window.location.origin}\n\n${from || ""}`;
  return `mailto:${email}?subject=${encodeURIComponent("You're invited to Trello Dashboard")}&body=${encodeURIComponent(body)}`;
}
