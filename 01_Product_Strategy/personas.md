# Personas and user journeys

**These personas are assumptions.** The team made them from the roles in the brief. They are not real people and
not the result of interviews. The names fit the demo organization "Dhaka Traders Ltd".

`[TEAM TO FILL IN: only if you talk to real users: what they confirmed or changed]`

## 1. Personas

| | Rahim, owner | Karim, inventory manager | Warehouse manager | Procurement officer | Finance officer |
|---|---|---|---|---|---|
| Demo account | `owner@` | `inventory@` | `warehouse@` | `procurement@` | `finance@` |
| Goal | See profit and stay in control | Correct stock in all warehouses | Send and receive without mistakes | Buy in time, at a known cost | Correct cost, no double payment |
| Worry | Loss that nobody explains | Selling the same goods twice | Missing goods after a transfer | Running out, or buying too much | Paying a supplier too much |
| Uses most | Dashboard, reports, subscription | Products, stock, approvals | Transfers, counts | Reorder page, purchase orders | Payments, valuation, profit |
| Device | Phone and laptop | Laptop | Phone | Laptop | Laptop |

Other roles: organization admin, sales manager, viewer/auditor, and the platform's Super Admin.
The exact rights of each role are on the page "Roles & permissions" and in `04_Architecture/security-design.md`.

## 2. Journeys (as the application works today)

### J1. The owner starts
Registers in 3 steps → sees "Getting started" on the dashboard → adds a warehouse and products → invites the team
→ is reminded 3 days before the trial ends → pays (demo).
*Difficult moment:* an empty system. *Our help:* empty states that say what to do next.

### J2. The purchasing officer refills stock
Opens Reorder → sees which product is low and in which warehouse → "Create PO" fills in product, amount and
warehouse → issues the order → receives a part → the rest stays open.
*Difficult moment:* a delivery that is not complete. *Our help:* the order shows what is still missing.

### J3. The warehouse manager moves goods
Requests a transfer → another manager approves → goods are sent and shown "in transit" → fewer units arrive →
the transfer is closed short with a note.
*Difficult moment:* missing units. *Our help:* the difference stays visible for each product.

### J4. The finance officer closes the month
Opens the financial summary → compares FIFO and weighted average → checks what is owed → records a payment → if it
was wrong, voids it with a reason → downloads the CSV.
*Difficult moment:* a colleague pays the same supplier at the same time. *Our help:* the second payment is checked again.

### J5. The auditor looks for a change
Opens the audit log → filters by action, person or date → sees also refused actions → downloads the list.
