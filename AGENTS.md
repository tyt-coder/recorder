# AGENTS.md

## Project
Personal money manager for iPhone, built as an installable PWA (no native code, no Mac).
Single user, offline-first, all data stays on the device. Edit the defaults below to match your choices.

## Features (version 1, nothing else unless asked)
1. Record an expense: name, amount, currency, category, date, optional note.
2. Pick a category from a list, or create a new one while adding an expense.
3. Manage categories: add, rename, delete (deleting a category in use needs a replacement or is blocked).
4. Choose the currency per expense. The default currency is a setting and can be changed.
5. Export all records to Excel.
Out of scope for now: budgets, charts, income, recurring items, automatic currency conversion or rate lookups, sync.
(Transfers between accounts in different currencies store the two amounts the user enters; the rate is derived from them.)

## Stack (defaults, change if you prefer)
- Plain HTML, CSS and JavaScript (ES modules). No framework, no bundler, no build step.
- IndexedDB for storage, through one small wrapper in `src/db.js`.
- Service worker for offline use, web app manifest for installing to the Home Screen.

## Layout
- `index.html`, `manifest.webmanifest`, `sw.js`
- `src/db.js`        storage wrapper, schema version and migrations
- `src/lib/`         pure logic only (totals, budgets, CSV/JSON export and import), no DOM access
- `src/ui/`          screens and components
- `tests/`           tests for everything in `src/lib/`

## Commands
- Run locally: `npx serve .` (or `python -m http.server 8000`)
- Test: `node --test tests/`
- There is no build and no lint step yet. If you add one, document it here.

## Data rules (most important)
- Store money as integer minor units, never floats, together with an ISO 4217 currency code.
  Minor-unit digits depend on the currency (JPY has 0, USD 2, KWD 3): derive them from
  `Intl.NumberFormat` and never hard-code 100. Format only for display.
- Never add amounts of different currencies together. Totals are shown per currency.
- Excel export, version 1: a CSV file with UTF-8 BOM that opens correctly in Excel (one row per
  expense, columns: date, name, category, currency, amount as a decimal, note). A real .xlsx
  may come later; if it needs a library, vendor it into `vendor/` and ask first.
- On iPhone, deliver the file with the Web Share API (`navigator.share` with a file) and fall
  back to a download link. Test both paths.
- Dates are ISO 8601 strings. Keep the user's local date for a transaction, not a UTC-shifted one.
- Every stored record type has a schema version. Changing the schema needs a migration and a test.
- Never delete or overwrite user data without an explicit confirmation in the UI.
- Export and import (JSON for full backup, CSV for transactions) must always work and be tested.
  Import validates input and never partially applies a bad file.
- Call `navigator.storage.persist()` on first run. Show a backup reminder after 30 days without an export.

## PWA and iOS rules
- Cache name is versioned. A new release must clear old caches in the `activate` handler.
- Include the iOS meta tags (`apple-mobile-web-app-capable`, status bar style, touch icon).
- Respect safe-area insets (`env(safe-area-inset-*)`). Input font size at least 16px to avoid iOS zoom.
- Quick entry first: the main screen must let the user add a transaction in as few taps as possible.
- Must work fully offline after the first load.

## Constraints
- No third-party scripts, no analytics, no network requests except loading the app itself.
- No bank or payment APIs. No accounts, no login, no server.
- Do not add dependencies without asking. Prefer the platform's built-in APIs.
- Keep files small and functions focused. Match existing style.

## Done when
- `node --test tests/` passes.
- The app loads with the network off after one online visit.
- Export, then clear data, then import restores everything exactly.
- Any change to the storage schema has a migration and a test.

## Working agreements
- For anything larger than one screen or one module, propose a plan first and wait for approval.
- After changes, run the tests and report what you ran and the result.
- When you make a mistake twice, suggest an update to this file.
