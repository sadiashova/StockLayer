# StockPilot 360 — Member 3 WBS & Sprint Plan
**Owner:** Member 3 (Procurement, Finance & Intelligence)  
**Branch:** `shuvro3/procurement-finance`

## Work Breakdown Structure (WBS)
1. **Procurement Core (MVP)**
   - Supplier CRUD & contact profiles
   - Purchase Order (PO) creation, issuance & status tracking
   - Partial GRN receiving + CostLayer creation + Stock Ledger handoff
2. **Financial & Intelligence Engines (MVP)**
   - FIFO consumption & remaining layer calculation
   - WAC recalculation after receipt
   - Reorder suggestion (`minStock`, `maxStock`, available, reserved, pending PO)
3. **Next Priority Features**
   - COGS & gross profit per issue
   - Product/warehouse valuation & profitability reports
   - Supplier payments & payables history
   - Purchase/sales return cost impact & stock aging/dead stock analysis
4. **QA & Deliverables**
   - Unit tests (Jest/Vitest) with >=90% coverage on financial logic
   - Black box scenarios: BB-05, BB-07, BB-10
   - Folders: `01_Product_Strategy`, `05_Project_Management`, `08_Reports_Analytics`, `10_Final_Presentation`

## 5-Day Sprint Plan
- **Day 1:** Scope alignment, repo clone, branch setup, folder structure, draft schema & costing logic.
- **Day 2:** Sync with Member 1 (`tenantId`, auth, audit) & Member 2 (ledger API/events); finalize ER fields.
- **Day 3:** Implement Supplier, PO & GRN backend endpoints + DB transactions (`Decimal`).
- **Day 4:** Build FIFO/WAC/Reorder integration, UI screens & Recharts views.
- **Day 5:** Run unit/black-box tests, capture coverage evidence, fix bugs, finalize reports & demo script.

## Risk Register (Member 3)
- **Floating-point rounding bug:** Mitigated by PostgreSQL `Decimal` & explicit rounding rules.
- **Double GRN / over-receiving:** Mitigated by validating `receiveNowQty <= orderedQty - receivedQty`.
- **Ledger mismatch with Member 2:** Mitigated by contract-first payload agreement & integration tests.