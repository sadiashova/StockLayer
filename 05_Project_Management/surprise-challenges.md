# Surprise business challenges (brief, section 12)

What we would show or do in each case. "Works" = it can be shown live.

| Scenario | Our answer | State |
|---|---|---|
| A supplier raises the price | Enter the new price on the receipt: a new cost layer and a new average cost appear. Compare profit under FIFO and average cost, then decide on price or supplier | Works |
| The count does not match | Stock count → difference → approval by another person → stock, layers and audit log change | Works |
| Two users reserve the last units | Exactly one succeeds. Show the test with 10 orders at once | Works |
| Expired stock is found | Reservation and dispatch are blocked. The expiry report shows amount and value. Write it off with an adjustment and a note | Works. There is no separate "disposal" document |
| The plan limit is reached | New records are refused, with the plan, the limit and "upgrade". Old data stays | Works |
| A new feature in the middle of a sprint | Write it in [change-log.md](change-log.md) with effect on scope and time, then decide | Process |
| The customer wants a partial delivery | Dispatch a part; the rest stays reserved or on backorder | Works |
| A security incident in one organization | Suspend it (all sessions end at once), read the audit log and failed logins, reset passwords, inform the customer | Works; steps in `04_Architecture/backup-recovery.md` |
| A warehouse cannot be used | Transfer the goods to another warehouse with approval; see the goods in transit; set new limits for the other warehouse | Works |
| A finance report shows a difference | Follow the order → cost layers → cost entry. FIFO and average cost may differ, layers and stock may not | Works |
