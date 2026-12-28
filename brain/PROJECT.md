# PROJECT

**Purpose.** Run Makindye Secondary School's student elections on the biodata records.

**Asked for, 2026-12-28, in the owner's words:** "complete the voting system to be able to pick from the same database as the biodata system, the voter must be a student, so is the candidate. the student is assigned instead of a username and password the student logs in using a randomised alphanumeric 8 character code which won't work twice" (spelling tidied).

**Which repository.** Two vote projects exist. This one, `Alfinega/vote`, carries the school's logo and colours and the newest work (23 Dec), and the owner pointed to it. The other, `mulo-nashif/voting-system` ("Alffy Vote"), is a separate general version with its own database; it was not changed.

**What there was before.** Version 0.3: a separate student list with PINs, candidates typed as free text, an open API, a live results page, and a known default password. Its look, addresses (`/vote`, `/admin`, `/results/…`) and flow were kept. Its data layer, API and sign-in were replaced; see C-01.
