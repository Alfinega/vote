# VERIFICATION

All on 2026-12-28, on one computer with PostgreSQL 16 and invented students only.

- **V-01** VERIFIED `npm run typecheck` and `npm run build`: no errors.
- **V-02** VERIFIED `npm test`: 35 of 35, signed in as the restricted login.
- **V-03** VERIFIED the same 35 on the biodata system's own version 3 database files (`BIODATA_SQL_DIR`).
- **V-04** VERIFIED `npm run test:http`: 17 of 17. A whole election through the pages: 120 students, 120 codes, 105 votes with 15 at a time. Every total on screen and in Excel matched what was chosen.
- **V-05** VERIFIED codes: ten sign-ins at the same moment, one succeeds. The same ballot sent twenty times at once counts once. A new code and a ballot at the same moment never both succeed.
- **V-06** VERIFIED secrecy: no table links a candidate to a voter, code or sign-in; the app's login can't read totals before the count; no code, choice or student name reached the server log or activity log.
- **V-07** VERIFIED the voting page with its scripts running and the network cut at the cast: choices stay, the retry counts once. Done in a simulated page (jsdom), not a real browser.
- **V-08** VERIFIED setup as a database owner without superuser rights, as on hosted databases, and that it refuses a database that isn't biodata version 3.
- **V-09** PARTIALLY VERIFIED looks and slips: seen through a print renderer, not a browser or printer.
- **V-10** VERIFIED `npm audit`: no known vulnerabilities.
- **V-11** NOT VERIFIED: a real phone or school computer, a real printer, PostgreSQL 18 (which the hosted database uses), a full school voting at once, a backup and restore.
- **V-12** BLOCKED: a preview online. It needs a hosted practice database, which is the owner's to approve.
