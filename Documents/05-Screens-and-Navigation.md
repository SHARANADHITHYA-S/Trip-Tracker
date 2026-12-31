# 05 · Screens and navigation

## Navigation

- **Desktop:** a sticky top bar with the logo, then Dashboard · Transactions · Investments · Credit Cards · Settings (v2 adds **Expenses**), a theme switch, and an avatar menu (Profile, Log out).
- **Phone:** a bottom bar with Home · Money · Invest · Cards · Settings (v2: Expenses replaces one, or a "More" sheet is added). A **+** button on Transactions.
- **Popups** slide up from the bottom on phones and open centred on desktop.

## Screen inventory

| # | Screen | Reached from | Key contents | Empty state |
|---|---|---|---|---|
| S1 | Login | Start | Email, password, show/hide, link to Register | — |
| S2 | Register | Login | Name ("Your full name"), email, password ×2 | — |
| S3 | Dashboard | Menu | Greeting and streak, period filter, 4 clickable cards, Your accounts, Goal and Buckets row, Income vs expense and Spending row; v2 Upcoming reminders and a daily budget card | Welcome card with setup steps |
| S4 | Card detail popups | Dashboard cards | Breakdown by category or holding, expandable dated entries | "Nothing in this period" |
| S5 | Monthly balance popup | Net balance card | Lifetime table, Excel and PDF | "No months to show yet" |
| S6 | Transactions | Menu | Title row (Import, Export, Record), 4 cards, filters (phone: Filters button), month-grouped list | "Your money story starts here" |
| S7 | Record transaction | Transactions, cards, accounts | Expense / Income switch, amount, date, category tiles, subcategory, conditional boxes, payment mode, account, EMI, description; v2 discount, split, reward | — |
| S8 | Investments | Menu | 4 cards, 2 charts, holdings grid (All / SIPs / Lumpsum) | "Plant your first money tree" |
| S9 | Add / Edit investment | Investments | SIP or lumpsum, or a chit fund schedule, amounts, date, tenure, payment, description | — |
| S10 | Update value / Record payout | Holding menu | Small popups | — |
| S11 | Credit cards | Menu | Totals, card visuals with menus, add card, Friend's card strip, Import | "Add your first credit card" |
| S12 | Card page | A card | Card visual, totals, bill status, Pay bill, Add transaction, EMIs, transactions, Import and Export | "No EMIs on this card" |
| S13 | Add / Edit card | Cards | Live preview card, colour, name, limit, bill day, outstanding, status | — |
| S14 | Accounts and wallets | Dashboard, Settings | Total, in and out this month, sections per type, each card with Balance / Import / Transactions | — |
| S15 | Account page | An account | Balance, set balance, in / out / entries, period filter, signed list, Import and Export | "Nothing in this period" |
| S16 | Savings buckets | Dashboard, Settings | Total, bucket cards (Add money, Spend, menu), Completed list | "Start your first bucket" |
| S17 | Bucket popups | Buckets | New / edit bucket, add money, spend, take back, history | — |
| S18 | Import | Many pages | Upload (drag and drop), template link, preview counts, duplicate switch, new names, rows | — |
| S19 | Export | Many pages | Period, format (Excel or PDF), record count | — |
| S20 | Settings | Menu | Profile, preferences (theme, goal, buckets, balances, privacy), import and export, banks and wallets, categories, data, log out; v2 challenge switch and budget setup | — |
| S21 | Goal popup | Dashboard, Settings | Amount or %, quick picks, income hint, apply mode, remove | — |
| **v2** S22 | Expenses tab | Menu | Totals, comparisons, breakdowns, patterns, charts, biggest and recurring | "No expenses yet" |
| **v2** S23 | Budget setup | Settings, Dashboard | Fixed or item-by-item, category ticks, daily budget preview | "Set this month's budget" |
| **v2** S24 | Reminders | Dashboard, menu badge | Upcoming list, add, mark done, snooze | "Nothing due. Nice!" |
| **v2** S25 | Loans | Menu or Cards | Loan cards with remaining amount and next EMI, add a loan | "No loans tracked" |
| **v2** S26 | Daily challenge | Dashboard, Settings | Today's amount, tick, progress, calendar | Off by default |

## States every screen must handle

- **Empty:** a friendly heading, one sentence, and the main action.
- **Validation:** a red message under the field, saying exactly what to fix.
- **Confirm:** destructive actions list their side effects.
- **Toasts:** short confirmations ("Expense logged. Every rupee counts.").
- **Phone:** works at 375px with no sideways scroll; the first useful content is on the first screen.

## Wording style

Warm and encouraging, sentence case, rupees in Indian style, with no jargon.

- **Greetings:** "Good morning, (name)".
- **Page lines:** "Small SIPs, big dreams" and similar.
- **Errors** say what to do: "Enter an amount above ₹0".
