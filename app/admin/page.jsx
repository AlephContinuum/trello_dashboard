"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { signIn, useSession } from "next-auth/react";

import { todayLocal } from "@lib/board";
import Avatar, { displayName } from "@components/Avatar";

const TONES = {
  danger: "border-red-200 bg-red-50 text-red-700",
  warning: "border-amber-200 bg-amber-50 text-amber-800",
  quiet: "border-gray-200 bg-gray-50 text-gray-600",
};
// Warnings shown only when above zero, most serious first
const WARNINGS = [
  ["overdue", "overdue", "danger"],
  ["urgent", "urgent", "danger"],
  ["dueSoon", "due soon", "warning"],
  ["behindPlan", "behind plan", "warning"],
];

/** Team overview for admins: everyone's card counts, departments, and an AI briefing per person. */
export default function AdminPage() {
  const { data: session, status } = useSession();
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

  if (status === "loading") return <p className="p-8 text-center text-sm text-gray-500">Loading…</p>;
  if (status === "unauthenticated")
    return (
      <Notice text="Sign in to see the team overview.">
        <button onClick={() => signIn("google")} className="black_btn">Sign in with Google</button>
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
      await loadPeople();
    } catch (e) {
      setMessage(e instanceof TypeError ? "Could not reach the server" : e.message);
    } finally {
      setInviting(false);
    }
  };

  const busy = summary.state === "loading";

  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-8">
      <Link href="/" className="text-sm text-gray-500 hover:text-black">← All boards</Link>
      <h1 className="mt-1 text-3xl font-extrabold">Team overview</h1>
      <p className="mt-1 max-w-2xl text-sm text-gray-500">
        Each person's own cards across all boards: the ones assigned to them, plus unassigned cards on boards they own. Put people in
        departments to summarize a whole department at once.
      </p>

      <div className="mt-6 flex flex-wrap items-end gap-3">
        <label className="text-sm font-semibold">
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
        <button onClick={() => runSummary(pick)} disabled={busy || !people?.length} className="black_btn">
          {busy ? "Summarizing…" : `AI summary for ${labelOf(pick)}`}
        </button>
      </div>

      <form onSubmit={invite} className="mt-4 flex flex-wrap items-end gap-3">
        <label className="text-sm font-semibold">
          Invite someone
          <input
            type="email"
            value={inviteEmail}
            maxLength={254}
            onChange={(e) => setInviteEmail(e.target.value)}
            placeholder="name@example.com"
            className="field mt-1.5 block w-72 font-normal"
          />
        </label>
        <button type="submit" disabled={inviting || !inviteEmail.trim()} className="outline_btn">
          {inviting ? "Inviting…" : "Invite"}
        </button>
      </form>
      {invited && (
        <p role="status" className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {invited} is on the team. You can share boards with them now.{" "}
          <a href={inviteMail(invited, session.user.name)} className="font-semibold underline">Send invite email</a>
        </p>
      )}

      {message && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{message}</p>}

      {(summary.state === "done" || summary.state === "error") && (
        <section className="panel mt-5 max-w-3xl rounded-2xl p-5" aria-live="polite" aria-label="AI team summary">
          <div className="mb-2 flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-gray-500">
              <span className="orange_gradient">AI</span> summary · {summary.label}
            </h2>
            <button onClick={() => setSummary({ state: "idle", text: "", label: "" })} aria-label="Close summary" className="rounded-full px-2 text-lg leading-none text-gray-500 hover:text-black">
              ×
            </button>
          </div>
          <p className={`whitespace-pre-wrap text-sm leading-relaxed ${summary.state === "error" ? "text-red-700" : "text-gray-700"}`}>{summary.text}</p>
        </section>
      )}

      <datalist id="departments">
        {departments.map((d) => (
          <option key={d} value={d} />
        ))}
      </datalist>

      {people === null && !message && <p className="mt-6 text-sm text-gray-500">Loading the team…</p>}
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((p) => (
          <article key={p.id} className="panel flex flex-col rounded-2xl p-4" aria-label={displayName(p)}>
            <div className="flex items-center gap-3">
              <Avatar person={p} large />
              <span className="min-w-0">
                <span className="block truncate font-semibold">{displayName(p)}</span>
                <span className="block truncate text-xs text-gray-500">{p.email}</span>
              </span>
            </div>
            {p.invited && (
              <p className="mt-2 text-xs text-gray-600">
                <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 font-medium text-amber-800">Invited</span>{" "}
                Hasn't signed in yet ·{" "}
                <a href={inviteMail(p.email, session.user.name)} className="underline">Send invite email</a>
              </p>
            )}

            <label className="mt-3 block text-xs font-semibold text-gray-500">
              Department
              <DepartmentInput person={p} onSave={(value) => setDepartment(p, value)} />
            </label>

            <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] font-medium">
              <span className={`rounded-full border px-2 py-0.5 ${TONES.quiet}`}>{p.stats.open} open</span>
              <span className={`rounded-full border px-2 py-0.5 ${TONES.quiet}`}>{p.stats.done} done</span>
              {WARNINGS.filter(([key]) => p.stats[key] > 0).map(([key, text, tone]) => (
                <span key={key} className={`rounded-full border px-2 py-0.5 ${TONES[tone]}`}>
                  {p.stats[key]} {text}
                </span>
              ))}
            </div>

            {p.boards.length > 0 && (
              <div className="mt-3">
                <p className="text-xs font-semibold text-gray-500">Boards they own</p>
                <ul className="mt-1 space-y-1">
                  {p.boards.map((b) => (
                    <li key={b.id} className="flex items-center justify-between gap-2 text-sm">
                      <span className="min-w-0 truncate">
                        {b.title} <span className="text-xs text-gray-500">· {b.cards} cards</span>
                      </span>
                      <button
                        onClick={() => deleteBoard(p, b)}
                        aria-label={`Delete board ${b.title} for everyone`}
                        className="shrink-0 rounded-md px-2 py-1 text-xs text-red-700 hover:bg-red-50"
                      >
                        Delete
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <button onClick={() => runSummary(`person:${p.id}`)} disabled={busy} className="outline_btn">
                AI summary
              </button>
              {p.id !== session.user.id && (
                <button onClick={() => deleteProfile(p)} className="rounded-md px-2 py-1 text-xs text-red-700 hover:bg-red-50">
                  Delete profile
                </button>
              )}
            </div>
          </article>
        ))}
      </div>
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

/** Centered message with one action. */
function Notice({ text, children }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
      <p className="text-gray-600">{text}</p>
      {children}
    </div>
  );
}
