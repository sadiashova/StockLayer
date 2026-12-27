# Software requirements specification (SRS)

## 1. Purpose and scope

StockLayer is a web application for organizations that buy, store, move and sell goods. Many organizations share one
system; each sees only its own data. The functions are listed in [FRS.md](FRS.md).

## 2. Users

| User | Rights (short) |
|---|---|
| Organization Owner | Everything in the own organization, also the subscription |
| Organization Admin | Everything except changing the subscription |
| Inventory Manager | Products, warehouses, stock, transfers; decides approvals |
| Warehouse Manager | Products, stock changes, transfers, counts |
| Procurement Officer | Suppliers, purchase orders, goods receipts, purchase returns |
| Sales Manager | Sales orders and customer returns |
| Finance Officer | Valuation, profit, payments, usage reports |
| Viewer / Auditor | Reads everything, changes nothing |
| Super Admin | Runs the platform; no access to the data inside an organization |

## 3. System environment

| Part | Technology |
|---|---|
| Web | Next.js 16, React 19, Tailwind CSS 4 |
| API | NestJS 12, REST, OpenAPI page at `/api/docs` |
| Database | PostgreSQL with Prisma 7.10 |
| Email | SMTP, optional |

Diagrams: `04_Architecture/architecture.md`. Data model: `04_Architecture/database-erd.md`.

## 4. Quality requirements

| ID | Requirement | How it is met | Test |
|---|---|---|---|
| NFR-01 | No organization can read or change another's data | One data layer adds the organization of the session to every query, and refuses without one | `tenancy.e2e-spec.ts`; "BB-13: another organization cannot read or change Dhaka data" |
| NFR-02 | Every endpoint needs an access rule | Deny by default on the server | `guards.spec.ts` |
| NFR-03 | Secrets are protected | Argon2id passwords, hashed session tokens, httpOnly cookie, CSRF token | `password-tokens.spec.ts`; `auth.spec.ts` |
| NFR-04 | Actions at the same moment keep the data correct | Row locks in one fixed order, everything in one transaction | "race: 10 parallel orders for the last unit"; "two payments at the same time" |
| NFR-05 | A failed action leaves nothing half done | Transaction rollback | "rollback on PostgreSQL" |
| NFR-06 | Every data view has loading, empty and error states; critical actions ask first | Shared components | `phase6.spec.ts` (BB-15); `users.spec.ts` |
| NFR-07 | Usable on a phone, in light and dark | Tables become cards; saved theme | Tests with `@mobile`; "every report opens, and fits a phone" |
| NFR-08 | Usable with the keyboard | Visible focus, focus returns after a dialog | "keyboard: sort a table and open/close a dialog without a mouse" |
| NFR-09 | Protection against too many requests | Limits per address on public endpoints; login limits | `platform-extra.e2e-spec.ts`; `auth.e2e-spec.ts` |
| NFR-10 | Tests cover the code: 80% statements, 70% branches; 90% for finance and security logic | Coverage run | `07_Testing_QA/execution-report.md` |

## 5. Data rules

- Quantities and costs have 4 decimals, money of a payment has 2. The database uses `Decimal`, not floating point.
- For every product and warehouse: sum of cost layers = available + reserved stock.
- Audit entries cannot be changed or deleted in the application.
- Times are stored in UTC. Date filters of reports mean whole days in Asia/Dhaka; the dashboard uses the time zone of the organization.
- Tax is rounded once per order to 2 decimals. The rate is saved with the order.

## 6. Limits of this version

- Speed under many users was **not measured**. We make no promise about response times.
- Tested in Chromium only. There was no test with a screen reader and no automatic accessibility scan.
- Request counters are kept in the memory of one API process.
- Tax: one rate per organization on sales and purchase orders. Costs, profit and reports are without tax. No tax return,
  no tax-free products (D95).
- Not built: see the rows with status "Planned" in [FRS.md](FRS.md).
