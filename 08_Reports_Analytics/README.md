# 08_Reports_Analytics

The files in `samples/` are **real exports of the application**, made on 27 December 2026 from fresh demo data of
"Dhaka Traders Ltd" (test database, account `owner@dhakatraders.test`). Nothing was changed by hand. All names are invented
demo data. The dates move with the day on which the demo data is loaded.

| Group | Files |
|---|---|
| Inventory | [summary](samples/inventory-summary.csv) · [stock balances](samples/inventory-stock-balances.csv) · [expiry](samples/inventory-expiry.csv) |
| Operations | [sales](samples/operations-sales.csv) · [purchases](samples/operations-purchases.csv) · [suppliers](samples/operations-suppliers.csv) · [low stock](samples/operations-low-stock.csv) · [stock analysis](samples/operations-stock-analysis.csv) · [aging](samples/operations-stock-aging.csv) · [dead stock](samples/operations-dead-stock.csv) |
| Finance | [financial summary](samples/finance-summary.csv) · [valuation](samples/finance-valuation.csv) · [profit](samples/finance-profit.csv) · [profitability](samples/finance-profitability.csv) · [supplier statement](samples/finance-supplier-statement.csv) |
| Platform | [user activity](samples/platform-user-activity.csv) · [subscription usage](samples/platform-subscription-usage.csv) |

How FIFO, average cost and reorder are calculated step by step: [SAMPLE_SCENARIOS.md](SAMPLE_SCENARIOS.md).

## What the samples say

| Finding | Number | File |
|---|---|---|
| Gross profit depends on the cost method | ৳15,500 (FIFO), ৳15,000 (average) on sales of ৳38,000 | profit |
| Rice sells fast and lasts about 7 more days | 7.5 bags a day, 6.7 days of cover, risk "High" | stock analysis |
| Two products are at or below the minimum | Rice: order 250 bags. Sugar: order 175 packs | low stock |
| Vermicelli does not sell | 24 packs, ৳1,080, 120 days old | dead stock |
| Milk expires soon | 40 cartons in 25 days | expiry |
| Money owed to suppliers | ৳42,480 | financial summary |

## The numbers agree

- Goods bought ৳62,480 − cost of goods sold ৳22,500 = stock value ৳39,980 (FIFO).
- Goods received ৳62,480 − paid ৳20,000 = owed ৳42,480.
- Aging, stock analysis and valuation all show ৳39,980.

## See them in the application

Menu **Reports**, **Inventory → Reports** and **Procurement & finance → Reports**. "Export CSV" makes the same file, with time and filters.
