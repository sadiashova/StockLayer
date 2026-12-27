# Market research

Method: **desk research only**, on 27 December 2026. We read the brief and public web pages. We did not do
interviews or a survey. Statements marked **(assumption)** are our own opinion and are not proven.

`[TEAM TO FILL IN: add notes here if a team member talks to a real shop or wholesaler. Otherwise delete this line.]`

## 1. The problem

The brief names the customers: retailers, distributors, wholesalers and businesses with several warehouses.
They need to know what is in stock, buy and deliver on time, control expired and damaged goods, and see their profit.

| Problem | What it causes | Our answer |
|---|---|---|
| Two people sell the same last units | An order that cannot be delivered | Reservation with row locks |
| Stock in the book differs from the shelf | Wrong buying decisions | Stock count with approval, and a full ledger |
| The cost of goods changes with every purchase | Profit is guessed | FIFO layers and weighted average side by side |
| Goods expire or stay unsold | Money is lost | Expiry block, near-expiry, aging and dead-stock reports |
| Nobody knows who changed what | No trust in the numbers | Roles, approvals and an audit log |

## 2. Target market: Bangladesh

The Economic Census 2024 of the Bangladesh Bureau of Statistics, as reported in the press:

| Fact | Value | Source |
|---|---|---|
| Economic units | 11,702,792 (2013: 7,818,565) | [1] |
| Share of wholesale and retail trade | 40.19% | [2] |
| The same, with repair of vehicles and motorcycles | 41.82% | [1] |
| Micro units / cottage units | 56.67% / 38.74% | [1], [2] |
| Small units | 4.21% | [2] |
| Medium and large units | under 0.4% | [2] |

What we conclude:

- Trade is the largest group, so it is a sensible first market.
- Most units are cottage or micro. Many of them have one shop and few products, and probably do not need this
  product **(assumption)**. Our first customers are small and medium traders with **two or more storage places
  and several employees (assumption)**.
- We did not find a public number for businesses with two or more warehouses, so we give no market size in money.

## 3. Existing products

Only facts read on the makers' own pages on 27 December 2026. Prices can change.

| Product | Read on the page | Limits of the plans |
|---|---|---|
| Zoho Inventory [3] | Batch and serial tracking, reorder levels, transfer orders | Free: 50 orders a month, 1 user, 2 locations. Standard $39, Professional $99, Premium $159, Enterprise $299 a month, billed monthly, with 2 to 10 locations |
| inFlow [4] | Lots, expiry dates and serial numbers, partly as paid add-ons | Lite $99 (1 location, 2 members), Core $299 (5 locations, 5 members), Pro $499, Max $699 a month, billed yearly |
| Odoo Inventory [5] | Costing by standard cost, average cost or FIFO | Not checked |
| PrismERP (Bangladesh) [6] | Reorder points, batch and expiry, rack control, stock valuation | No price on the page; a demo is offered |

Local shop (POS) programs also exist. We did not compare them, because we could not read reliable feature pages.

## 4. Our position

StockLayer does not have more features than these products. Its focus is narrower **(our choice)**:

1. **Correct under pressure.** Two users at the same moment cannot oversell, double-receive or overpay. Tests prove it.
2. **Cost that can be explained.** FIFO and weighted average are shown side by side, and each sale shows its cost.
3. **Control for a small team.** Eight ready roles, no self-approval, and an audit log also for failed actions.
4. **Made for local use.** BDT, Asia/Dhaka and DD/MM/YYYY are the defaults.

| Strengths | Weaknesses |
|---|---|
| Correct stock and cost, tenant isolation, tests | No barcode, mobile app, bins or accounting; not deployed |
| **Opportunities** | **Risks** |
| Trade is the largest group of businesses | Strong existing products; users may prefer paper or a spreadsheet **(assumption)** |

## 5. Price

Our plans (Starter ৳1,000, Growth ৳3,000, Business ৳8,000 a month) are **demo values** chosen by the team
(`packages/shared/src/plans.ts`). They are not tested with customers.

## 6. Open questions for real users

1. How many storage places do they have, and who may move goods between them?
2. How do they calculate profit today?
3. How often do they count stock, and who approves a difference?
4. What would they pay per month?

## Sources

1. UNB, 7 April 2026: <https://unb.com.bd/category/Bangladesh/economic-census-2024-report-released-economic-units-grew-nearly-50-in-a-decade/183102>
2. The Financial Express, 8 April 2026: <https://thefinancialexpress.com.bd/economy/bangladesh/services-dominate-manufacturing-declines-as-economic-units-jump>
3. Zoho Inventory plan comparison: <https://www.zoho.com/inventory/pricing-comparison/>
4. inFlow pricing: <https://www.inflowinventory.com/software-pricing-inflow>
5. Odoo 19 valuation cheat sheet: <https://www.odoo.com/documentation/19.0/applications/inventory_and_mrp/inventory/inventory_valuation/cheat_sheet.html>
6. PrismERP modules: <https://www.prismerp.net/pricing/modules/>
