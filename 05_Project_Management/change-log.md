# Change log

Changes compared with the first plan. Full reasons: `docs/DECISIONS.md`.

| ID | Date | Change | Reason | Effect |
|---|---|---|---|---|
| CH-01 | 25 Dec | Vitest instead of Jest, Prisma 7 | They fit NestJS 12 (D2, D3) | None on the scope |
| CH-02 | 25 Dec | Sessions in the database instead of JWT | A suspended user must be out at once (D17) | One query per request |
| CH-03 | 25 Dec | Branding, own roles, widget choice only as a plan | Security first (D62) | Less work now |
| CH-04 | 26 Dec | One ledger for stock and cost | A goods receipt did not add stock (I-12) | Services of Members 2 and 3 were changed inside, pages and routes kept |
| CH-05 | 26 Dec | No self-approval for transfers and counts | Control (D74) | Two people are needed |
| CH-06 | 26 Dec | Backorder rule | The brief asks for a written rule (D72) | New action "Allocate" |
| CH-07 | 26 Dec | Real email is optional | Works without an email account (D66) | `.env` has optional values |
| CH-08 | 27 Dec | Large stock changes need approval | Open point of the integration (D83) | New approval type |
| CH-09 | 27 Dec | Limits per warehouse | The brief asks for product **and** warehouse (D91) | New screen |
| CH-10 | 27 Dec | Payments and purchase returns are built, not only planned | Decision of the user for the remaining work (D93, D94) | Three new tables |
| CH-11 | 27 Dec | Purchase returns change the average cost | The purchase itself is undone (D94) | Transfers and customer returns still do not |
| CH-12 | 27 Dec | Tax on sales and purchase orders | The setting was saved but not used (D95) | Supplier debts are with tax; costs and profit stay without tax |
| CH-13 | 27 Dec | Period filter on the dashboard | Listed in the requirements, was missing (D96) | Stock numbers stay "as of now" |
