# ARCHITECTURE (2026-12-28)

```mermaid
flowchart LR
  S[Student, one-time code] --> V[/vote/]
  T[Staff, email and password] --> A[/admin and /results/]
  V --> F[Database functions]
  A --> F
  F --> VS[(voting schema)]
  VW[current_students view] --> VS
  B[(biodata tables)] --> VW
```

- One PostgreSQL database, the biodata one. Voting has its own schema, `voting`, made by `db/001_voting.sql` and recorded in `voting.schema_migrations`.
- The app signs in as `voting_app`. That login has no right to any biodata table. It sees students only through the view `voting.current_students`: name, class, house, sex, admission number. No health note, guardian, address, age or mark passes through.
- **Current student** means status `active` and enrolled in the school year set in biodata's Setup. Checked by the database when a candidate is added, at approval, when a code is made, at sign-in and at the cast.
- Rules live in database functions that run with the owner's rights: approve, issue, redeem, cast, count, results. The app can't touch codes, totals or an election's state any other way.
- `lib/codes.ts` makes codes and keeps the key (`CODE_KEY`) outside the database. `lib/elections.ts` holds the reads. `app/vote/actions.ts` and `app/admin/actions.ts` hold every change.
- Staff accounts are Better Auth tables inside the `voting` schema, found through the login's own `search_path`. They are separate from biodata accounts. There is no public auth address and no API.
- `proxy.ts` sets a strict content policy with a fresh nonce per request. Fonts are served from here, not from Google.

## Other school systems on the same learners
Any other system can share learners the same way: its own schema, its own restricted login, and a read-only view of only the columns it needs. Reference `public.students(id)`; never copy the list.
