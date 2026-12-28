# Makindye school elections

Students vote with a one-time code. Voters and candidates both come from the school's biodata records, so there is no second student list. Next.js, PostgreSQL, Zod and Better Auth.

Read `brain/README.md` before changing anything.

## How an election runs

1. An **election teacher** names the election, its times and classes, adds posts, and picks candidates by searching biodata.
2. A **returning officer** approves it. From then on nothing on the ballot can change.
3. The **code desk** makes codes class by class and prints a sheet of slips to cut up.
4. Each student types their 8-character code, votes, checks their choices and casts. The code never works again.
5. After closing, the returning officer counts. Results appear on the hall screen and download as Excel.

## Try it on your computer, with invented students

You need Node 22 or newer and PostgreSQL 16 or newer.

```sh
npm ci
PRACTICE_SERVER=postgres://postgres:YOUR_PASSWORD@localhost:5432/postgres npm run demo
npm run build && npm start
```

`npm run demo` makes a separate practice database with 120 invented students and prints three staff sign-ins. Open http://localhost:3000/admin for staff and http://localhost:3000/vote for students.

## Connect it to biodata

Biodata must be at version 3 first. Take a backup, then run this once, as the owner of the biodata database:

```sh
OWNER_DATABASE_URL=... VOTING_APP_PASSWORD=... npm run db:migrate
```

It adds one schema, `voting`, and one restricted login, `voting_app`. It changes no biodata table. Then set the four values in `.env.example` on the host, using the `voting_app` login, and make the first officer:

```sh
npm run officer:create -- you@example.org "Your Name"
```

Keep `CODE_KEY` somewhere safe. If it is lost or changed during voting, every code already handed out stops working and must be made again.

## Who can do what

| | Returning officer | Election teacher | Code desk |
| --- | --- | --- | --- |
| Set up posts and candidates | yes | yes | no |
| Approve, extend, close, count, cancel | yes | no | no |
| Make, print and replace codes | yes | no | yes |
| See turnout, and results after the count | yes | yes | yes |
| Staff accounts and activity | yes | no | no |

## Checks

```sh
npm run typecheck
npm test                            # the rules, on a throwaway local database
npm run build && npm run test:http  # a whole election through the pages
```

`TEST_DATABASE_URL` names the local server for tests. `BIODATA_SQL_DIR` runs them on the biodata system's own database files.
