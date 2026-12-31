# 02 · Functional specification

Each requirement has an ID, what the app must do, and a **"done when"** check you can test.

- **v1** = in today's app.
- **v2** = planned additions.

---

## A. Accounts, login and data separation (v1)

| ID | Requirement | Done when |
|---|---|---|
| FR-A1 | Register with name, email, password (6+ characters) and confirm password | A wrong confirm shows "Passwords don't match"; an email already used shows a clear message |
| FR-A2 | Log in with email and password, with a show/hide toggle | A wrong password shows a friendly error; the right one opens the dashboard |
| FR-A3 | Each login has completely separate data | Data added in login A is never visible in login B |
| FR-A4 | No name is shown before login | The register name box placeholder is "Your full name" |
| FR-A5 | Greet the logged-in person by first name, with a time-of-day greeting | "Good morning, Priya 👋" before 12:00 |
| FR-A6 | Log out from the avatar menu and from Settings | After log out, the login page shows and the data stays saved |
| FR-A7 | First-run welcome card: set goal, add card, explore with sample data, skip | Skipping hides it permanently for that login |
| FR-A8 | Sample data: about 6 months of realistic entries, 2 cards, an EMI, SIPs, gold, a goal and balances | Every screen shows meaningful numbers right after loading |

## B. Categories (v1)

| ID | Requirement | Done when |
|---|---|---|
| FR-B1 | **Default expense categories:** Mobile Recharge, Credit Card Payment, House Rent, Education, Groceries, Travel, Healthcare, Utilities, Transportation, Food, Entertainment, OTT, Personal Care, Shopping, ATM Withdrawal, Investing | All 16 appear in Record transaction, for every login |
| FR-B2 | **Default income categories:** Salary / Freelance, Family, Relations, Investment Income, Bonus, Gift Card | All 6 appear when Income is chosen |
| FR-B3 | **Default subcategories:** Entertainment (Trip, Movie, Games); OTT (Netflix, Amazon Prime Video, JioHotstar, SonyLIV, ZEE5, YouTube Premium, Spotify, Aha); Utilities (EB Bill, Water Bill, Gas Bill, Internet / Broadband, DTH / Cable TV, Apartment Maintenance); Investing (Mutual Funds, Stocks, Chit Fund, Gold, Silver, FD, RD) | Picking the category shows its subcategory list |
| FR-B4 | Add your own category or subcategory on the spot ("+ New", "+ Add new"), visible only to you | Another login doesn't see it; a duplicate name shows "already exists" |
| FR-B5 | OTT and Utilities need a subcategory; Entertainment's is optional | Saving OTT without one shows "Which OTT is this for?" |
| FR-B6 | Settings lists your own categories, and each can be removed | Past entries using a removed category show "Uncategorised" |

## C. Accounts and wallets (v1)

| ID | Requirement | Done when |
|---|---|---|
| FR-C1 | **Defaults:** Indian Bank and HDFC Bank, Amazon Pay and Flipkart wallets, and Cash in hand | Visible in every login |
| FR-C2 | Add or remove your own banks, wallets and gift cards | Removing keeps past entries, which then show "Removed" |
| FR-C3 | Live balance per account (see 03 §2) | Balances change immediately after any related transaction |
| FR-C4 | "Set balance": enter today's real balance once; the app works out the starting balance | The shown balance equals the typed value right after saving |
| FR-C5 | Account page: every transaction that touched it, shown as + in / − out, with a period filter | An ATM withdrawal shows − on the bank and + on cash |
| FR-C6 | Total available, plus money in and out this month | The totals equal the sum of the accounts |
| FR-C7 | Negative balance warning | Shown in red with "Set your real balance" |

## D. Transactions (v1)

