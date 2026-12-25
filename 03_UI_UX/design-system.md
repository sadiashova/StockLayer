# StockLayer design system (shared UI, Member 1)

Code: `apps/web/src/app/globals.css` (tokens), `apps/web/src/components/ui/*` (components).
Stack: Next.js 16, React 19, Tailwind CSS v4. Every screen of all three members uses these parts.

## 1. Principles

1. **Clear before pretty**: one primary action per screen, plain words, errors that say what to do next.
2. **Accessible by default**: WCAG 2.2 AA contrast, keyboard use everywhere, visible focus, labels on every field.
3. **Honest data**: sample numbers carry a "Sample data" badge; demo actions say "Demo".
4. **Same pattern everywhere**: lists use DataTable, risky actions use ConfirmDialog, every request has
   loading, empty and error states.

## 2. Colour tokens (light and dark)

Components use tokens, never raw colours. Dark mode has its own values (chosen, not inverted). The theme follows
the system setting and can be switched with the theme toggle.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#f5f7fa` | `#0b1120` | Page background |
| `--surface` | `#ffffff` | `#111a2e` | Cards, tables, dialogs |
| `--surface-2` | `#eef1f5` | `#18233b` | Table header, hover |
| `--border` | `#d5dbe3` | `#2b3a57` | Lines and field borders |
| `--text` | `#111827` | `#e5e9f0` | Main text |
| `--muted` | `#4b5563` | `#a3adbf` | Secondary text, hints |
| `--primary` / `--primary-fg` | `#1d4ed8` / `#ffffff` | `#7aa7ff` / `#0b1120` | Primary buttons, links |
| `--danger` / `--danger-bg` | `#b42318` / `#fef3f2` | `#ff9b91` / `#3a1513` | Errors, destructive actions |
| `--success` / `--success-bg` | `#067647` / `#ecfdf3` | `#6ce0a6` / `#0f2e22` | Success messages, ACTIVE |
| `--warning` / `--warning-bg` | `#93370d` / `#fffaeb` | `#ffc078` / `#36230d` | Trial ending, read-only, limits |
| `--focus` | `#2563eb` | `#9cc0ff` | 2px focus ring |

Measured contrast (WCAG formula, computed from the token values):

| Pair | Light | Dark |
|---|---|---|
| text on surface | 17.74:1 | 14.24:1 |
| muted on surface / on bg | 7.56:1 / 7.04:1 | 7.67:1 / 8.33:1 |
| primary-fg on primary (button) | 6.70:1 | 7.89:1 |
| danger on danger-bg | 6.05:1 | 7.98:1 |
| success on success-bg | 5.40:1 | 8.96:1 |
| warning on warning-bg | 7.21:1 | 9.31:1 |

All pairs pass AA for normal text (4.5:1). Status is never shown by colour alone: badges carry a word
(ACTIVE, SUSPENDED, PENDING…) and alerts carry a title and text (tone colour is only a second signal).

## 3. Typography and spacing

- Font: Geist Sans (system-ui fallback); Geist Mono for ids and codes.
- Sizes: page title `text-2xl` semibold; card title `text-lg`; body `text-sm`/`text-base`; hints `text-xs` muted.
- Spacing: 4px base grid (Tailwind spacing scale); cards `p-4`–`p-6`; 16–24px gap between sections.
- Radius: 12px cards (`rounded-xl`), 8px alerts and tables (`rounded-lg`), 6px fields and buttons (`rounded-md`), full for badges; chart bars 4px.
- Numbers: money in BDT with the organization's settings (`lib/format.ts`), dates DD/MM/YYYY, Asia/Dhaka.

## 4. Components

| Component | File | Rules |
|---|---|---|
| Button | `ui/button.tsx` | Variants primary, secondary, ghost, danger; sizes md (40px high) and sm (32px); `loading` shows a spinner, disables it and sets `aria-busy` |
| TextField, SelectField, CheckboxField | `ui/form.tsx` | Visible label (required fields marked "*"), hint and error linked with `aria-describedby`, `aria-invalid` on error |
| Card, CardHeader, PageHeader, Badge | `ui/card.tsx` | One PageHeader (h1) per page with an optional action button |
| Alert | `ui/alert.tsx` | Tones info, success, warning, danger; optional title, text and action button; `role="alert"` for danger, `role="status"` otherwise |
| DataTable, SearchBox | `ui/data-table.tsx` | Server-side search, sort and pagination; sort headers are buttons with `aria-sort`; becomes cards below 768px with a sort dropdown; named with `aria-label` |
| Dialog, ConfirmDialog | `ui/dialog.tsx` | Native `<dialog>`; focus goes to the `data-autofocus` field (Cancel in ConfirmDialog) and returns to the opener; Escape closes; destructive confirm buttons use the danger variant and name the action |
| EmptyState, ErrorState, LoadingState | `ui/states.tsx` | Every data view shows one of these instead of a blank area; ErrorState has "Try again" and shows the request id |
| Spinner, Skeleton | `ui/spinner.tsx` | Skeletons for first load; animations are switched off by `prefers-reduced-motion` (globals.css) |
| Toast | `ui/toast.tsx` | Short success messages, announced with `aria-live="polite"` |
| AppShell | `components/app-shell.tsx` | Sidebar menu filtered by permission; banners for trial ending, read-only, unverified email; skip link; mobile menu button |
| Dashboard widgets | `components/dashboard/*` | WidgetFrame with title, permission and "Sample data" badge; SimpleBarChart with tooltip and "View as table" |

## 5. Patterns

- **Forms**: validate on submit; show field errors from the API under each field and a summary alert on top;
  keep the typed values; disable the submit button while sending.
- **Destructive or critical actions** (deactivate user, delete invitation, suspend organization, downgrade):
  always ConfirmDialog; suspension also needs a written reason (BB-15).
- **Permissions in the UI**: hide menu items and buttons the user cannot use; if a page is opened directly,
  show "You do not have permission". The server still checks every request.
- **Read-only organization**: a warning banner explains why and links to the subscription page; write buttons fail
  with the same explanation.
- **Responsive**: sidebar becomes a menu button below 1024px; tables become cards below 768px; no sideways
  scrolling on a 412px-wide phone (tested on Pixel 7).
