# StockLayer: last gaps and submission

Parts A to D of `docs/Remaining_Work_Prompt.md` are finished on the branch `finish/remaining-work`. Now close the last gaps and get the project ready to submit. Do not redo or rewrite finished work.

Read first: `docs/Group_Project_Assessment.pdf` (the brief wins if anything conflicts), `docs/REMAINING_WORK.md`, `docs/PROGRESS.md`, `docs/DECISIONS.md`.

Talk to me in very easy Bangla and English mixed. Write code and documents in English. Do Parts 1 to 3 without waiting for me, then stop. Do Part 4 only after I write "answers ready".

## Safety limits

- Work only inside this project folder, on `finish/remaining-work`. Local commits only, with my own Git name.
- Never push, force, reset, clean or rewrite history. Never open, print or commit `.env`.
- Do not send real emails, create accounts or deploy.
- Only `stocklayer_test` may be wiped. Change `stocklayer` only with normal migrations and the seed.
- Never delete, skip or weaken a test to make it pass. Report only results you really ran.
- **Never invent facts:** no made-up meetings, names, dates, hours, approvals, user feedback or test checks.

## Part 1: Two small gaps in the app

1. **Dashboard date filter:** today, last 7 days, last 30 days, this month and custom range. Apply it only to widgets that depend on time (such as sales, profit and activity). Current stock and current value stay "as of now" and say so. Use the organization's timezone.
2. **Tax on orders:** use the organization's saved tax setting on sales orders and purchase orders.
   - Prices are without tax. Show subtotal, tax and total.
   - Save the tax rate and amount on the order when it is created, so a later change of the setting does not change old orders.
   - Tax is not revenue and not product cost: profit, COGS, FIFO and WAC must stay the same. The brief's example must still give ৳16,000 and ৳16,500.
   - Supplier payments and the amount owed include the tax for the goods received; purchase returns reduce it in proportion.
   - Existing orders keep zero tax. Record the rules in `docs/DECISIONS.md` as our assumption, not as tax advice.
3. Add unit, API and browser tests for both.

The other planned features (barcode, images, variants, serial numbers, bins, CSV import, PDF export, RFQ, supplier score, demand forecast, branding, custom roles, widget choice) stay as written plans. Do not build them.

## Part 2: Submission material

1. **Slides:** make a real `10_Final_Presentation/StockLayer.pptx` from `slide-outline.md`. Use real screenshots of the running app with demo data (test database), the architecture diagram and the real test numbers. Little text per slide. Add speaker notes in easy Bangla and English mixed, and mark which member speaks on each slide. Open the slides as images and check that nothing overlaps or is cut off.
2. **Bug board:** write `07_Testing_QA/bug-board-import.csv` with every defect (title, description, severity, status), and simple steps for creating a GitHub Projects board from it by hand.
3. **Demo script:** check every step of `demo-script.md` in the running app and fix what is out of date.
4. **Pull request text:** save a title and description in `docs/PULL_REQUEST.md`.
5. **Clean install test:** clone the local repository into a temporary folder, follow only the README (install, migrate, seed, build) with the test database, and fix the README where a step is missing. Delete only that temporary folder afterwards.

## Part 3: Questions for the team

Find every `[TEAM TO FILL IN]` in the repository. Write one file, `docs/TEAM_ANSWERS.md`, that asks for all of them:

- Group the questions by Member 1, Member 2, Member 3 and "whole team".
- One short, easy question each, in Bangla and English mixed, with an empty `Answer:` line, an example of the **format** only, and the file where the answer will go.
- Say for each question what happens if we have no answer (for example: delete the line).
- For "Human verification", make a checklist of things a person can really check in the browser. Leave name, date and result empty.

Then run typecheck, lint, unit, API e2e and browser tests, coverage and a production build. Update `docs/PROGRESS.md`, `docs/VIVA_NOTES.md`, `docs/REMAINING_WORK.md`, the API reference, ER diagram, test report and README. Commit, and stop with this report:

1. What is done, and real test numbers
2. How to see the new things in the browser, step by step
3. What the team must answer in `docs/TEAM_ANSWERS.md`
4. What I must do myself

## Part 4: Only after I write "answers ready"

1. Read `docs/TEAM_ANSWERS.md` and put each answer in its file, in our words. Correct only spelling and grammar.
2. Where the answer is empty, do not guess. Remove optional lines, and list the required ones that are still missing.
3. Search for leftover `[TEAM TO FILL IN]`, broken links, wrong test numbers and secrets in the files that Git tracks.
4. Check the brief's acceptance checklist and submission folders 01 to 10 one last time, commit, and tell me: ready to submit, or exactly what is missing.

If you stop early, write in `docs/PROGRESS.md` what is finished and what comes next. When I write "continue", read it, check `git status`, and carry on from there.

Start now with Part 1.