| ID | Requirement | Done when |
|---|---|---|
| FR-D1 | Record transaction: Expense or Income, amount, date (defaults to today; past dates allowed), category tiles, subcategory, description | Saves and appears in the list under the right month |
| FR-D2 | Category shown as a tile grid with every category visible, one tap to pick | No scrolling is needed to see all categories |
| FR-D3 | **Expense payment modes:** UPI, Bank transfer, Debit card (ask which bank); Wallet (ask which wallet); Credit card (ask which card, including Friend's credit card); Cash | Saving without a required account shows a field error |
| FR-D4 | **Income modes:** Bank account, Wallet, Cash, Other | Income adds to the chosen account's balance |
| FR-D5 | Inline "+ Add" for bank, wallet, gift card and credit card (name, limit, bill day) | The new item is selected straight away |
| FR-D6 | Mobile Recharge: "Recharge for / name" (optional) | Shown in the row subtitle ("for Mom") |
| FR-D7 | Credit Card Payment: paying card (or Friend's card with a name/note), pay from (bank, wallet or cash), payment status, outstanding amount if not fully paid | The card's outstanding and status update (03 §3) |
| FR-D8 | Investing: SIP or lumpsum; SIP has an optional tenure | Creates a holding in Investments; SIP installments post monthly |
| FR-D9 | Investment Income asks for the type (Dividend, FD Interest, Chit Fund Amount, MF / Stock Gains, RD / Savings Interest, Rental Income) | Required before saving |
| FR-D10 | Gift Card income asks which gift card; a new one is added to wallets | The gift card's balance goes up |
| FR-D11 | List grouped by month, sorted by actual date, with month in/out totals | A back-dated entry appears inside its own month |
| FR-D12 | Row: category icon, title, date, payment details, tags (SIP, EMI, Bucket, Friend CC), colour-coded amount (+ green, − red, ↔ blue, → ← buckets) | Matches the transaction type |
| FR-D13 | Edit any transaction; SIP installments open their SIP, EMI installments open the purchase | Changes flow to cards, investments and balances |
| FR-D14 | Delete with a side-effect explanation | The popup lists every effect ("limit goes back up by ₹12,000") |
| FR-D15 | Filters: period, category (All, All expenses, All income, each category), payment mode, search | Summary cards recalculate for the filtered list |
| FR-D16 | Phone: search plus one Filters button with an active-filter count | The first transaction shows on the first phone screen |

## E. Dashboard (v1)

| ID | Requirement | Done when |
|---|---|---|
| FR-E1 | Period filter: Current month, Last month, Last 3 / 6 months, Current year, Last year, All time, Custom range | Every block follows it |
| FR-E2 | Four cards: Total income, Total expense, Total investments (all time up to the period end), Net balance (carried forward) | The values match 03 §1 and §5 |
| FR-E3 | Tap income, expense or investments: breakdown by category or holding, with share %, and dated entries on expand | Group totals add up to the card |
| FR-E4 | Tap net balance: lifetime monthly balance table with Excel and PDF export | The last row equals the card |
| FR-E5 | Your accounts strip: total available plus top balances, tap to open | |
| FR-E6 | Savings vs goal bars: green when the goal is hit, amber when short, step goal line, summary sentence | Changing the goal later doesn't recolour past months (unless "apply to all") |
| FR-E7 | Savings buckets card: total, overall %, each bucket with + Add, closest-to-done line | |
| FR-E8 | Income vs expense bars, at least 6 months, with a month-on-month strip | |
| FR-E9 | Where your money went: donut plus biggest expense, daily average, vs previous period | |
| FR-E10 | Cards in a row share width and height, with no empty space at the bottom | Measured equal in the browser |
| FR-E11 | Record transaction is **not** on the dashboard | Only on the Transactions page |

## F. Credit cards and EMIs (v1)

| ID | Requirement | Done when |
|---|---|---|
| FR-F1 | Add, edit or delete a card: name, bill day 1–31, limit, current outstanding (optional), bill status (optional), colour. **No card number, CVV or expiry** | Deleting keeps the card's transactions, marked "Removed card" |
| FR-F2 | Card visual: available vs limit, usage bar, outstanding, next bill date, status | |
| FR-F3 | Card page: totals, bill status dropdown, Pay bill, Add transaction, EMIs, transactions, Import and Export | Anything added here also shows on the Transactions page, and the other way round |
| FR-F4 | Spends raise the outstanding; bill payments lower it and set the status | 03 §3 |
| FR-F5 | Convert a card purchase to EMI: tenure 3/6/9/12/18/24, interest % p.a., fee; preview of the EMI, total and first date | Installments post monthly |
| FR-F6 | EMI list per card: item, monthly EMI, remaining / total months, next date, progress | |
| FR-F7 | Delete an EMI: removes the plan, its installments and the purchase, and restores the limit | The available limit goes up by the principal |
| FR-F8 | Friend's credit card: a spend counts as your expense; paying your friend is a transfer; shown in its own strip | None of your cards change |

## G. Investments (v1)

| ID | Requirement | Done when |
|---|---|---|
| FR-G1 | Categories: Mutual Funds, FD, RD, Gold, Silver, Stocks, PPF, NPS, Real Estate, Bonds, Crypto, Chit Fund, Custom | |
| FR-G2 | SIP or lumpsum; amount paid, invested amount (optional, after charges), current value (optional), date, tenure (SIP), payment account, description | |
| FR-G3 | SIP auto-posting on the same day each month; past installments filled in on save | A SIP started 3 months ago creates 3–4 entries right away |
| FR-G4 | Holding card: type and status badges, start date, invested, current, gain ₹ and %, installments, next date, charges | |
| FR-G5 | Update current value; future installments are added on top | |
| FR-G6 | Stop or resume a SIP | Stopped: no new installments post |
| FR-G7 | Delete a holding: removes its transactions, with a warning | |
| FR-G8 | **Chit fund:** number of installments, pay every 1/2/3/4/6/12 months, usual amount, first date, **a separate amount per installment**, Paid / Upcoming status | Each installment posts on its due date with its own amount |
| FR-G9 | Chit payout: amount, date and account → Investment Income (Chit Fund Amount), shown on the holding | |
| FR-G10 | Summary cards: invested cost, current value, total returns, returns %; charts by category and returns by category | |

## H. Savings buckets (v1)

| ID | Requirement | Done when |
|---|---|---|
| FR-H1 | Create a bucket: name, target, icon, note | |
| FR-H2 | Add money from a bank, wallet or cash | That account goes down by the same amount |
| FR-H3 | Spend from a bucket: not counted as that month's expense | Total expense unchanged |
| FR-H4 | Take money back into an account | |
| FR-H5 | Early spend or withdraw allowed, with a "Target not reached" warning | |
| FR-H6 | History, edit and delete; deleting a bucket returns the money and removes its history | |

## I. Monthly balance, goal and net balance (v1)

| ID | Requirement | Done when |
|---|---|---|
| FR-I1 | Left this month = income − expense − invested − bucket; net balance = previous + left | 03 §5 |
| FR-I2 | Monthly savings goal: fixed ₹ or % of income; quick picks; "from this month onwards" or "apply to all"; remove | |
| FR-I3 | Each month is judged against the goal active in that month | |

## J. Import and export (v1)

| ID | Requirement | Done when |
|---|---|---|
| FR-J1 | Export Excel or PDF for any period, from Transactions, Investments, each card, each account and Monthly balance | The file has a summary block, then the entries |
| FR-J2 | Download template: Transactions, How to fill and Valid values sheets | Valid values show this login's own names |
| FR-J3 | Import .xlsx or .csv; DD-MM-YYYY dates (Excel dates and YYYY-MM-DD also accepted) | |
| FR-J4 | Preview before saving: Ready, Duplicates (skipped unless switched on), Need fixing with reasons, "These will be added" | Nothing is saved until you confirm |
| FR-J5 | Row types: Income, Expense, Investment, CC payment, Bucket add, Bucket spend | |
| FR-J6 | Unknown names are created automatically (banks, wallets, gift cards, cards, categories, subcategories, buckets) | |
| FR-J7 | Investment rows with the same description become one holding | |
| FR-J8 | Import into one account: rows with no account go to that account; credit card rows keep their card | |

## K. Settings and design (v1)

| ID | Requirement | Done when |
|---|---|---|
| FR-K1 | Profile: editable name, email, status, member since, counts | |
| FR-K2 | Light / dark theme, smooth fade, remembered, no flash on load | |
| FR-K3 | Manage banks, wallets and categories; load sample data; reset data (confirmed) | |
| FR-K4 | Same control height everywhere, fixed-width digits, phone layouts, no sideways scroll | Checked at 375px |

---

## L. Planned (v2)

### L1. Loan and purchase EMIs

| ID | Requirement | Done when |
|---|---|---|
| FR-L1.1 | EMI types: Car loan, Bike loan, Personal loan, Mobile EMI, E-commerce / buy-now-pay-later, Home loan, Education loan, + Add new | |
| FR-L1.2 | Fields: lender (bank, card or app), loan amount, interest %, tenure, start date, EMI amount (worked out, can be changed), account paid from | |
| FR-L1.3 | Each EMI posts on its due date and lowers the paying account | |
| FR-L1.4 | Loans section: remaining amount and months, next EMI, progress | *Remaining principal vs EMI-only: open question Q4* |

### L2. Reminders (inside the app only)

| ID | Requirement | Done when |
|---|---|---|
| FR-L2.1 | Reminder types: send money to a friend (who, how much, by when), card bill due, recharge expiry, other bills | |
| FR-L2.2 | Card bill reminders come automatically from each card's bill day and outstanding | |
| FR-L2.3 | Recharge expiry comes from the recharge date plus plan validity (28 / 56 / 84 / 365 days or custom) | |
| FR-L2.4 | Dashboard "Upcoming" list, sorted by date, with a count badge on the menu; mark done or snooze | |
| FR-L2.5 | No browser or phone notifications (decided) | |

### L3. Smart daily average

| ID | Requirement | Done when |
|---|---|---|
| FR-L3.1 | Learned from your actual everyday spending (food, snacks, groceries, travel and similar) | |
| FR-L3.2 | Leaves out one-off big items: rent, EMIs, investments, transfers, buckets | *Look-back window: open question Q2* |
| FR-L3.3 | Shows "Your usual day: ₹350" and today's spending against it | |

### L4. Customisable charts

| ID | Requirement | Done when |
|---|---|---|
| FR-L4.1 | Income vs expense vs savings for 3, 4, 5, 6, 8, 9 or 12 months, or a custom number | |
| FR-L4.2 | Category spending for the current month, with a month picker to step back | |

### L5. Daily saving challenge (₹1 → ₹365)

| ID | Requirement | Done when |
|---|---|---|
| FR-L5.1 | Off by default; switched on in Settings | |
| FR-L5.2 | Day N = ₹N; a year totals ₹66,795 | |
| FR-L5.3 | Each tick moves that day's amount from a chosen account into a "Daily challenge" bucket (decided) | |
| FR-L5.4 | Shows today's amount, days done, total saved, progress and missed days | |

### L6. Expenses tab

| ID | Requirement | Done when |
|---|---|---|
| FR-L6.1 | A new menu section | |
| FR-L6.2 | Totals by period, vs previous period, daily and weekly averages | |
| FR-L6.3 | Breakdowns: category, payment mode, top descriptions or merchants | |
| FR-L6.4 | Patterns: day of week, weekday vs weekend, time of month | |
| FR-L6.5 | Biggest expenses and recurring payments | |

### L7. Monthly budget with daily tracking

| ID | Requirement | Done when |
|---|---|---|
| FR-L7.1 | Set the month's expected spending before the month: **one fixed amount**, or **item by item** (stay / PG / room, food, snacks, groceries, healthy food, + your own) totalled automatically | |
| FR-L7.2 | You choose which categories count (default: stay, food, snacks, groceries, healthy food) (decided) | |
| FR-L7.3 | Daily budget = monthly total ÷ days in the month | |
| FR-L7.4 | Each day shows under (saved) or over (overspent) | |
| FR-L7.5 | Overspending first uses savings from earlier days | 03 §8 example |
| FR-L7.6 | Weekly and monthly saved / overspent totals | *Week carry rule: open question Q1* |

### L8. Rewards, discounts and split payments

| ID | Requirement | Done when |
|---|---|---|
| FR-L8.1 | Rewards on any payment: cashback (adds money to an account), points, vouchers | |
| FR-L8.2 | Discount or offer: original price plus % or ₹ off → amount paid is recorded, and "saved via offers" is tracked | ₹350 with 10% off records ₹315 and saved ₹35 |
| FR-L8.3 | Split payment: one purchase, several parts, each with its own source (bank, wallet, card, cash, friend) | Each source's balance goes down by its own part |
| FR-L8.4 | The parts must add up to the total | Otherwise the app shows the difference |
