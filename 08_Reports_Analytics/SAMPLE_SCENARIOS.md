# StockPilot 360 — Sample Financial & Intelligence Scenarios
**Owner:** Member 3 (Procurement, Finance & Intelligence)

## 1. FIFO (First-In, First-Out) COGS Scenario
- **Layer 1:** 100 units @ ৳100 (received `2026-01-01`)
- **Layer 2:** 100 units @ ৳120 (received `2026-01-05`)
- **Issue / Sales Request:** 150 units

| Step | Layer Used | Qty Consumed | Unit Cost | Line COGS | Remaining Layer Qty |
| :--- | :--- | :---: | :---: | :---: | :---: |
| 1 | Layer 1 | 100 | ৳100 | ৳10,000 | 0 |
| 2 | Layer 2 | 50 | ৳120 | ৳6,000 | 50 |
| **Total** | — | **150** | — | **৳16,000** | **50 (Layer 2)** |

- **Shortage:** 0 units

## 2. WAC (Weighted Average Cost) After Receipt
- **Before Receipt:** 100 units @ ৳100 (`Total = ৳10,000`)
- **New GRN Receipt:** 100 units @ ৳120 (`Total = ৳12,000`)
- **Formula:** `(100 * 100 + 100 * 120) / (100 + 100)`

| Metric | Value |
| :--- | :---: |
| New Total Quantity | 200 units |
| New Inventory Value | ৳22,000 |
| New Weighted Average Cost | **৳110 / unit** |

## 3. Reorder Intelligence Calculation
- **Formula:** `max(0, maxStock - (availableStock - reservedStock + pendingPoQty))`

| Scenario | maxStock | availableStock | reservedStock | pendingPoQty | Effective Stock | Suggested Reorder |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| Normal Low Stock | 500 | 120 | 20 | 50 | 150 | **350** |
| Covered by Stock/PO | 200 | 220 | 0 | 0 | 220 | **0** |

## 4. Production Note (DB & Precision)
- Draft unit tests use JS `number` for fast logic verification.
- Real persistence must use PostgreSQL `Decimal` / Prisma `Decimal` and explicit rounding rules to prevent floating-point drift.

> Note (27 December 2026): in the application "available" already excludes reserved units, and goods in transit count as
> coming. So the formula there is `max(0, maximum − (available + in transit + open purchase orders))` (decision D91). The table in
> section 3 starts from a stock number that still includes the reserved units; the result is the same.
