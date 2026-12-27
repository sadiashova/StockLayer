# Wireframes (low fidelity) and responsive behaviour

These wireframes describe the layouts that are built. The high-fidelity screens are the running app itself
(start it with `npm run dev`, see `06_Application/README.md`). A Figma file was not made by Member 1; if the team
adds one, put the link here.

## 1. App shell, desktop (≥ 1024px)

```
┌──────────────┬──────────────────────────────────────────────────────────┐
│ StockLayer   │ Dhaka Traders Ltd · Growth            [theme] [Log out]  │
│              ├──────────────────────────────────────────────────────────┤
│ Dashboard    │ ⚠ Your trial ends in 2 days. [Choose a plan]             │  ← banners
│ Inventory    ├──────────────────────────────────────────────────────────┤
│ Procurement  │ Page title                                [Primary btn]  │  ← PageHeader (h1)
│ Approvals    │ short description                                        │
│ Users        │ ┌──────────────────────────────────────────────────────┐ │
│ Roles        │ │ page content (cards, tables, forms)                  │ │
│ Audit log    │ └──────────────────────────────────────────────────────┘ │
│ Reports      │                                                          │
│ Subscription │                                                          │
│ Settings     │                                                          │
│ My account   │                                                          │
└──────────────┴──────────────────────────────────────────────────────────┘
```
Phone (< 1024px): the sidebar is hidden; a "Menu" button opens it as a full-height panel.

## 2. Users page (DataTable)

```
Users                                                     [+ Add user]
Manage who can use StockLayer in this organization.
┌───────────────────────────────────────────────────────────────────────┐
│ [Search name or email……]   Status [All ▾]   Role [All ▾]              │
├──────────────┬──────────────────────┬─────────┬─────────┬─────────────┤
│ Name ▲       │ Email                │ Role    │ Status  │ Actions     │  ← sort buttons, aria-sort
├──────────────┼──────────────────────┼─────────┼─────────┼─────────────┤
│ Nadia Admin  │ admin@dhakatraders…  │ Admin   │ ACTIVE  │ [Edit] […]  │
│ …            │                      │         │         │             │
├──────────────┴──────────────────────┴─────────┴─────────┴─────────────┤
│ Showing 1–8 of 8                                   [‹ Prev] [Next ›]  │
└───────────────────────────────────────────────────────────────────────┘
┌ Failed logins ───────────────────────────────────────────────────────┐
│ email · time · IP · reason                 [Unlock] (locked users)    │
└───────────────────────────────────────────────────────────────────────┘
```
Phone (< 768px): every row becomes a card (name, email, role badge, status badge, actions) and sorting moves
into a "Sort by" dropdown, so the page never scrolls sideways.

## 3. Confirm dialog (critical action, BB-15)

```
┌ Suspend Chattogram Wholesale? ────────────────────────┐
│ All its users will be logged out and blocked until    │
│ you reactivate it.                                    │
│ Reason *  [___________________________________]       │
│                              [Cancel]  [Suspend]      │  ← focus starts on Cancel / first field
└───────────────────────────────────────────────────────┘
```

## 4. Registration wizard

```
Step 1 of 3: Organization   →   Step 2: Owner account   →   Step 3: Settings
┌──────────────────────────────────────────────┐
│ Organization name *   [______________]       │
│ Organization email *  [______________]       │
│ Business type *       [Distributor ▾]        │
│                                 [Next →]     │
└──────────────────────────────────────────────┘
Header: "Start your 14-day free trial" (Growth limits). Step 2: name, email, password, confirm password.
Step 3: currency, timezone, date format, default unit (defaults BDT, Asia/Dhaka, DD/MM/YYYY) and optional VAT settings.
Focus moves to the step heading on every step change; API field errors send the user back to the right step.
```

## 5. Subscription page

```
Current plan: Growth · TRIALING · trial ends 27/12/2026
Usage   Users      ███████░░░  7 / 10
        Warehouses ░░░░░░░░░░  not counted yet (Member 2)
        Products   ░░░░░░░░░░  not counted yet (Member 2)
┌ Starter ৳1,000 ┐ ┌ Growth ৳3,000 ┐ ┌ Business ৳8,000 ┐
│ 3 / 2 / 50     │ │ 10 / 5 / 1000 │ │ 50 / 20 / 10000 │
│ [Downgrade]    │ │ (current)     │ │ [Upgrade]       │
└────────────────┘ └───────────────┘ └─────────────────┘
Demo only: no real payment is taken.            [Demo payment]
```

## 6. Dashboard

```
┌ Team members 8 ┐ ┌ User seats used 8/10 ┐ ┌ Plan status ┐ ┌ Pending approvals 1 ┐   ← real numbers
┌ Getting started ─────────────┐ ┌ Recent activity (audit.read) ────────┐
│ ✓ Organization created       │ │ 10:42 Nadia Admin  user.invite  ✓    │
│ ○ Invite your team           │ │ …                                    │
└──────────────────────────────┘ └──────────────────────────────────────┘
┌ Stock value (Sample data) ┐ ┌ Low stock (Sample data) ┐ …              ← widget slots for Members 2/3
│ bar chart [View as table] │ │ list                    │
```

## 7. Responsive rules (tested)

| Width | Layout |
|---|---|
| ≥ 1024px | Sidebar + content |
| 768–1023px | Menu button, tables as tables |
| < 768px | Menu button, tables as cards, stacked forms, full-width buttons in dialogs |

Automated checks (Playwright, Pixel 7, 412px wide): dashboard, users, approvals, subscription and admin pages have
no sideways scrolling and the menu opens (BB-14).
