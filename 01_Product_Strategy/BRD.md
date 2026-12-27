# Business requirements document (BRD)

Based on the brief (`docs/Group_Project_Assessment.pdf`) and the task distribution (`docs/Task_Distribution.pdf`).

## 1. Vision

A secure inventory platform that helps organizations lose less stock, deliver what they promise, and buy and
price with correct numbers.

## 2. Business goals

| ID | Goal | How we measure it in the product | Requirements |
|---|---|---|---|
| BG-1 | Stock numbers can be trusted | Cost layers = available + reserved, for every product and warehouse | FR-C, FR-D |
| BG-2 | Nothing is sold twice | 10 orders at once for the last unit: exactly 1 succeeds | FR-D05 |
| BG-3 | Profit can be explained | The brief's example gives ৳16,000 (FIFO) and ৳16,500 (WAC) | FR-G |
| BG-4 | Buy the right amount in time | Every product at or below its minimum has a suggestion | FR-F |
| BG-5 | One customer never sees another's data | All tenant isolation tests pass | FR-A08, NFR-01 |
| BG-6 | Important actions are controlled | Approval by a second person, and an audit entry | FR-B07, FR-B08 |
| BG-7 | The service can be sold | Trial, plans with limits, suspension | FR-A |

## 3. Scope

- **In scope:** modules A to H and workflows 1 to 10 of the brief. The status of each feature is in [PRD.md](PRD.md).
- **Out of scope (brief, section 3):** a real payment gateway, a full accounting ledger, special scanner
  hardware, large distributed infrastructure and real-time forecasts.

## 4. Stakeholders

| Stakeholder | Interest |
|---|---|
| Organization owner | Profit, control, price of the service |
| Managers and officers (inventory, warehouse, purchasing, sales, finance) | Quick, correct daily work |
| Auditor | A complete history without edit rights |
| Platform operator (Super Admin) | Healthy organizations, no data leaks |
| Course evaluator | The evidence asked for in the brief |

## 5. Business rules

| ID | Rule | Decision |
|---|---|---|
| BR-01 | The organization comes only from the login session | D25 |
| BR-02 | Nobody approves their own request, transfer or count | D54, D74 |
| BR-03 | An order above the stock is refused, unless a backorder is allowed | D72 |
| BR-04 | Expired batches cannot be reserved or sent out | D73 |
| BR-05 | The oldest goods leave first (FIFO); the average cost changes with goods receipts and purchase returns | D70, D90, D94 |
| BR-06 | Customers can return only what was sent to them | D76 |
| BR-07 | A stock change above 100 units or ৳50,000 needs approval | D83 |
| BR-08 | Stock is always saved in the smallest unit | D87 |
| BR-09 | A payment cannot be more than what is owed; a wrong payment is voided, not deleted | D93 |
| BR-10 | Goods can go back to the supplier only from their own goods receipt | D94 |
| BR-11 | After the trial the organization is read-only until it pays | D51, D52 |
| BR-12 | A plan limit blocks new records, but never deletes data | D41, D53 |

## 6. Assumptions and limits

- Plan names, prices and limits are demo values.
- One organization uses one currency.
- Payments to suppliers are only recorded. Payment for the plan is a labelled demo.
- All limits for stock analysis are our assumptions (D92).

## 7. Approval of this document

`[TEAM TO FILL IN: who read and accepted the BRD, and when]`
