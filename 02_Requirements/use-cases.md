# Use cases

The ten workflows of the brief (section 7). Every step below works in the application.

```mermaid
flowchart LR
  owner([Owner]) --> UC9 & UC8
  sa([Super Admin]) --> UC10
  proc([Procurement officer]) --> UC1 & UC6
  inv([Inventory manager]) --> UC3 & UC5 & UC8
  wh([Warehouse manager]) --> UC3 & UC4 & UC5
  sales([Sales manager]) --> UC2 & UC4
  fin([Finance officer]) --> UC7
  UC1[UC-01 Purchase to stock]
  UC2[UC-02 Sale to delivery]
  UC3[UC-03 Transfer]
  UC4[UC-04 Customer return]
  UC5[UC-05 Stock count]
  UC6[UC-06 Refill stock]
  UC7[UC-07 Financial report]
  UC8[UC-08 Approval]
  UC9[UC-09 Subscription]
  UC10[UC-10 Organization life]
```

## UC-01 Purchase to stock
- **Actor:** procurement officer. **Before:** a supplier, a product and a warehouse exist.
- **Steps:** 1. Create a purchase order. 2. Issue it. 3. Enter what arrived. 4. The system adds stock, a cost layer and the
  new average cost, and the debt to the supplier.
- **Other ways:** a part arrives → the order stays "Partial". Too much, or a used receipt number → refused, nothing
  is saved. Batch or expiry date is missing → refused. Bad goods → send back from the receipt.
- **Requirements:** FR-E02 to E05, FR-G02

## UC-02 Sale to delivery
- **Actor:** sales manager. **Before:** stock is available.
- **Steps:** 1. Create an order. 2. The system reserves the units. 3. Dispatch. 4. Stock goes down; the oldest layers give the cost.
- **Other ways:** too little stock → refused, or backorder. Only a part is sent → the rest stays reserved. The batch is
  expired → dispatch is refused. Cancel → the units are free again.
- **Requirements:** FR-D05 to D07, FR-D11, FR-G03

## UC-03 Transfer
- **Actors:** warehouse manager, and a second person who approves.
- **Steps:** 1. Request. 2. Approve. 3. Dispatch: the goods are in transit. 4. Receive.
- **Other ways:** the requester approves → refused. A part arrives → the transfer stays open, or is closed short with a note.
- **Requirements:** FR-D03, FR-D04, FR-C08

## UC-04 Customer return
- **Actors:** sales manager (request), warehouse or inventory manager (inspection).
- **Steps:** 1. Choose the sales order and lines. 2. Inspect. 3. Choose restock, quarantine or damaged for each line.
- **Other ways:** more than was delivered → refused.
- **Requirements:** FR-D08, FR-G06

## UC-05 Stock count
- **Actors:** a person who counts, another who approves.
- **Steps:** 1. Enter the counted number. 2. The system shows the difference. 3. Approve. 4. Stock, layers and audit log change.
- **Other ways:** the counter approves → refused. Reject → stock does not change.
- **Requirements:** FR-D09, FR-B08

## UC-06 Refill stock
- **Actor:** procurement officer.
- **Steps:** 1. Available stock reaches the minimum. 2. The reorder page shows the product, warehouse and amount.
  3. "Create PO" opens the filled-in order form. 4. Continue with UC-01.
- **Other ways:** enough goods are already ordered → the suggestion is 0.
- **Requirements:** FR-F01, FR-F02

## UC-07 Financial report
- **Actor:** finance officer.
- **Steps:** 1. Open valuation, profit or the financial summary. 2. Choose the dates. 3. Compare FIFO and average cost. 4. Export.
- **Other ways:** no permission → the menu item is missing and the server refuses.
- **Requirements:** FR-G01 to G05, FR-H03, FR-H05

## UC-08 Approval
- **Actors:** a person who asks, and one who decides.
- **Steps:** 1. Ask for a role change or a large stock change, with a reason. 2. Another person approves or denies.
  3. When approved, the system does the action. 4. Both steps are in the audit log.
- **Other ways:** own request → refused. Two people decide at once → one decision counts. The stock is gone → the
  request stays open and shows why.
- **Requirements:** FR-B07, FR-C05

## UC-09 Subscription
- **Actor:** owner.
- **Steps:** 1. Trial. 2. Reminder 3 days before the end. 3. Demo payment. 4. Upgrade at once, or downgrade at the end of the period.
- **Other ways:** no payment → read-only. A plan is full → new records are refused. Too much data after a downgrade →
  the data stays, only new records are refused.
- **Requirements:** FR-A04 to A07

## UC-10 Organization life
- **Actors:** owner, Super Admin.
- **Steps:** 1. Register. 2. Work. 3. The Super Admin suspends with a reason; all users are out at once. 4. Reactivate.
- **Requirements:** FR-A01, FR-A09
