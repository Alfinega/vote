# RISKS (2026-12-28)

- **R-01** Open. Someone with owner access to the database, or to its history or backups made during voting, could compare totals between two moments and work out a vote cast between them. No server-counted election avoids this fully. Keep owner access to one or two people, none of them involved in the election, and take no copies while voting is open.
- **R-02** Open. Staff at the code desk could use a student's code themselves. Every new code is logged with who made it, and the real student would then be told their code was used. Two people at the desk is safer.
- **R-03** Open. Slips can be swapped or sold. The ballot shows the student's name, so whoever supervises can check it.
- **R-04** Open. If everyone votes the same way for a post, the totals themselves reveal it. No system can hide that.
- **R-05** Open. If `CODE_KEY` changes during voting, all codes must be made again.
- **R-06** Open. Live biodata must be at its version 3 before voting can be added.
- **R-07** Open. This repository is public. It holds no names or secrets, but making it private before real use is wiser.
- **R-08** Open. The old default password and fallback secret stay in this repository's history. If version 0.3 is running anywhere, take it down.
- **R-09** Open. Voting needs the internet or a local server for the whole session. A long outage means extending the time, which keeps codes working.
- **R-10** Open. The styling needs a browser from 2023 or later. Try the oldest school computer first.
- **R-11** Open. Children's data: the school decides who may see what and for how long, under the Data Protection and Privacy Act 2019. Not legal advice.
