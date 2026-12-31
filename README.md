# Recorder

A personal money manager for iPhone that runs as a web app installed to the Home Screen.
It works fully offline, needs no account, and keeps all data on your device.

- Record expenses, money in and transfers between your accounts
- Track account balances and savings goals
- See spending by category or payment type
- Export to Excel, or back up and restore everything as one JSON file

---

## Contents

1. [Install on iPhone](#install-on-iphone)
2. [Quick start](#quick-start)
3. [Ledger](#ledger)
4. [Adding entries](#adding-entries)
5. [Accounts](#accounts)
6. [Analytics](#analytics)
7. [Settings](#settings)
8. [Keeping your data safe](#keeping-your-data-safe)
9. [Troubleshooting](#troubleshooting)
10. [For developers](#for-developers)

---

## Install on iPhone

1. Open the app's address in **Safari**.
2. Tap the **Share** button, then **Add to Home Screen**.
3. Open Recorder from the new Home Screen icon.

After the first visit, the app works without an internet connection.
Always open it from the Home Screen icon: its data belongs to that installed app, separate from Safari tabs.
Recorder is portrait only. iOS doesn't let a web app lock its orientation, so if you turn your iPhone sideways it shows a prompt to turn it back. Nothing you typed is lost. To stop it rotating at all, turn on **Portrait Orientation Lock** in Control Center.

## Quick start

1. Tap **+** at the bottom right of the Ledger and record your first expense.
2. Optional: on the **Accounts** tab, add your bank, cash or e-wallet accounts with their current balances.
3. Optional: in **Settings → Currencies**, set your default currency and add any others you use.
   The default setup uses MYR and also enables SGD.
4. Make a backup now and then (see [Keeping your data safe](#keeping-your-data-safe)).

---

## Ledger

The Ledger is the main screen. It lists your expenses, money in and transfers for the selected period. Each entry shows its name, time and category, with a coloured bar for the payment type. Money in is shown in the accent colour with a +, transfers in grey.

| Control | What it does |
|---|---|
| **‹ Month ›** | Move between months. Tap the month name (calendar icon) to choose *This month*, *Last month*, *Last 30 days* or a *Custom range*. The range is shared with Analytics. |
| **Total spent** | Spending in the period, per currency. Reimbursements you have received are subtracted. |
| **Eye icon** | At the right of the top bar, in the same place on Ledger, Analytics and Accounts. Hides or shows totals and balances, which show as ••••. Amounts on Ledger entries and day headings stay visible. |
| **Search** | Searches every month by name, note, category, money-in source or account name. Use *Results from* to limit it to the selected period. The total then covers just the matches, and says how many there are, with *All months* above it unless you limit the period. |
| **View by** | Groups entries by **Date**, **Category** or **Payment type**. Each group shows its count and totals. |
| **All · Expenses · Money in · Transfers** | Shows only one kind of entry. The total at the top follows this filter: *Total spent*, *Total money in* or *Total transferred*. These chips appear once you have an account. |
| **Pending claims** | Shows expenses waiting for a reimbursement, across all months. |

The **+** button moves aside while you scroll down the list, so it doesn't cover amounts, and returns when you scroll up.

**Editing and deleting**

- Tap an entry to edit it.
- **Swipe right** on an entry for **Duplicate**: a new entry like it, dated now, ready to save. Handy for the same coffee every morning. Claims aren't copied. The copy keeps the original's accounts, even an archived one.
- **Swipe left** for **Delete** and, on an expense with a pending claim, **Claimed**, which records the full claim as received. The row slides aside to show the actions, like swiping right. Tap the row, or anywhere else, to close them.
- Every change and deletion asks you to confirm. Saving an entry you didn't change just closes it. Tapping an action gives a haptic tick (the swipe itself can't, as iOS only allows ticks on taps).

Money in is shown with a **+** in your theme colour. A transfer shows *From → To*.

---

## Adding entries

Tap **+**. The sheet at the top switches between **Expense**, **Money in** and **Transfer**.
Money in and Transfer appear once you have at least one account.
With the Ledger filter set to *Money in* or *Transfers*, **+** opens that form directly.
Close any sheet with **×**, or by dragging its top edge down.
An expense you close before saving comes back the next time you tap **+**, until you close the app. Tap **Start over** to clear it.

### Expense

| Field | Notes |
|---|---|
| **Suggestions** | As you type an amount, earlier expenses of that amount (or within 10%) in the same currency appear under it, those in the chosen category first. Tap one to fill in its name, category, payment type and account. |
| **Amount** and currency | Choose the currency next to the amount. Amounts are stored exactly, never rounded. |
| **Paid with** | One button per payment type, in its colour, with its default account beneath, most used first. One tap picks the payment type and its account; tap it again for no payment type. The amount box shows the same colour bar as the Ledger. |
| **From account** | The account the money came from, or *Untracked*. The chosen payment type's default account is picked for you; change it here for a one-off, and the next expense goes back to the default. |
| **Category** | Tap a chip, or **+ Category** to create a new one with an optional emoji. |
| **Date / Time** | Defaults to now. Dates are your local date. |
| **Note** (page icon beside the name) | Opens a line for free text, as many lines as you need. It is searchable and shown in the Ledger. |
| **Claim** (arrow icon beside the name) | For costs you will be reimbursed for. It starts as *Claim all*; choose *Part* to type an amount. When the money arrives, switch on **Received** and check the amount. Your spending then drops by that amount. **×** removes the claim. A filled icon means the expense has a note or claim. |

### Money in

Record income or other money arriving: a **Source** (for example *Salary*), the **Amount**, the **Receiving account**, and the **Date** and **Time** (both default to now; the time is optional).
The amount uses that account's currency.

### Transfer

Move money between two of your accounts: **Amount sent**, **From account**, **To account**, and the **Date** and **Time** (default now).
A transfer changes both balances, but never counts as spending or income.

**Between different currencies** (for example MYR to SGD): an **Amount received** field appears.
Enter exactly what left one account and what arrived in the other, as shown by your bank or exchange service.
The rate is worked out from the two amounts and shown both ways, for example `1 MYR = 0.2986 SGD · 1 SGD = 3.3490 MYR`.
Any fee or spread is already included in that rate.
Recorder never looks up exchange rates online.
In the Ledger, the transfer shows both amounts (`MYR 500.00 → SGD 149.30`).
*Total transferred* counts the amount sent, in the sending currency.

### Recurring items

For anything that comes back on a schedule, such as rent, a subscription, your salary or a monthly
transfer to savings: when you add an expense, money in or a transfer, set **Repeat** to *Weekly*,
*Monthly* or *Yearly*. The entry you save is the first one.

- **Due card.** When an item falls due, it appears in a **Due** card at the top of the Ledger:
  one line that opens when you tap it. It's hidden while you search.
  Nothing is added on its own. Check the amount (change it if this bill differs), then tap **Add**,
  or tap **Skip** if it didn't happen. If you missed several, the card says how many more are due
  and shows them one at a time.
- **Dates.** A monthly item keeps its day of the month. One that starts on the 31st falls on the
  last day of shorter months (28 or 29 February, 30 April) and returns to the 31st after.
- **Changing or stopping.** Open **Settings → Recurring** and tap an item to change how often it
  repeats, its next date or its amount, to pause it, or to delete it. Deleting a recurring item
  keeps the entries it already added.
- A category or account used by a recurring item can't be deleted until the item is deleted.

---

## Accounts

### Total balance
The card at the top adds up all active accounts, one line per currency.
Different currencies are never added together. The eye icon hides the totals and every balance.
Once you have an investment account, the card shows **Net worth**, with a small table below it: one row per currency, and columns for **Cash** (every other account, credit cards subtracting) and **Investments**.

### Net worth over time
Below the total, a bar for each month shows what your active accounts added up to at the end of that month, in one currency (pick it when you have more than one). Archived accounts are left out, so the latest bar matches the total above.
- **6M · 1Y · All** chooses the period; *All* starts from your first entry. The choice is remembered on this device.
- Tap a bar to see that month's figure and the change from the month before. A month where you owed more than you held grows down from the zero line, in red.
- Investments count at their latest value update in each month, and credit cards subtract.
- Accounts don't record when they were opened, so an opening balance counts from the start of the chart.

### Adding an account
Tap **Add account** and enter:
- **Name**
- **Type**: 🏦 Bank, 💵 Cash, 📱 E-wallet, 🐷 Savings, 💳 Credit card or 📈 Investment
- **Opening balance** and **currency**. For money you owe, such as a credit card balance, tap **±** to make it negative (for example −320.50). **Fix balance** has the same button.
- **Default account for**: optionally tick payment types (for example *Debit card*). The account is then picked automatically when you use that payment type on an expense.

The currency can't be changed later.

### Account history
Tap an account to open its page:

- **The current balance**, and **This month: In / Out**. Out includes expenses and transfers out.
- **Every entry for this account**, newest first, with the **balance after each entry**, down to the opening balance. Tap an entry to edit it.
- **Fix balance**: enter the real balance from your bank app or wallet. Recorder records the difference as a *Balance fix*, so the two match again. A fix appears in the history, where you can edit or delete it. Fixes don't count towards the month's in and out.
- **Move up / Move down**: change the order of your accounts.
- **Edit** (top): change the name, type, opening balance or payment defaults, archive the account, or delete it.

### Archiving and deleting
- **Archive** an account you no longer use, such as a closed card. It moves to *Archived accounts*, is left out of totals, and isn't offered for new entries. Its history is kept. If recurring items still use it, Recorder offers to pause them, so they stop showing as due. Turn *Archive* off to bring it back.
- **Delete** works only for an account with no history or goal. Otherwise archive it.

### Tracking investments
Track each brokerage, robo-advisor or fund as one **📈 Investment** account, using its total value. Individual shares and live prices aren't tracked.

1. **Add the account.** For an investment you already hold, enter **the amount you put in** as the opening balance.
2. Open the account, tap **Update value**, and enter today's value from the platform's app. The difference is recorded as a **Market change**, so your gain shows right away.
3. **Putting money in or taking it out:** record a **Transfer** from or to your bank account. For a platform that holds another currency, enter both amounts.
4. **Dividends paid to your bank:** record them as **Money in**.
5. **Every month or so,** tap **Update value** again.

The account page shows:
- **Invested**: what you put in
- **Gain**: the total of all market changes, as an amount and a percentage
- **Last updated**: the date and time of the latest value update

Market changes are left out of the month's In and Out, and never count as spending or income.
You can also switch an existing Savings account to Investment: its history is kept.

**Portfolios.** To track each holding separately (for example *VOO* and *Tesla*), make one Investment account per holding and give them the same **Portfolio** name, such as *US stocks*.
They are grouped under one header with the portfolio's total value and gain. Tap the header to collapse or expand it.

**Gain tags.** Each investment and portfolio shows a green (gain) or red (loss) tag, for example `+12.0%`.

**Update reminder.** An investment needs a value update once 7 days have passed since its last one, or straight away if it has never had one.
To change that, edit the account and set **Remind me to update the value** to *Every week*, *Every month*, *Every 3 months*, *Every year* or *Never*.
For a pension or other slow-moving fund, *Every 3 months*, *Every year* (when your statement arrives) or *Never* stops the weekly prompt.
When any are due:
- a yellow banner appears on the Accounts tab: tap it to open the first one
- the account shows an **Update due** tag
- the Accounts tab in the bottom bar shows a dot

If the value hasn't changed, enter the same value: it's saved as **Value confirmed**, and the reminder resets.

### Savings goals
Tap **Add goal**, give it a name and a target, and link it to a savings account.
The goal shows that account's balance against the target, with a progress bar.
Each account can have one goal.

---

## Analytics

Two views, switched with **Spending · Insights** at the top; the choice is saved on this device. The eye in the top bar hides amounts here too.

### Spending

Shows spending for the same period as the Ledger:

- **Quick stats**: average spending per day so far, the number of expenses, and the largest one on its own row (tap it to edit it).
- A ring chart with the total in its centre, and a ranked list by **Category** or **Payment type**. Each row shows its amount, its share (also as a bar) and a change against the previous period: ▲ more, ▼ less, or *New* when nothing was spent there before. Tap a row to see its expenses.
- **Spending by day**: a bar for each day of the period (each month, for ranges over two months). The highest day is darker, and days still to come are faint.
- **Calendar**: switch **Bars · Calendar** to see the period's days as a month grid instead. Each day is shaded in five steps by what you spent, against the period's highest day; days with nothing spent stay blank, today is outlined, and the week starts on your region's first day. Tap a day to filter, as with a bar; with a category or payment type picked, the shading follows it. Custom ranges of up to 62 days show all their weeks; longer ranges keep the monthly bars. The choice is saved on this device.
- A **Currency** picker, when you spend in more than one currency.
- A comparison with the previous period. For the current month, it compares the same number of days.
- **Tap to filter**: everything on the page can be tapped, with a light haptic tick.
  - Tap a donut slice or a list row to pick that category or payment type. The other slices fade, the centre shows its amount and share, its expenses open below, and the stats and day bars show only that category (its share drawn over each day's total).
  - Tap a day bar to pick that day (or month). The donut, list and stats then cover just that day.
  - Both can be picked together, for example Food & drink on Dec 5. Each pick shows as a chip at the top: tap its × to remove it, tap the same slice, row or bar again, or tap the centre of the donut to show everything.
  - Tap an expense in an open row to edit it.
  - Picks clear when you change the period, the currency or *Spending by*.
  - The page stays still while you pick: what you tapped keeps its place on screen. Until you pick something, the chips row shows a hint.
- With amounts hidden (the eye in the top bar), amounts show as •••• here too.

### Insights

Three short cards about one month: the Ledger's month, or this month when the Ledger shows another kind of range. One currency at a time, after reimbursements.

- **This month**: spent so far, **On pace for** and your **Typical month**, with a line saying how far above or below typical you're heading. On pace for is what you've spent so far plus what you usually spend in the rest of the month (the median of the 6 months before), so a big one-off purchase or rent paid early isn't stretched over the whole month. Typical month is the median of those 6 whole months. For a past month it shows what you spent against typical.
- **Unusual**: up to 3 categories at least 1.3 times their usual level, comparing the same dates (the 1st to today's date, not weekdays) with the 6 months before, and making up at least 5% of the month's spending. *New this month* marks one with no spending at that point in earlier months. Tap one to see its spending on the Spending view.
- **ⓘ on each card** opens a sheet about that card's method: the model it uses (a seasonal-naïve forecast with a median estimator; ratio-to-baseline anomaly detection aligned to the same dates of earlier months; rule-based periodicity detection from the gaps between expenses), the formula, a short worked example, and its limits.
- **Looks recurring**: expenses with the same name that repeat weekly, monthly or yearly at a steady amount (within 15%), at least 3 times and recently, but aren't set up as recurring. Tap × to stop suggesting one; this is remembered on this device only. *Show all* appears when there are more than 3.

Only expenses count. Reimbursements received are subtracted. Money in and transfers aren't spending.

---

## Settings

Settings is a short list. Tap a row to open its sheet.

| Row | What you can do |
|---|---|
| **Appearance** | Choose a theme: OG-Teal, OG-Blue, Ivory & Cobalt, Graphite & Mint (dark), Native iOS Financial (follows your iPhone's light or dark mode), Sage & Linen, or Paper Ledger: an account book look with warm paper, ink text, serif headings and figures, hairline rules, square corners, green ink for money in and red ink for losses, with a dark "night ink" version that follows your iPhone. Switch back to any theme here at any time. Turn **Haptic feedback** on or off: a light tick when you tap **+**, switch tabs in the bottom bar, tap **Add account**, tap any **Save**, **Apply** or **Add** button, or tap a swipe action (Duplicate, Claimed, Delete) (iPhone with iOS 18 or later; swipes can't tick, as iOS only allows it on taps; saved on this device only, not in backups). Motion follows iOS: one smooth, decelerating movement with no bounce. Highlights glide to the selected tab in the bottom bar, the Ledger's type chips and the Expense / Money in / Transfer switch; tabs switch instantly; sheets rise and settle like iOS sheets; buttons dim while you press them and list rows highlight; sections that expand (Ledger days, Analytics rows, Settings rows, the note and claim, portfolios) glide open and closed with a turning chevron. Where one thing stands in for another, it dissolves: amounts blur into dots with the eye, charts and Analytics views into each other, and messages in and out. With **Reduce Motion** on in iOS Settings, things change at once. |
| **Currencies** | Set the **default currency** for new expenses and accounts. Add more currencies to choose from. |
| **Payment types** | Set the default payment type. Tap a payment type to rename it or change its colour, which also mark entries in the Ledger. Add new ones. |
| **Categories** | Tap a category to rename it, set its emoji or delete it. Add new ones below the list. A category that is still used by an expense can't be deleted: change those expenses first. |
| **Recurring** | Change how often an item repeats, its next date and amount, pause it or delete it. See [Recurring items](#recurring-items). |
| **Backup & data** | Export a JSON backup or an Excel CSV, import or restore, and clear all data. See below. |
| **About** | Storage used, whether iOS has granted persistent storage, the current version, and the version history. |

---

## Keeping your data safe

Recorder has no server and sends nothing over the internet. Your data lives only in this app on this phone.
iOS protects it with your passcode and Face ID. **If you delete the app from the Home Screen or clear website data, your entries are gone unless you have a backup.**

### Backups

| Export | Contains | Use it for |
|---|---|---|
| **Export JSON backup** | Everything: expenses, money in, transfers, accounts, balance fixes, goals, categories, payment types and settings | Restoring the app exactly, or moving to a new phone |
| **Export Excel CSV** | Every transaction, one row each, oldest first: date, time, type (*Expense*, *Money in*, *Transfer*, *Balance fix* or *Value update*), name, category, payment type, account, to account, currency, amount, received currency, received amount, note, claim (*Full* or *Partial*), claim amount, claim received. The amount is the full price; a claim's received amount is what came back. | Opening in Excel or Numbers |

On iPhone, the share sheet opens: choose **Save to Files** and pick **iCloud Drive**. Backup files include the date in their name.
The Backup & data row shows when you last backed up, and a reminder appears after 7 days without a JSON backup: tap it to go there.

**Recommended routine**
1. In **Settings → About**, check that persistent storage shows *granted*.
2. Export a **JSON backup** to iCloud Drive every week, or after entering a lot.
3. For extra privacy, turn on **Advanced Data Protection** for iCloud (iPhone Settings → your name → iCloud).
4. Now and then, test that a backup restores, ideally on another device.

Backup files aren't password-protected. Anyone who opens one can read it, so store them somewhere private.

### Importing and restoring
In **Backup & data → Import CSV or restore JSON**:
- **A `.json` backup** replaces everything in the app with the backup, after you confirm.
- **A `.csv` file** with the columns above adds its entries to your existing ones. Categories, payment types and currencies that don't exist yet are created (a new payment type gets the next colour). Accounts are matched by name and must already exist, in the same currency. Importing the same file twice creates duplicates.
  CSV files from older versions still import: those without the payment type and claim columns, and the oldest ones (date, name, category, currency, amount, note) as expenses.
  Accounts, goals, recurring items and settings aren't in the CSV: use the JSON backup to keep everything.

Every file is checked in full before anything changes. If any row is invalid, nothing is imported.
A backup from a newer version of Recorder can't be restored into an older version.

### Clearing data
**Clear all data** erases everything on this device after you confirm. Export a JSON backup first.

---

## Troubleshooting

| Problem | What to try |
|---|---|
| The app doesn't open offline | Open it once while online from the Home Screen icon, then try again. |
| A new version doesn't appear | Close the app completely and open it again. Updates install in the background. |
| *Money in* or *Transfer* is greyed out | Add an account first. A transfer needs two active accounts. |
| An account is missing from a picker | It's archived, or it uses a different currency from the entry. |
| "This record changed. Reopen it to continue." | The data changed in another window. Close the form and open the entry again. |
| A balance doesn't match your bank | Open the account and use **Fix balance**. |

---

## For developers

- **Stack:** plain HTML, CSS and JavaScript (ES modules), with IndexedDB for storage and a service worker for offline use. There is no framework, no build step and no dependencies.
- **Run locally:** `npx serve .` or `python -m http.server 8000`, then open the printed address.
- **Test:** `node --test tests/`

| Path | Contents |
|---|---|
| `index.html`, `style.css`, `manifest.webmanifest`, `sw.js` | Page, styles, install manifest, offline cache |
| `src/db.js` | IndexedDB wrapper: every change is read, migrated, validated and written in one transaction |
| `src/lib/` | Pure logic with no DOM: data model and migrations, ledger grouping and totals, accounts, CSV/JSON files |
| `src/ui/` | Screens: ledger and settings (`app.js`), accounts, sharing, release notes |
| `tests/` | Tests for everything in `src/lib/` |

Data rules, conventions and the release checklist are in [`AGENTS.md`](AGENTS.md). In short:
- Money is stored as whole numbers of the currency's smallest unit (cents, for example), never as decimals.
- Different currencies are never added together.
- Every schema change needs a migration and a test.
- Each release bumps the cache name in `sw.js` and adds an entry to `src/ui/releases.js`.
