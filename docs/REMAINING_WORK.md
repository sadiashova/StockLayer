# StockLayer: what is done and what is left

Date: 27 December 2026 · Branch: `finish/remaining-work` (made from `integration/full-project`; the newest commits are **not pushed**).
Compared with the brief `docs/Group_Project_Assessment.pdf`. The older list is in the Git history (`ee5ab2a`).

## 1. Acceptance checklist (brief, section 15)

| # | Item | State | Evidence / what is open |
|---|---|---|---|
| 1 | Onboarding | Done | BB-01, BB-02 |
| 2 | Roles and permissions | Done | BB-04 |
| 3 | Tenant isolation, tested | Done | BB-13 |
| 4 | Products and several warehouses | Done | Browser and API tests |
| 5 | Purchase and sales workflows | Done | UC-01, UC-02 |
| 6 | Partial receiving and delivery | Done | BB-05, BB-06 |
| 7 | FIFO and average cost with sample data | Done | BB-10: ৳16,000 and ৳16,500 |
| 8 | Inventory intelligence | Done | Reorder, stock analysis, aging, dead stock |
| 9 | Plan limits | Done | BB-09 |
| 10 | Phone layout, light and dark | Done | BB-14 |
| 11 | Empty, loading, error, confirmation | Done | BB-11, BB-15 |
| 12 | Black-box evidence | Done | `07_Testing_QA/evidence/` |
| 13 | White-box tests and coverage | Done | 93.37% statements, 79.33% branches |
| 14 | Bug board | **Partly** | 33 defects are written down, also as CSV; the online board and its link are open |
| 15 | Documents complete | **Partly** | All folders exist; `[TEAM TO FILL IN]` places are open (section 3) |
| 16 | Deployed, or local setup | Done (local) | `README.md`, `06_Application/`; not deployed |
| 17 | Individual contribution | **Partly** | Git history and ownership table exist; own texts are open |

## 2. Features that are only planned

Logo and colour, own roles, choice of widgets, PDF export, bins, serial numbers, barcode/QR, images, variants, CSV import,
picking and packing, supplier score, requisition and RFQ, demand forecast. Plans: `docs/OPTIONAL_FEATURES_PLAN.md`.

## 3. `[TEAM TO FILL IN]` places

**Write the answers in [TEAM_ANSWERS.md](TEAM_ANSWERS.md), not in these files.** This is only the overview.

| File | What to write |
|---|---|
| `01_Product_Strategy/BRD.md` | Who accepted the BRD, and when |
| `01_Product_Strategy/market-research.md` | Notes from real shops, or delete the line |
| `01_Product_Strategy/personas.md` | What real users confirmed, or delete the line |
| `03_UI_UX/README.md` | Figma link, or "the application is the prototype" |
| `05_Project_Management/README.md` | Link to the sprint board |
| `05_Project_Management/meeting-minutes.md` | Real meetings: date, people, topics, decisions, tasks |
| `05_Project_Management/project-plan.md` | Work before 25 December, hand-in date, working hours |
| `05_Project_Management/task-ownership.md` | Names, and the own contribution of each member |
| `06_Application/README.md` | Deployment URL |
| `07_Testing_QA/bug-board.md` | Link to the bug board |
| `07_Testing_QA/execution-report.md` | Result of the real email check; QA sign-off by Member 2 |
| `09_AI_Usage/README.md` | Prompts of Members 2 and 3; the column "Human verification" |
| `10_Final_Presentation/demo-script.md` | Optional: video link |
| `10_Final_Presentation/slide-outline.md`, `StockLayer.pptx` | Course and team names on slide 1 |

## 4. What only the team can do

1. **Read and test** the work of 27 December. The owners of the areas should be able to explain it (`docs/VIVA_NOTES.md`).
2. **Push and pull request** (section 5).
3. **Bug board:** follow the last section of `07_Testing_QA/bug-board.md`.
4. **Email:** put the SMTP values in `.env`, then run `npm run mail:test -- <your own address>`.
5. **Deployment** (optional): `06_Application/DEPLOYMENT.md`. The Docker files were not built yet.
6. **Slides:** read your own slides and notes in `10_Final_Presentation/StockLayer.pptx` and practise the demo once.

## 5. Git steps

```bash
git status                                  # must be clean
git push -u origin finish/remaining-work
# GitHub: new pull request, base "main", compare "finish/remaining-work"
# Title and text: docs/PULL_REQUEST.md
```

- This branch contains `integration/full-project`, so one pull request is enough.
- Do not merge `shuvro3/procurement-finance` into `main`: its history is separate, and its work is already included.
- After the merge, set `main` as the default branch on GitHub.
- Teammates: `git fetch`, a new branch from `origin/main`, `npm install`, `npm run db:deploy`, `npm run db:seed`, then the tests.

## 6. Message for the team

> Hi! Baki kaj gulo ekhon `finish/remaining-work` branch e ache (push korar por pabe). Notun: automatic SKU, carton/box unit,
> in-transit stock, warehouse-wise reorder limit, supplier payment, purchase return, stock analysis, sob report CSV soho, order-e tax, ar dashboard-e date filter.
> 538 ta test pass. Please nijer part ta ekbar chaliye dekho, `docs/VIVA_NOTES.md` theke nijer section poro, ar
> `docs/TEAM_ANSWERS.md`-te nijer proshno gulor answer dao (meeting, individual contribution, QA sign-off).
> Kichu bhul mone hole bolo, ek sathe thik kore nibo.
