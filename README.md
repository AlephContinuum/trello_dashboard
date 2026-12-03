# Trello Dashboard

[![CI](https://github.com/AlephContinuum/trello_dashboard/actions/workflows/ci.yml/badge.svg)](https://github.com/AlephContinuum/trello_dashboard/actions/workflows/ci.yml)

A Trello-style project management tool: boards, lists and cards, drag-and-drop between lists, data saved per user, and an **AI board summary**.

**Live:** https://trello-dashboard-pi.vercel.app

## Features

- **Google sign-in.** Each user sees only their own boards. New users get a sample board.
- **Boards.** Create, rename and delete boards. A new board starts with To Do / In Progress / Done.
- **Lists.** Add, rename and delete lists.
- **Cards.** Add cards, and open a card to edit its title, description, priority (Urgent / High / Normal / Low), target date and due date, or delete it.
- **Deadlines.** Cards show an **Overdue** badge (red) once the due date has passed, **Due soon** (amber) within 2 days, and **Behind plan** once the target date has passed. Cards in the Done column (the ✓ on a list) never show as late. "Today" is the viewer's own calendar day.
- **Drag-and-drop.** Move cards between lists or reorder them in a list. It works with mouse, touch and keyboard (Tab to a card, Space to pick it up, arrow keys to move, Space to drop).
- **Saved data.** Every change shows on screen at once and is saved to MongoDB in the background. Saves run in order, and the header shows "Saving…" / "All changes saved".
- **AI board summary (bonus).** One click sends the board's lists and cards to an LLM (Groq, free tier). It returns overall progress, what's done, what's in progress, risks (overdue and urgent work first) and next steps.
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
  - Every board route goes through `withBoard` (`utils/api.js`). It checks the session and loads the board with `{ _id, owner: userId }`, so nobody can read or change another user's board.
  - The user id comes from the signed session, never from the request.
- **AI summary.** `POST /api/boards/:id/summary` turns the saved board into plain text and calls Groq from the server, so the API key never reaches the browser. It is rate-limited to 10 summaries per user per 10 minutes.

```
app/
  page.jsx                    boards list / sign-in page
  boards/[id]/page.jsx        board page
  api/boards/                 GET list, POST create
  api/boards/[id]/            GET, PUT (save), DELETE
  api/boards/[id]/summary/    POST AI summary
components/Board.jsx          lists, cards, drag-and-drop, card editor, summary
lib/board.js                  validation, moveCard, demo board (unit-tested)
lib/ai.js                     Groq call
utils/                        auth, database, API helpers
```

## Run locally

1. Copy `.env.example` to `.env` and fill it in. You need:
   - a MongoDB Atlas connection string
   - a Google OAuth client ID and secret, with the redirect URI `http://localhost:3000/api/auth/callback/google`
   - `NEXTAUTH_SECRET`
   - a Groq API key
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

- **Sharing and roles** (owner / member / viewer), with a version check so two people editing at once don't overwrite each other. Today the last save wins.
- **Reordering lists** by drag-and-drop. Only cards can be dragged today.
- **More card details:** labels, due dates, checklists and comments.
- **Real-time updates** across tabs and users (WebSockets or polling).
- **A shared rate-limit store** (for example Redis). The current limiter is in memory, so it is per server instance.
- **End-to-end tests** (Playwright) for drag-and-drop and saving.
