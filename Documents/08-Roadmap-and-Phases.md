# 08 · Roadmap and phases

Build in this order. Each phase ends with its **done-when checklist**. Requirement IDs refer to 02.

| Phase | Focus | Depends on |
|---|---|---|
| 0 | Project setup and design system | — |
| 1 | Login, data layer, categories, accounts | 0 |
| 2 | Transactions core | 1 |
| 3 | Dashboard | 2 |
| 4 | Credit cards and card EMIs | 2 |
| 5 | Investments (SIP, lumpsum, chit) | 2 |
| 6 | Buckets, goal, monthly balance | 2–5 |
| 7 | Import and export | 2–6 |
| 8 | Split payments, discounts, rewards (v2) | 2 |
| 9 | Monthly budget, smart daily average, Expenses tab (v2) | 2, 3 |
| 10 | Reminders, loan EMIs, daily challenge, custom charts (v2) | 4, 6, 9 |
| 11 | Polish, phone checks, backend (Google Sheets), hosting | all |

---

## Phase 0: setup and design system

- [ ] Create the project (React, Vite, Tailwind), add the libraries from 07, and set up a GitHub repo.
- [ ] Add the colour and type tokens and the light / dark themes from 06, with theme applied before paint.
- [ ] Build the base components: Button, Card, Field, Input, Select, MoneyInput, Segmented, Dialog (bottom sheet on phone), Menu, Badge, EmptyState, Toast.
- [ ] App shell: top bar, phone bottom bar, routing.

**Done when:** an empty app switches light and dark smoothly, and every base component works on desktop and at 375px.

## Phase 1: login, data, categories, accounts

- [ ] Storage adapter and per-user data (FR-A3).
- [ ] Register and login (FR-A1, A2, A4, A5, A6).
- [ ] Default categories and subcategories, plus your own (FR-B1–B6).
- [ ] Banks, wallets, gift cards, cash; balance rules; set balance (FR-C1–C4, C7).

**Done when:** two logins never see each other's data, and categories and accounts can be added or removed.

## Phase 2: transactions core

- [ ] Record transaction with every conditional field (FR-D1–D10).
- [ ] Month-grouped list, sorting, row visuals (FR-D11–D12).
- [ ] Edit and delete with side effects (FR-D13–D14).
- [ ] Filters, search, phone Filters button (FR-D15–D16).
- [ ] Account page with the signed list (FR-C5–C6).

**Done when:** every row type saves, edits and deletes correctly, and balances follow 03 §2.

## Phase 3: dashboard

- [ ] Period filter and four cards with their popups (FR-E1–E4).
- [ ] Accounts strip; Income vs expense; Where your money went with facts (FR-E5, E8, E9).
- [ ] Equal-height rows (FR-E10).

**Done when:** the dashboard totals equal the Transactions totals for the same period.

## Phase 4: credit cards and EMIs

- [ ] Card add, edit, delete, visual, page, status (FR-F1–F3).
- [ ] Outstanding and available rules (FR-F4).
- [ ] Convert to EMI, schedule engine, EMI list, delete EMI (FR-F5–F7).
- [ ] Friend's card (FR-F8).

**Done when:** a sample card's outstanding matches 03 §3 by hand calculation.

## Phase 5: investments

- [ ] SIP and lumpsum with auto-posting (FR-G1–G3).
- [ ] Holding cards, update value, stop / resume, delete (FR-G4–G7).
- [ ] Chit fund schedule and payout (FR-G8–G9).
- [ ] Summary and charts (FR-G10).

**Done when:** a past-dated SIP fills in its installments, and returns % matches by hand.

## Phase 6: buckets, goal, monthly balance

- [ ] Buckets (FR-H1–H6) and the dashboard buckets card (FR-E7).
- [ ] Goal popup and the savings vs goal chart (FR-I2–I3, E6).
- [ ] Monthly balance and carry-forward (FR-I1).

**Done when:** the worked example in 03 §5 reproduces exactly.

## Phase 7: import and export

- [ ] Export Excel and PDF everywhere (FR-J1).
- [ ] Template, reading, preview, duplicates, auto-create, grouping, per-account import (FR-J2–J8).

**Done when:** exporting a period and importing it into a fresh login gives the same totals, and re-importing shows all duplicates.

## Phase 8 (v2): split payments, discounts, rewards

- [ ] Discount fields and "saved via offers" (FR-L8.2).
- [ ] Split payment parts, with a sum check (FR-L8.3–L8.4).
- [ ] Rewards: cashback, points, vouchers (FR-L8.1).

**Done when:** a ₹350 recharge with 10% off, paid ₹250 from the wallet and ₹65 from the bank, updates both balances and records ₹35 saved.

## Phase 9 (v2): budget, smart daily average, Expenses tab

- [ ] Budget setup (fixed or item by item) with category ticks (FR-L7.1–L7.2).
- [ ] Daily under / over with running, weekly and monthly savings (FR-L7.3–L7.6).
- [ ] Smart daily average (FR-L3).
- [ ] Expenses tab (FR-L6).

**Done when:** the budget example in 03 §8 reproduces exactly.

## Phase 10 (v2): reminders, loans, challenge, charts

- [ ] In-app reminders and the Upcoming list (FR-L2).
- [ ] Loan EMIs (FR-L1).
- [ ] Daily ₹1 → ₹365 challenge into a bucket (FR-L5).
- [ ] Customisable month counts and the category month picker (FR-L4).

**Done when:** a card bill reminder appears automatically before the bill day, and a challenge tick moves money into the bucket.

## Phase 11: polish and launch

- [ ] Every screen at 375px and 1366px with no sideways scroll; equal card heights.
- [ ] Empty states, confirmations and toasts everywhere.
- [ ] Optional: connect Google Sheets or Drive at the storage adapter.
- [ ] Build and host; update the README and the user guide.

**Done when:** every test in 09 passes.
