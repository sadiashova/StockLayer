# Risk register

Chance and effect are the team's estimate: L = low, M = medium, H = high.

| ID | Risk | Chance | Effect | What we do | State |
|---|---|---|---|---|---|
| R-01 | An organization sees another's data | L | H | One tenant data layer, refuses without an organization, 13 isolation tests and more in each module | Controlled |
| R-02 | Two users sell the same units | M | H | Row locks; test with 10 orders at once | Controlled |
| R-03 | Wrong cost or profit | M | H | Brief example as a test; layers always equal stock | Controlled |
| R-04 | The three parts do not fit together | H | H | Happened: 15 problems (I-1 to I-15), fixed on 26 Dec | Closed |
| R-05 | One supplier is paid twice | M | M | Supplier row lock, no payment above the debt | Controlled |
| R-06 | Secrets get into Git | L | H | `.env` is ignored; only `.env.example` is saved | Controlled |
| R-07 | Tests send real emails | L | M | Sending is always off in tests (D81) | Controlled |
| R-08 | A member cannot explain code that the AI wrote | M | H | `docs/VIVA_NOTES.md`, verification column in `09_AI_Usage` | **Open: team** |
| R-09 | Data loss | L | H | Backup steps are written in `04_Architecture/backup-recovery.md`, but a restore was not practised | **Open** |
| R-10 | The demo fails on the day | M | H | Demo script, local setup, demo data. Practise it once | **Open: team** |
| R-11 | Several API processes: request counters are not shared | L | M | Written as a limit; one process today | Accepted |
| R-12 | Speed with many users is unknown | M | M | Indexes and paging; no load test was made | Accepted |
| R-13 | The remaining branch is not pushed or merged in time | M | H | Push and open the pull request early | **Open: team** |

Member 3's first three risks (rounding, double receipt, different ledgers) are in
[WBS_AND_SPRINT_PLAN.md](WBS_AND_SPRINT_PLAN.md). All three are controlled by decimals, locks and one shared ledger.
