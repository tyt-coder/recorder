# AGENTS.md

## Project
Personal money manager for iPhone, built as an installable PWA (no native code, no Mac).
Single user, offline-first, all data stays on the device. Edit the defaults below to match your choices.

## Features (what exists now; nothing else unless asked)
1. Expenses: name (optional; the category's name when left empty), amount, currency, category, date,
   time, optional note, payment type, optional source account, optional claim (full or partial
   reimbursement). Amounts for expenses, money in and transfers are typed on an in-app keypad that
   can add, subtract, multiply and divide (src/lib/calc.js).
2. Categories: pick, create while adding, rename, set an emoji, delete (blocked while in use).
3. Currencies: chosen per entry; a default currency setting; a list of enabled currencies;
   exchange rates per currency, typed or fetched on request. A currency picked in the title bar
   narrows the pages to it; its ≈ button shows every amount converted into it, for display only.
4. Payment types with colours, a default, and one currency or any currency (multi-currency cards).
   Add expense remembers the last currency and, per currency, the last payment type and account
   (a payment type's default account comes first). Its payment types are buttons in their colours.
   Add expense suggests past expenses by the amount typed and the chosen category (src/lib/ledger.js).
5. Ledger: expenses, money in and transfers in one list, with type chips, month or custom range,
   search, and grouping by date, category or payment type. Totals per currency.
6. Accounts: types (bank, cash, e-wallet, savings, credit, investment), opening balance (may be
   negative), history with running balance, Fix balance, archive, reorder, totals with a hide toggle.
7. Money in and transfers between accounts, with date and time. Transfers between currencies
   store the two amounts the user enters; the rate is derived from them.
8. Investments: opening balance is the amount invested, then value updates; gain and percentage,
   portfolios, net worth per currency, and a value update reminder per account (weekly by default;
   monthly, every 3 months, yearly or never).
9. Savings goals linked to an account.
10. Recurring expenses, money in and transfers (weekly, monthly, yearly). Due items appear in the
    Ledger and are only added when the user confirms; they are edited in Settings › Recurring.
11. Analytics of spending by category or payment type for the Ledger's period.
12. Themes, backup (JSON), Excel CSV export, import and restore, a version history in Settings.
Out of scope for now: budgets, automatic (background) rate updates, sync, bank links.

## Stack (defaults, change if you prefer)
- Plain HTML, CSS and JavaScript (ES modules). No framework, no bundler, no build step.
- IndexedDB for storage, through one small wrapper in `src/db.js`.
- Service worker for offline use, web app manifest for installing to the Home Screen.

## Layout
- `index.html`, `manifest.webmanifest`, `sw.js`
- `style.css`       shared styles (OG-Teal needs nothing more)
- `themes/`         one stylesheet per other theme, loaded only while in use (list in index.html and `themeSheets` in app.js)
- `scenes/`         illustrations used by scenery themes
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
- Never add amounts of different currencies together. Totals are shown per currency. The one
  exception is the ≈ conversion the user turns on: amounts are converted with the stored rates for
  display only and marked ≈. Stored amounts, backups and exports never change, and edits always go
  to the stored record (`original()` in `src/lib/rates.js`), never to a converted copy.
- Excel export, version 3: a CSV file with UTF-8 BOM that opens correctly in Excel, one row per
  transaction, oldest first, columns: date, time, type (Expense, Money in, Transfer, Balance fix,
  Value update), name, category, payment type, account, to account, currency, amount as a decimal
  (negative for a lowering fix), received currency, received amount, note, claim (Full or Partial),
  claim amount, claim received. Import also accepts version 2 files (the same without payment type
  and the claim columns) and version 1 files (date, name, category, currency, amount, note) as expenses. A real .xlsx
  may come later; if it needs a library, vendor it into `vendor/` and ask first.
- On iPhone, deliver the file with the Web Share API (`navigator.share` with a file) and fall
  back to a download link. Test both paths.
- Dates are ISO 8601 strings. Keep the user's local date for a transaction, not a UTC-shifted one.
- Every stored record type has a schema version. Changing the schema needs a migration and a test.
- Never delete or overwrite user data without an explicit confirmation in the UI.
- Export and import (JSON for full backup, CSV for transactions) must always work and be tested.
  Import validates input and never partially applies a bad file.
- Call `navigator.storage.persist()` on first run. Show a backup reminder after 7 days without a JSON backup.

## PWA and iOS rules
- Cache name is versioned. A new release must clear old caches in the `activate` handler.
- Include the iOS meta tags (`apple-mobile-web-app-capable`, status bar style, touch icon).
- Respect safe-area insets (`env(safe-area-inset-*)`). Input font size at least 16px to avoid iOS zoom.
- Quick entry first: the main screen must let the user add a transaction in as few taps as possible.
- Must work fully offline after the first load.

## Constraints
- No third-party scripts, no analytics, no network requests except loading the app itself and
  the exchange-rate fetch from Frankfurter (api.frankfurter.dev), made only when the user taps
  Get latest rates and sending only the base currency code.
- No bank or payment APIs. No accounts, no login, no server.
- Do not add dependencies without asking. Prefer the platform's built-in APIs.
- Keep files small and functions focused. Match existing style.
- Screenshots, test scripts and other scratch files go outside the repository. Stage files by
  name, never with `git add -A` or `git add .`.

## Done when
- `node --test tests/` passes.
- The app loads with the network off after one online visit.
- Export, then clear data, then import restores everything exactly.
- Any change to the storage schema has a migration and a test.

## Working agreements
- For anything larger than one screen or one module, propose a plan first and wait for approval.
- After changes, run the tests and report what you ran and the result.
- When you make a mistake twice, suggest an update to this file.
