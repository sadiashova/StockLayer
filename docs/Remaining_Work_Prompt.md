# StockLayer: finish the remaining work of all three members

The three members' work is joined on `integration/full-project`. Now finish what is still open in `docs/REMAINING_WORK.md`.

Before you start, compare this file with `docs/REMAINING_WORK.md`. If that file lists an MVP item that is missing here, do it too.

Read first: `docs/Group_Project_Assessment.pdf` (the brief wins if anything conflicts), `docs/REMAINING_WORK.md`, `docs/PROGRESS.md`, `docs/DECISIONS.md`, `docs/INTEGRATION_CHANGES.md`, `docs/FOR_TEAMMATES.md`.

Do not redo or rewrite finished work. Talk to me in very easy Bangla and English mixed. Write code and documents in English. Work through all parts without waiting for me, except where this file says to ask.

## Safety limits

- Work only inside this project folder, on a new branch `finish/remaining-work` made from `integration/full-project`. Fetch first and tell me if a teammate has pushed newer work, so we do not build the same thing twice.
- Do not send real emails, create online accounts or deploy. I do those myself.
- Local commits only. Never push, force, reset, clean or rewrite history.
- Never print or commit `.env`. Only `stocklayer_test` may be wiped; change `stocklayer` only with normal migrations and the seed.
- Never delete, skip or weaken a test to make it pass. Report only results you really ran.
- Commit with my own Git name. Never put a teammate's name on a commit.

## Existing rules to keep

- Organization only from the login session, `TenantPrismaService`, a permission on every endpoint, audit logging.
- Lock the document first, then the products. Remaining cost layers must equal available + reserved stock.
- Use the shared UI components, with loading, empty, error and confirmation states, dark mode and phone layout.

## Part A: Member 1 (platform, login, security)

1. **Email check:** email verification, password reset and invitations must work in both modes: console (no `SMTP_HOST`) and SMTP. Prove it with a fake transport. Add a small command, `npm run mail:test -- <address>`, that I can run myself to see whether my SMTP settings work. It must never print the password.
2. **Request limiter:** a general limit on registration and other public endpoints, with a clear message and a test.
3. **Large stock adjustments:** above a limit, ask for approval through the existing approval service. A user cannot approve their own request. Record the chosen limit in `docs/DECISIONS.md`.
4. **Export:** CSV export for the main reports, with the timestamp and filters in the file. Protect against spreadsheet formula injection.
5. **Git name:** check `git config user.name`. If it still says "StockLayer Member 1", ask me for my name and GitHub email. Do not change old commits.

Branding, custom roles and widget customization keep their existing written plans. Do not add Google sign-in unless I ask for it.

## Part B: Member 2 (inventory, warehouse, sales)

1. **SKU auto-generation:** a readable, unique SKU per organization when the field is empty. The user can still type one. Safe when two products are created at once.
2. **Reports:** inventory summary, sales, and expiry (including a near-expiry list), with date and warehouse filters where they make sense.
3. **Unit tests:** stock reservation, order fulfilment, expiry rules, and transaction rollback. Raise the low coverage of the warehouse code.
4. **Units of measurement:** conversion rules such as carton, box and piece. Stock is always saved in the base unit.
5. **In transit:** show goods on the way between warehouses as their own quantity.

## Part C: Member 3 (procurement, finance, analysis)

1. **GRN planner unit tests:** partial, complete, over-receipt, zero, unknown product.
2. **Reorder per warehouse:** minimum and maximum per product and warehouse (the `ReorderRule` table exists), with a screen to set them. Fall back to the product's own limits when there is no rule. Do not subtract reserved stock twice.
3. **Stock analysis:** fast and slow moving, dead stock, aging buckets, overstock and stockout risk. Write every formula and limit in `docs/DECISIONS.md` as our assumption.
4. **Supplier payments:** record payments, payment history, and what is still owed per supplier, based on goods received. A payment may not be more than what is owed. Test two payments at the same time.
5. **Purchase returns:** send goods back to the supplier; reduces stock, cost layers and the amount owed in one transaction.
6. **Reports:** purchase, supplier, financial, low stock, aging, dead stock and profitability.

Supplier comparison, RFQ, bins, serial numbers, barcode/QR, images, variants, CSV import and demand forecast: write a short implementation plan for each. Do not build them.

## Part D: Submission folders

Use exactly the contents the brief asks for in each folder.

- **01 Product strategy, 02 Requirements:** base them on the brief and on what the project really does. Every requirement needs an ID that links to a feature and a test.
- **05 Project management:** WBS, plan, risks and change log. Take dates and work only from the real Git history and our documents.
- **08 Reports, 10 Presentation:** report samples from the demo data, a slide outline and a demo script that shows all three parts.
- Complete any other gap in folders 03, 04, 06, 07 and 09.

**Do not invent facts.** No made-up meetings, interviews, survey answers, market numbers or sources. Where only we know the answer (meeting minutes, who attended, human verification, individual contributions), leave a clearly marked `[TEAM TO FILL IN]` and list all of them for me at the end. Label personas and assumptions as assumptions.

## After each part

Run typecheck, lint, unit, API e2e and browser tests, commit, and update `docs/PROGRESS.md` and `docs/VIVA_NOTES.md` (easy explanation and viva questions for each new feature, under the member who will present it). At the end, also run coverage and a production build, and update `docs/REMAINING_WORK.md`, the ER diagram, API reference, test report and README.

## Final report

1. What is finished, and what is still open against the brief's acceptance checklist
2. Real test numbers
3. A 10-step browser check of the new features with demo accounts
4. The full list of `[TEAM TO FILL IN]` places
5. What each member must study for the viva
6. What I must do: check, push, pull request, email setup, deployment

If you stop early, write in `docs/PROGRESS.md` what is finished and what comes next. When I write "continue", read it, check `git status`, and carry on from there.

Start now with Part A.
