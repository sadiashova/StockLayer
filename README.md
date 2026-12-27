# StockLayer

Inventory, purchasing and sales for organizations with several warehouses. Many organizations share one system; each sees
only its own data. University group project; the brief calls it "StockPilot 360".

- **Purchase to stock:** purchase order → partial goods receipt → stock and cost layer → debt to the supplier
- **Sale to profit:** order → reservation → partial delivery → cost by FIFO and weighted average → profit
- **Overview:** dashboard for a chosen period; subtotal, tax and total on every order
- **Control:** eight roles, approval by a second person, audit log, plan limits

## Start on your computer

You need Node.js 26 (or ≥ 24.15) and PostgreSQL. Details: [06_Application/README.md](06_Application/README.md).

```bash
npm install
cp .env.example .env     # Windows PowerShell: Copy-Item .env.example .env
# Open .env: write your PostgreSQL password (two places) and a SESSION_SECRET. Make the secret with:
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
npm run db:check         # creates the two databases if they are missing
npm run db:deploy
npm run db:seed
npm run dev              # http://localhost:3000
```

Demo login: `owner@dhakatraders.test`, password `Demo@StockLayer1`. More accounts are in the setup guide.

## Technology

Next.js 16, React 19 and Tailwind CSS 4 (`apps/web`) · NestJS 12 (`apps/api`) · PostgreSQL with Prisma 7 · shared types and
rules (`packages/shared`) · Vitest and Playwright.

The browser talks only to the web server, which passes `/api` on to the API. The API finds the organization from the login
session and adds it to every query. More: [04_Architecture/architecture.md](04_Architecture/architecture.md).

## Tests

`npm test` · `npm run test:e2e` · `npm run test:browser` · `npm run test:cov:all`.
Results: [07_Testing_QA/execution-report.md](07_Testing_QA/execution-report.md).

## Known limits

Not deployed. The plan payment is a demo. Not built, only planned: barcode/QR, images, variants, serial numbers, bins, CSV
import, PDF export, requisition and RFQ, supplier score, demand forecast, own roles and branding
([plans](docs/OPTIONAL_FEATURES_PLAN.md)).

## Folders

| Folder | Contents |
|---|---|
| [01_Product_Strategy](01_Product_Strategy/README.md) | Market research, BRD, PRD, personas, roadmap |
| [02_Requirements](02_Requirements/README.md) | SRS, FRS with test links, user stories, use cases |
| [03_UI_UX](03_UI_UX/README.md) | Design system, wireframes, sitemap |
| [04_Architecture](04_Architecture/README.md) | Architecture, data model, API, security |
| [05_Project_Management](05_Project_Management/README.md) | Plan, Gantt, risks, changes, ownership |
| [06_Application](06_Application/README.md) | Setup, demo accounts, deployment guide |
| [07_Testing_QA](07_Testing_QA/README.md) | Test cases, report, coverage, defects |
| [08_Reports_Analytics](08_Reports_Analytics/README.md) | Sample reports |
| [09_AI_Usage](09_AI_Usage/README.md) | How AI was used |
| [10_Final_Presentation](10_Final_Presentation/README.md) | Slides, demo script, status |
