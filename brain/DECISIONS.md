# DECISIONS (2026-12-28)

- **D-01** Build here, not in `mulo-nashif/voting-system`. This one is the school's own, is newer, and the owner named it.
- **D-02** One source of students: a view on biodata, with foreign keys and triggers. No import, no copy, no "add student".
- **D-03** A separate schema and a restricted login, so a fault in voting can't expose health notes, guardians or marks.
- **D-04** Codes: 8 characters from 31 (no 0, O, 1, I or L), secure random source, always mixing letters and digits. About 850 billion possibilities.
- **D-05** Only an HMAC of each code is stored, with a key kept outside the database. A plain hash was rejected: 8 characters can be guessed by brute force from a stolen copy.
- **D-06** Code only, with no admission number, as the owner asked. The code names one student in one election.
- **D-07** A code is spent at its first successful sign-in. The sign-in lasts 20 minutes and survives a reload or a lost connection on the same device.
- **D-08** If the device is lost before the vote is cast, the desk makes a new code. That cancels the old code and its sign-in, needs a reason, is logged, and is refused once the student has voted.
- **D-09** A repeated send after a lost reply is answered "already counted", so pressing again is always safe.
- **D-10** Guessing: 6 wrong tries pause a device for 5 minutes, and 300 pause a network for 15. The network limit is loose because the whole school shares one address.
- **D-11** Totals only; no row per ballot. A ballot row saved with the "has voted" row could be matched to the student by its order or transaction number. Every total in the election is rewritten on each cast, so the last change says nothing either. The price: there are no single ballots to recount. Instead the count checks that totals agree with the number of voters.
- **D-12** "Has voted" is stored without a time.
- **D-13** Under 5 ballots for a post, nothing is shown. Under 10 (adjustable per election, never below 5), only the winner is shown.
- **D-14** Results by class are never collected, so they can't leak. Turnout by class is shown.
- **D-15** At the count, code hashes and sign-ins are deleted and times are cut to the day.
- **D-16** Candidates appear in a different order for each sign-in, so nobody gains from being first.
- **D-17** The old live results screen now shows turnout until the count, and needs a staff sign-in. Results aren't on the open internet, because they name children.
- **D-18** The three staff jobs are separate: whoever sets up can't approve or make codes. An officer can do all of it, and every step is logged.
- **D-19** Candidate photo links from the old version were dropped. They loaded pictures of children from outside sites.
- **D-20** A post needs more candidates than places. An unopposed candidate isn't put to a vote.
- **D-21** Excel only, no CSV: the owner's preference.

## For the school to decide
- **S-01** Who is the returning officer, and who runs the code desk? They should not be candidates' relatives or friends.
- **S-02** Who may stand: which classes, and are there conduct, marks or fees conditions? Class and sex can be enforced; the rest is checked by staff before approval.
- **S-03** Which posts are for the whole school, a level, a class or a house?
- **S-04** May a student stand for two posts? Set to no.
- **S-05** What happens with one candidate, a tie, or a post with fewer than 5 voters?
- **S-06** Where do students vote, given that phones aren't allowed? The system suits shared computers: it returns to the code page after each vote.
- **S-07** Does the school show vote numbers, or only winners?
- **S-08** S5 and S6 aren't in biodata, which covers S1 to S4. Do they vote?
- **S-09** How long are election records kept?
