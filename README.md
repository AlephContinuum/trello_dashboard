# Trello Dashboard

[![CI](https://github.com/AlephContinuum/trello_dashboard/actions/workflows/ci.yml/badge.svg)](https://github.com/AlephContinuum/trello_dashboard/actions/workflows/ci.yml)

A Trello-style project management tool: boards, lists and cards, drag-and-drop between lists, data saved per user, board sharing with roles, an admin team overview, and AI features (a **board summary**, a **personal assistant** and a **team briefing**).

**Live:** https://trello-dashboard-pi.vercel.app

## Features

- **Google sign-in.** Each user sees their own boards and the boards shared with them. New users get a sample board.
- **Boards.** Create, rename and delete boards. A new board starts with To Do / In Progress / Done.
- **Lists.** Add, rename and delete lists.
- **Cards.** Add cards, and open a card to edit its title, description, assignee, priority (Urgent / High / Normal / Low), target date and due date, or delete it.
- **Deadlines.** Cards show an **Overdue** badge (red) once the due date has passed, **Due soon** (amber) within 2 days, and **Behind plan** once the target date has passed. Cards in the Done column (the ✓ on a list) never show as late. "Today" is the viewer's own calendar day.
- **Sharing and roles.** The owner shares a board by email as a **member** (can edit) or **viewer** (can only look), changes roles, or removes people. Members can leave a board. Only the owner can share or delete it. People need to have signed in once before they can be added.
- **Assignees.** Each card can be assigned to someone on the board, and their photo shows on the card.
- **No lost work when two people edit.** Every save carries the version the browser last saw. If someone else saved in between, the save is refused with "Someone else changed this board. Reload to see their changes" instead of silently overwriting their work.
- **Drag-and-drop.** Move cards between lists or reorder them in a list. It works with mouse, touch and keyboard (Tab to a card, Space to pick it up, arrow keys to move, Space to drop).
- **Saved data.** Every change shows on screen at once and is saved to MongoDB in the background. Saves run in order, and the header shows "Saving…" / "All changes saved".
- **AI board summary (bonus).** One click sends the board's lists and cards to an LLM (Groq, free tier). It returns overall progress, what's done, what's in progress, risks (overdue and urgent work first) and next steps.
- **AI assistant.** An "Ask AI" chat on every page answers questions about *your own* work across all your boards: cards assigned to you, plus unassigned cards on boards you own. Quick buttons: "My summary", "What's overdue?", "Plan my day". Other people's cards are never sent to the AI, and the chat history stays in the browser tab.
- **Team overview for admins.** Admins (the Google emails in the `ADMIN_EMAILS` setting) get a **Team** page. It shows everyone with their own card counts: open, done, overdue, due soon, urgent and behind plan. Admins put people in departments, then pick one person, a department or everyone for an **AI summary**: a short briefing per person (what they're on, what needs attention) plus the team's biggest risk, in one AI call.
- **Automatic checks.** GitHub Actions runs the unit tests and a production build on every push (badge above).

## Tech stack

| Part | Choice |
|---|---|
| Framework | Next.js 15 (App Router) + React 19 |
| Styling | Tailwind CSS v4 |
| Drag-and-drop | `@hello-pangea/dnd` |
| Auth | NextAuth (Google) |
| Database | MongoDB Atlas + Mongoose |
| AI | Groq API (`openai/gpt-oss-120b`) |
| Hosting | Vercel |

## How it works

- **Data model.** A board is one MongoDB document with its lists and cards embedded (`models/board.js`). Loading a board is one query, and moving a card is one save.
- **Saving.** The browser keeps the board in state. After each change it sends the whole board with `PUT /api/boards/:id`. The server re-checks everything in `cleanBoard` (`lib/board.js`): types, lengths, unique ids, maximum lists and cards, and unknown fields stripped.
- **Security.**
  - Every board route goes through `withBoard` (`utils/api.js`). It checks the session, loads the board only if this user is its owner or a member (others get 404), and checks the role allows the action: view (anyone on the board), edit (owner and members), manage (owner only). The rules live in `lib/access.js` and are unit-tested.
  - The user id comes from the signed session, never from the request.
  - A card can only be assigned to someone on the board; anyone else is cleared on save.
- **Saving with a version check.** `PUT` updates the board only if its `updatedAt` still matches the version the browser sent, in one atomic database operation, so two people editing at once can't overwrite each other.
- **AI summary.** `POST /api/boards/:id/summary` turns the saved board into plain text and calls Groq from the server, so the API key never reaches the browser. It is rate-limited to 10 summaries per user per 10 minutes.
- **Admin overview.** `withAdmin` (`utils/api.js`) checks the signed-in email against `ADMIN_EMAILS` on every admin request, so the Team link hiding is only cosmetic. `GET /api/admin/people` counts each person's cards with `workStats` (`lib/admin.js`), `PATCH /api/admin/people/:id` sets a department, and `POST /api/admin/summary` builds one text with a section per person (`teamAsText`, which splits the size limit fairly between people) for a single AI call, rate-limited to 10 per admin per 10 minutes.
- **AI assistant.** `POST /api/chat` collects only the signed-in person's own cards (`myWorkAsText` in `lib/board.js`), adds the last 10 chat messages, and calls Groq. It is rate-limited to 20 questions per user per 10 minutes.

```
app/
  page.jsx                    boards list / sign-in page
  boards/[id]/page.jsx        board page
  api/boards/                 GET list, POST create
  api/boards/[id]/            GET, PUT (save), DELETE
  api/boards/[id]/summary/    POST AI summary
  api/boards/[id]/members/    POST share / change role, DELETE remove or leave
  api/chat/                   POST personal AI assistant
  admin/page.jsx              team overview (admins only)
  api/admin/people/           GET everyone with card counts; [id]/ PATCH department
  api/admin/summary/          POST AI briefing for a person, a department or everyone
components/Board.jsx          lists, cards, drag-and-drop, card editor, sharing, summary
components/Chat.jsx           "Ask AI" chat panel
components/Avatar.jsx         a person's photo or initial
lib/board.js                  validation, moveCard, AI text, demo board (unit-tested)
lib/access.js                 who may view, edit and manage a board (unit-tested)
lib/admin.js                  admin check, departments, card counts, team text (unit-tested)
lib/ai.js                     Groq calls (summary and chat)
utils/                        auth, database, API helpers
```

## Run locally

1. Copy `.env.example` to `.env` and fill it in. You need:
   - a MongoDB Atlas connection string
   - a Google OAuth client ID and secret, with the redirect URI `http://localhost:3000/api/auth/callback/google`
   - `NEXTAUTH_SECRET`
   - a Groq API key
   - `ADMIN_EMAILS`: the Google emails allowed to open the Team page, comma-separated
2. Install and start the app:
   ```
   npm install
   npm run dev
   ```
3. Run the tests:
   ```
   npm test
   ```

## Deploy (Vercel, free)

1. Import the GitHub repo in Vercel.
2. Add the variables from `.env.example`, with `NEXTAUTH_URL` set to the Vercel URL.
3. In Google Cloud, add the redirect URI `https://<your-app>.vercel.app/api/auth/callback/google`.
4. In MongoDB Atlas, allow network access from anywhere (`0.0.0.0/0`), because Vercel has no fixed IPs.

## What I would improve next

- **Several teams** (organisations), with admins managed in the app instead of a setting.
- **Merging edits** instead of refusing them: today a second editor has to reload when someone else saved first.
- **Real-time updates** across tabs and users (WebSockets or polling).
- **Reordering lists** by drag-and-drop. Only cards can be dragged today.
- **More card details:** labels, checklists and comments.
- **Invites by email** for people who haven't signed in yet.
- **A shared rate-limit store** (for example Redis). The current limiter is in memory, so it is per server instance.
- **End-to-end tests** (Playwright) for drag-and-drop and saving.
