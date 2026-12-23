# 🗳️ VoteSecure — School E-Voting System

A secure, modern digital voting system built for Ugandan secondary schools.
Built with **Next.js 16**, **PostgreSQL** (local or Neon), and **Tailwind CSS**.

---

## Features

### Admin Panel
- Create and manage elections with start/end dates
- Add positions (Head Prefect, Sports Captain, etc.)
- Add candidates per position with class and bio
- Activate / close elections
- Register students with hashed PINs
- Live dashboard with system stats

### Voting (coming soon)
- Students log in with Student ID + PIN
- Secret ballot — votes are anonymous
- One vote per student per election
- Results revealed only after election closes

---

## Tech Stack

| Layer    | Technology                        |
|----------|-----------------------------------|
| Frontend | Next.js 16 (App Router)           |
| Styling  | Tailwind CSS                      |
| Database | PostgreSQL (raw `pg` driver)      |
| Auth     | bcryptjs PIN hashing              |
| Hosting  | Vercel (recommended)              |

---

## Getting Started

### 1. Clone the repo

```bash
git clone https://github.com/Alffy-Alfinega/vote.git
cd vote
```

### 2. Install dependencies

```bash
npm install
```

### 3. Set up PostgreSQL

Works with any standard PostgreSQL server (local or hosted, e.g. Neon). Create a database:

```bash
createdb vote
```

### 4. Configure environment

```bash
cp .env.example .env.local
```

Edit `.env.local` (URL-encode special characters in the password, e.g. `@` → `%40`):

```
DATABASE_URL="postgresql://user:password@localhost:5432/vote"
JWT_SECRET="replace-with-a-long-random-secret"
```

### 5. Set up the database schema

```bash
psql "postgresql://user:password@localhost:5432/vote" -f lib/schema.sql
```

The default admin login is `admin` / `admin123` (change it in Settings after logging in).

### 6. Run locally

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) — you'll be redirected to `/admin`.

---

## Deploying to Vercel

```bash
npm install -g vercel
vercel
```

Add `DATABASE_URL` and `JWT_SECRET` in your Vercel project's **Environment Variables** settings.

---

## Project Structure

```
vote/
├── app/
│   ├── admin/
│   │   ├── layout.tsx          # Sidebar navigation
│   │   ├── page.tsx            # Dashboard
│   │   ├── elections/
│   │   │   ├── page.tsx        # Elections list
│   │   │   ├── new/page.tsx    # Create election
│   │   │   └── [id]/page.tsx   # Manage election + candidates
│   │   └── students/
│   │       └── page.tsx        # Student registry
│   ├── api/
│   │   ├── elections/          # CRUD elections
│   │   ├── positions/          # CRUD positions
│   │   ├── candidates/         # CRUD candidates
│   │   └── students/           # CRUD students (PIN hashed)
│   ├── globals.css
│   └── layout.tsx
├── lib/
│   ├── db.ts                   # Neon query helpers
│   └── schema.sql              # Database schema
├── .env.example
└── README.md
```

---

## Database Design

Votes are stored **without linking to the student who cast them**.
Student participation (who voted) is tracked separately in `voter_records`.
This guarantees ballot secrecy while preventing double voting.

```
elections → positions → candidates
students  → voter_records (who voted, not what they chose)
           → votes (what was chosen, not who chose)
```

---

## Roadmap

- [x] Admin panel — elections, positions, candidates
- [x] Student registry with PIN hashing
- [ ] Student voting interface
- [ ] Real-time results dashboard
- [ ] CSV bulk import for students
- [ ] Printable results certificate
- [ ] Admin authentication (protect the admin panel)
