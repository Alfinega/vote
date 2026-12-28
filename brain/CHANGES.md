# CHANGES

## C-01 (2026-12-28) Version 1.0: biodata students, one-time codes, secret totals
**Why:** the request in [[PROJECT]].
**Removed:** `lib/schema.sql`, `lib/db.ts` queries, `lib/auth.ts` (own tokens), all of `app/api`, student list, PINs, imports, the default admin account.
**Added:** `db/001_voting.sql`, `lib/*`, `app/vote`, `app/admin`, `app/results`, `components`, `scripts`, `tests`, this folder.
**Kept:** the logo, maroon and cream, the page addresses, and the vote, check, next voter flow.
**Faults in version 0.3 that this closes:** results readable by anyone while voting was open; a default admin password and a fallback signing secret written in a public repository; votes and voter records stored in the same order with times, so they could be matched; sign-in with no limit on guesses; candidates not tied to any student.
**Decisions:** D-01 to D-21. **Risks:** R-01 to R-11. **Verification:** V-01 to V-12.
