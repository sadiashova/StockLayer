# Sitemap and information architecture

Three areas, each with its own layout. Menu items appear only when the user has the permission (the API checks again).

```mermaid
flowchart TD
  root["/ (redirects: login, dashboard or admin)"]
  subgraph Public["Public (auth layout)"]
    login["/login"]
    register["/register (3 steps: organization, owner, settings)"]
    forgot["/forgot-password"]
    reset["/reset-password?token="]
    verify["/verify-email?token="]
    invite["/accept-invite?token="]
  end
  subgraph Org["Organization area (AppShell)"]
    dash["/dashboard"]
    inv["/inventory (Member 2)"]
    proc["/procurement (Member 3)"]
    appr["/approvals"]
    users["/users"]
    roles["/roles"]
    audit["/audit"]
    reports["/reports"]
    sub["/subscription"]
    settings["/settings"]
    acct["/account"]
  end
  subgraph Admin["Platform admin area (Super Admin only)"]
    admin["/admin"]
    adminacct["/admin/account"]
  end
  root --> login
  root --> dash
  root --> admin
  login --> forgot --> reset
  login --> register --> dash
  invite --> dash
```

## Navigation and permissions

| Menu item | Route | Shown when the user has | Main content |
|---|---|---|---|
| Dashboard | `/dashboard` | `dashboard.read` | Stat tiles, getting started, recent activity, widget slots |
| Inventory | `/inventory` | `inventory.read` | Products, warehouses, stock, transfers, sales, returns, stock counts, reports |
| Procurement & finance | `/procurement` | `procurement.read` or `finance.read` | Purchase orders, returns to supplier, suppliers, reorder and limits, supplier payments, valuation and profit, reports |
| Approvals | `/approvals` | `approvals.request` or `approvals.decide` | Request list, new request, approve/reject |
| Users | `/users` | `users.read` | User table, invite, role, status, failed logins |
| Roles & permissions | `/roles` | `roles.read` | Role list and permission matrix |
| Audit log | `/audit` | `audit.read` | Filterable audit table |
| Reports | `/reports` | `reports.read` | User activity, subscription usage |
| Subscription | `/subscription` | `subscription.read` | Plan, usage bars, plan comparison, demo payment/upgrade/downgrade (Owner) |
| Settings | `/settings` | `org.settings.read` | Organization profile, currency, timezone, tax |
| My account | `/account` | any logged-in user | Profile, verification, password, login history, own activity |
| Platform admin | `/admin` | Super Admin | Platform tiles, organizations (suspend/reactivate), failed logins, admin actions |

## Banners (top of every organization page)

Shown in this order when they apply: organization suspended or account deactivated (full-page message),
subscription read-only (trial ended), trial ending in ≤ 3 days, email not verified.
