# Optional features: implementation plan (not built)

Status: **only planned**. These items are optional in Member 1's task list. Nothing below exists in the code yet.
Each plan names the files to change, the steps, the security points and how to test it.

## 1. Organization branding (logo and brand colour)

- Data: `OrganizationSettings.logoUrl` and `brandColor` already exist in the schema (unused).
- API: extend `updateOrganizationSchema` with `brandColor` (`/^#[0-9a-f]{6}$/i`) and a logo upload endpoint
  `POST /organization/logo` (`org.settings.update`): accept PNG/JPEG/SVG-free images up to 200 KB, check the
  magic bytes (not only the extension), store under `uploads/<organizationId>/logo.<ext>` with a random name.
- Web: settings page section "Branding" with colour picker and file input; the app shell reads `brandColor`
  and sets `--primary` for that organization only, after checking contrast against `--surface` (WCAG AA 4.5:1);
  if contrast fails, keep the default colour and show a warning.
- Security: no SVG (script risk); files served with `Content-Type` from the stored type and
  `X-Content-Type-Options: nosniff`; one organization can never read another's path (id from the session).
- Tests: schema validation (bad colour), upload type/size limits, contrast fallback unit test, cross-tenant 404.

## 2. Custom roles

- Data: `Role.isSystem` already separates templates from custom roles.
- API: `POST /roles`, `PATCH /roles/:id`, `DELETE /roles/:id` with a new permission `roles.manage` (Owner, Admin).
  Rules: a custom role's permissions must be a subset of the creator's permissions and its rank must be lower
  than the creator's rank (reuse `canAssignRole`); system roles cannot be edited or deleted; a role in use
  cannot be deleted (409, "move its users first"); all changes audited.
- Web: roles page gets "New role" with a permission checklist grouped by area; matrix shows custom roles too.
- Tests: rank/permission subset rules, system role protection, delete-in-use, cross-tenant.

## 3. Dashboard widget customisation

- Data: new table `DashboardPreference (id, organizationId, userId, layout Json, updatedAt)` registered in
  `TENANT_MODELS`.
- API: `GET/PUT /dashboard/preferences` (`dashboard.read`), validated against the widget ids in the registry.
- Web: "Customise" mode on the dashboard: show/hide widgets and move them up/down with buttons (keyboard
  accessible; no drag-only interaction). Permission filtering still applies after the user's choice.
- Tests: unknown widget ids rejected, user A cannot read user B's preferences, hidden widget stays hidden.

## 4. CSV / PDF export

- CSV first (audit log, users, user activity report): `GET /audit-logs/export.csv` etc. with the same filters
  and permission as the list endpoint, streamed in pages of 500 rows, a hard cap (e.g. 50,000 rows), and the
  export itself written to the audit log.
- Security: escape cells that start with `=`, `+`, `-`, `@` (CSV formula injection); filename without user input.
- PDF: render the same report data with a server-side library (e.g. `pdfkit`) only after CSV is done; reports
  include organization name, filters and the generated time in Asia/Dhaka.
- Web: "Export CSV" button in the DataTable toolbar using `apiUrl()` from `lib/api.ts`.
- Tests: filters respected, formula escaping, permission denied, tenant isolation, row cap.
