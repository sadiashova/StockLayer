# Demo script (about 10 minutes)

Password of all demo accounts: `Demo@StockLayer1`. All emails end with `@dhakatraders.test`, if nothing else is written.

## Before the demo

1. `npm run db:deploy`, `npm run db:seed`, `npm run dev`. Open <http://localhost:3000>.
2. Open two browser windows: a normal one and a private one, so that two people are logged in.
3. Practise once. The practice changes the demo data, so the numbers below can be different afterwards. Say what you
   see, not what is written here.
4. The amounts below are from fresh demo data. Demo orders that were made before 27 December 2026 have no tax, so in an older
   database the supplier debts are lower.

## Part 1: platform (Member 1, 3 minutes)

| Step | Do | Show and say |
|---|---|---|
| 1 | Log in as `admin@rajshahimart.test`. Users → invite a fourth user | "Starter allows 3 users." The plan limit is checked on the server |
| 2 | Log in as `sales@`. Look at the menu, then open `/users` in the address bar | The menu item is missing **and** the page is refused |
| 3 | Log in as `warehouse@`. Stock → adjust: add 150 sugar in Mirpur with a reason | "Large change: sent for approval." Stock does not change yet |
| 4 | Second window: `inventory@` → Approvals → approve | Now stock changes. The requester could not do this |

## Part 2: inventory and sales (Member 2, 3 minutes)

| Step | Do | Show and say |
|---|---|---|
| 5 | `sales@` → Sales: order 60 rice from Tejgaon | "Only 50 … can be reserved, 60 ordered." Tick "Allow backorder" and create it again: 50 are reserved, 10 are on backorder |
| 6 | Order 4 sugar from Tejgaon at ৳150 and dispatch it (Fulfill) | Subtotal ৳600, tax 15% ৳90, total ৳690. Reserved, then sent. Stock goes down, the oldest layer is used |
| 7 | `warehouse@` → Transfers: ask for 5 oil from Tejgaon to Mirpur. `inventory@` approves. Dispatch | The goods are "in transit" and in no warehouse |
| 8 | Inventory → Reports → Expiry | Milk with batch and date |

## Part 3: purchasing and finance (Member 3, 4 minutes)

| Step | Do | Show and say |
|---|---|---|
| 9 | `procurement@` → Reorder | Suggested order = maximum − (available + in transit + ordered). "Create PO" fills in the form. After step 5 no rice is available, so 300 bags are suggested |
| 10 | Purchase orders → the milk order → receive 10 cartons with a batch number and an expiry date | 40 of 60 becomes 50 of 60. The order stays partial, stock and debt go up |
| 11 | `finance@` → Valuation & profit | FIFO ৳16,000 and average ৳16,500 for the same 150 bags. Tax is not in cost or profit |
| 12 | Supplier payments: try to pay more than what is owed, then a correct amount | Fresh Dairy: ৳5,175 owed, with tax. The first is refused, the second lowers the debt |
| 13 | Reports → Dead stock, then Financial summary → Export CSV | Vermicelli: 120 days without a sale. The file has the time and the filters |
| 14 | `auditor@` → Audit log, Result "Failed" | Everything we did today is here, also the refused actions |
| 15 | `owner@` → Dashboard: change the period from 30 days to today | Sales, profit and activity follow the period. Stock is marked "As of now" |

## Plan B

- **The internet fails:** nothing changes, everything runs on the own computer.
- **The application fails:** show `npm run test:browser`; it opens the same flows on a separate test database.
- **A number is different:** open the stock history of the product and follow the movements. This is a good demo too.
- `[TEAM TO FILL IN: optional: record a video of the demo and put the link here]`
