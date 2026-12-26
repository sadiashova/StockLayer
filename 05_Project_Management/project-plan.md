# Project plan

## 1. Work breakdown structure (WBS)

| No. | Work package | Owner of the area | Status |
|---|---|---|---|
| 1 | **Platform and security** | Member 1 | |
| 1.1 | Project setup, database, demo data | | Done |
| 1.2 | Registration, login, sessions | | Done |
| 1.3 | Tenant isolation, roles, users | | Done |
| 1.4 | Audit log, plans and limits | | Done |
| 1.5 | Shared design, dashboard | | Done |
| 1.6 | Subscription, approvals, admin console, account security | | Done |
| 1.7 | Email, request limits, CSV export | | Done |
| 2 | **Inventory, warehouse, sales** | Member 2 | |
| 2.1 | Products, stock ledger, warehouses | | Done |
| 2.2 | Transfers, sales orders, returns, stock counts | | Done |
| 2.3 | SKU, units, goods in transit, reports | | Done |
| 3 | **Purchasing, finance, intelligence** | Member 3 | |
| 3.1 | Suppliers, purchase orders, goods receipts | | Done |
| 3.2 | FIFO, weighted average, profit | | Done |
| 3.3 | Reorder, stock analysis | | Done |
| 3.4 | Payments, purchase returns, reports | | Done |
| 4 | **Integration** of the three parts | Member 1 | Done |
| 5 | **Tests and quality report** | All, collected by Member 2 | Done; human sign-off open |
| 6 | **Documents and presentation** | All | Texts done; `[TEAM TO FILL IN]` places open |
| 7 | **Hand-in:** push, pull request, board, deployment | Team | Open |

"Owner of the area" follows `docs/Task_Distribution.pdf`. Who made which commit is in [task-ownership.md](task-ownership.md).

## 2. Gantt chart (from the Git history)

The bars show the days of the commits, not hours of work.

```mermaid
gantt
  title StockLayer, December 2026
  dateFormat YYYY-MM-DD
  axisFormat %d %b
  section Platform
  Setup, login, tenants, audit, UI, tests, documents :done, 2026-12-25, 1d
  Email sending                                      :done, 2026-12-26, 1d
  Request limits, approvals, export                  :done, 2026-12-27, 1d
  section Inventory and sales
  Products, warehouses, orders, pages                :done, 2026-12-25, 1d
  SKU, units, in transit, reports                    :done, 2026-12-27, 1d
  section Purchasing and finance
  Costing, orders, receipts                          :done, 2026-12-25, 1d
  Transactions and input checks                      :done, 2026-12-26, 1d
  Payments, returns, analysis, reports               :done, 2026-12-27, 1d
  section Together
  Integration on one ledger                          :done, 2026-12-26, 1d
  Submission folders                                 :done, 2026-12-27, 1d
```

`[TEAM TO FILL IN: work before 25 December that is not in Git (reading the brief, splitting tasks), and the hand-in date]`

## 3. Milestones

| Milestone | Date | Evidence |
|---|---|---|
| Project set up | 25 Dec 2026 | `1912e61` |
| Platform part complete, with documents | 25 Dec 2026 | `d413668` |
| Inventory part ready to join | 25 Dec 2026 | `be98541` |
| Procurement part ready to join | 26 Dec 2026 | `153e147` |
| All parts work together | 26 Dec 2026 | `c604d73`, `d0079c9` |
| Remaining features | 27 Dec 2026 | `674c334`, `aa62e8f` and the commit after it |
| Hand-in | `[TEAM TO FILL IN: date]` | |

## 4. Dependencies

```mermaid
flowchart LR
  setup[Setup] --> auth[Login and sessions] --> tenant[Tenant isolation and roles]
  tenant --> inv[Stock ledger] & proc[Purchase orders]
  inv --> grn[Goods receipt adds stock]
  proc --> grn --> layers[Cost layers] --> profit[FIFO, average cost, profit]
  inv --> sales[Reservation and dispatch] --> profit
  profit --> reports[Reports and analysis]
  layers --> debt[Payments and purchase returns]
  tenant --> approvals[Approvals] --> large[Approval of large stock changes]
```

The most important dependency was the goods receipt: it needs Member 2's ledger and Member 3's purchase order. It was
missing until the integration (defect I-12).

## 5. Resource plan

| Resource | Use |
|---|---|
| 3 team members | See [task-ownership.md](task-ownership.md); each has several roles, as the brief allows |
| AI assistant (Claude Code) | Code, tests and documents under the user's instructions; see `09_AI_Usage/` |
| Tools | GitHub, VS Code, Node.js, PostgreSQL on the own computer. No paid server is used |
| Working hours per person | `[TEAM TO FILL IN]` |
