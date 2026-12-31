# 01 · Product requirements

## 1. Vision

FinTrack is a personal finance app for India that shows **where every rupee comes from, where it goes and where it sits**. It covers income, spending, bank and wallet balances, credit cards, EMIs, investments, savings goals and budgets, all kept in sync automatically.

**One line:** *"Know your money every day, without spreadsheets."*

## 2. Who it's for

| User | Needs |
|---|---|
| **Salaried individual** (main user) | Track salary vs spending, pay card bills on time, keep SIPs running, save towards goals |
| **Student or young professional** | Daily spending control: food, snacks, PG or room rent, recharges; a simple daily budget |
| **Family money manager** | Bills (EB, water, gas, DTH), recharges for family members, reminders |

## 3. Goals

1. **Record anything in under 10 seconds**, on phone or computer.
2. **Every balance is always right:** banks, wallets, cash, cards, buckets and investments.
3. **Answer "can I afford this?" at a glance** with the daily budget and net balance.
4. **Build saving habits** through goals, buckets, streaks and the daily challenge.
5. **Own your data:** export or import anytime, in Excel.

## 4. Scope

### In scope: version 1 (matches today's app)

- Accounts and login (each login's data separate)
- Transactions: record, edit, delete, filter, search
- Categories and subcategories (defaults plus your own)
- Payment modes with bank, wallet, card and cash accounts
- Dashboard with clickable summary cards and charts
- Credit cards with bill status, payments and EMIs
- Investments: SIP, lumpsum, chit fund, value updates, returns
- Accounts and wallets with live balances and their own transaction pages
- Savings buckets
- Monthly balance with carry-forward
- Monthly savings goal
- Import and export (Excel, CSV, PDF)
- Settings, light and dark themes, sample data

### In scope: version 2 (planned additions)

- Loan and purchase EMIs (car, bike, personal, mobile, e-commerce, home, education)
- Reminders, inside the app only
- Smart daily average, learned from how you actually spend
- Customisable charts: any number of months, category spend for any month
- Daily saving challenge (₹1 → ₹365), off by default, moving money into a bucket
- A separate Expenses tab with full spending analysis
- A monthly budget with daily tracking and weekly and monthly savings
- Rewards (cashback, points, vouchers) and discounts or offers on payments
- Split payments across several sources

### Out of scope (for now)

- Real bank connections, SMS reading, UPI integration
- Multiple currencies
- Sharing data between people or family accounts
- Tax filing
- Native app-store apps (the web app works on phones; an offline Android app is a possible later step)

## 5. Priorities (MoSCoW)

| Must have | Should have | Could have | Won't have (now) |
|---|---|---|---|
| Login with separate data · transactions · categories · accounts and balances · dashboard · credit cards · investments (SIP, lumpsum) · import / export | EMIs · chit funds · buckets · monthly balance · goal · split payments · monthly budget · reminders | Rewards and discounts · daily challenge · smart daily average · Expenses tab · custom charts | Bank sync · multi-currency · shared accounts |

## 6. Success measures

- **Accurate:** balances match what you see in your bank and apps after one "set balance".
- **Fast:** a transaction can be recorded in 3 taps plus the amount.
- **Reliable:** no number on any page disagrees with another page.
- **Phone friendly:** every screen works on a 375px-wide phone with no sideways scrolling.

## 7. Assumptions and constraints

- Starts with data saved in the browser. The app must be able to switch to Google Sheets or Drive later without redesigning screens.
- Single user per login. Demo login first; real sign-in (for example Google) can come with a backend.
- Indian context: rupees, DD-MM-YYYY dates, Indian banks and wallets, UPI-first payments.
