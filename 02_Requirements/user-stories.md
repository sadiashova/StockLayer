# User stories and acceptance criteria

Priority: M = must, S = should. Every story below is built. "Requirement" leads to the test in [FRS.md](FRS.md).
Planned features have no story here; their plans are in `docs/OPTIONAL_FEATURES_PLAN.md`.

## Member 1: platform

**US-01 (M) Register.** As an owner I want to register my organization so that my team can start.
Requirement: FR-A01
- Given valid data, when I finish the 3 steps, then my organization exists, I am its owner and the 14-day trial starts.
- Given an organization email that is already used, then I see a clear message and nothing is created.

**US-02 (M) Work only with my own data.** As an owner I want that no other organization sees our data.
Requirement: FR-A08
- Given the ID of another organization's record, when I open or change it, then I get "not found" and nothing changes.

**US-03 (M) Give the right access.** As an admin I want to give each person a role.
Requirements: FR-B04, FR-B05
- Given a Viewer, when they try to add a user, then the server refuses it, also without the button.
- Given my own role, then I cannot give anybody a role above it.
- Given the last owner, then nobody can remove or lower this role.

**US-04 (M) Know my plan limits.** As an owner I want a clear message when my plan is full.
Requirement: FR-A06
- Given 3 of 3 users, when I invite a fourth, then I see the plan, the limit and "upgrade".
- Given 10 requests at once and 2 free places, then exactly 2 succeed.

**US-05 (S) Approve risky actions.** As a manager I want to approve large stock changes.
Requirements: FR-B07, FR-C05
- Given a change above 100 units or ৳50,000, then stock does not change until another person approves.
- Given my own request, then I cannot approve it.

**US-06 (M) See who did what.** As an auditor I want a list of important actions.
Requirement: FR-B08
- Given an action that was refused, then it is in the list with the result "failed".
- Given any user, then nobody can edit or delete an entry.

## Member 2: inventory and sales

**US-07 (M) Add products fast.** As an inventory manager I want a SKU to be made for me.
Requirements: FR-C01, FR-C02
- Given an empty SKU, when I save, then I get a readable SKU such as `GRO-MIN-0001`.
- Given two products saved at the same moment, then their SKUs are different.

**US-08 (S) Use cartons and boxes.** As a warehouse manager I want to type cartons.
Requirement: FR-C03
- Given 1 carton = 24 pcs, when I receive 2 cartons, then stock rises by 48 pcs.

**US-09 (M) Never sell the same goods twice.** As a sales manager I want goods reserved for my order.
Requirements: FR-D05, FR-D07
- Given 1 unit and 10 orders at once, then exactly 1 order gets it.
- Given too little stock, then the order is refused; with "allow backorder" the available part is reserved.

**US-10 (M) Deliver in parts.** As a sales manager I want to send what is ready.
Requirement: FR-D06
- Given an order of 150, when I send 100, then 50 stay reserved and the order stays open.

**US-11 (M) Move goods safely.** As a warehouse manager I want to transfer goods with approval.
Requirements: FR-D03, FR-D04, FR-C08
- Given my own request, then another person must approve it.
- Given goods sent but not received, then they are shown as in transit.
- Given fewer goods than sent, then I can close the transfer only with a note.

**US-12 (S) Keep expired goods away from customers.** Requirements: FR-D11, FR-F06
- Given a batch past its expiry time, then it cannot be reserved or sent.
- Given a batch that expires within 30 days, then the report shows "near expiry".

**US-13 (S) Correct the book after a count.** Requirement: FR-D09
- Given a difference, then stock changes only after another person approves the count.

**US-14 (S) Take goods back from a customer.** Requirement: FR-D08
- Given 10 units sent, then not more than 10 can come back.
- Given damaged goods, then they do not become available again.

## Member 3: purchasing and finance

**US-15 (M) Receive part of a delivery.** As a procurement officer I want to book what really arrived.
Requirement: FR-E03
- Given an order of 100, when I receive 60, then stock rises by 60 and 40 stay open.
- Given 40 open, when I enter 50, then the whole receipt is refused.

**US-16 (M) Know what to buy.** Requirements: FR-F01, FR-F02
- Given available stock at or below the minimum, then the product is listed with a suggested amount.
- Given an own limit for one warehouse, then this warehouse is compared with that limit alone.
- Given an open order or goods on the way, then the suggestion is smaller.

**US-17 (M) Understand the cost.** As a finance officer I want both cost methods.
Requirements: FR-G01, FR-G02, FR-G03
- Given 100 at ৳100 and 100 at ৳120, when 150 are sold, then FIFO cost is ৳16,000 and average cost ৳16,500.

**US-18 (S) Pay suppliers correctly.** Requirement: FR-E05
- Given ৳5,000 owed, when I enter ৳5,001, then it is refused.
- Given two payments at once, then together they are never above what is owed.
- Given a wrong payment, then I void it with a reason and it stays in the history.

**US-19 (S) Send bad goods back.** Requirement: FR-E04
- Given a goods receipt, when I send 4 units back, then stock, cost layer and debt go down together.
- Given reserved units, then they cannot be sent back.

**US-20 (S) Find money that sleeps.** Requirements: FR-F03, FR-F04, FR-F05, FR-G05
- Given a product in stock for 90 days without a sale, then it is shown as dead stock with its value.

**US-21 (S) Share the numbers.** Requirement: FR-H05
- Given a report, when I export it, then the file has the same numbers, the time and the filters.
