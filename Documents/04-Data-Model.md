# 04 · Data model

Each login's data is one bundle. All dates are stored as `YYYY-MM-DD` (shown as DD-MM-YYYY); timestamps are ISO. Amounts are rupees, rounded to paise.

## Overview

```
User ──1:1── UserData
UserData
 ├── categories[]       (your own; defaults are built in)
 ├── customSubs{}       (your own subcategories per category)
 ├── banks[]  wallets[] (your own; defaults are built in)
 ├── openingBalances{}  (accountId → starting balance)
 ├── cards[]
 ├── emis[]             (card EMI plans)
 ├── investments[]
 ├── buckets[]
 ├── goals[]
 ├── transactions[]     ← single source of truth
 ├── prefs{}
 └── v2: loans[] reminders[] budgets[] challenge{} rewards (in transactions)
```

## User

| Field | Type | Notes |
|---|---|---|
| id | text | Unique |
| name | text | |
| email | text | Lower case, unique |
| passwordHash | text | Never store the plain password |
| createdAt | timestamp | |

## Category

`id, type (expense | income), name, icon, color, custom (true), subcategories[] (defaults only)`

## Bank / Wallet

- **Bank:** `id, name, builtIn?`
- **Wallet:** `id, name, kind (wallet | giftcard), builtIn?`
- **Cash in hand** has the fixed id `cash`.

## Credit card

`id, name, billDay (1–31), limit, openingOutstanding, status (unpaid | partial | paid | overdue), statusAt, theme, createdAt`. **No card number, CVV or expiry.**

## EMI plan (card)

`id, cardId, purchaseTxnId, itemName, principal, tenure, annualRate, fee, startDate, createdAt`

## Investment

| Field | Notes |
|---|---|
| id, name, category | |
| type | `sip` or `lumpsum` |
| amountPaid | Per installment (SIP) or total (lumpsum); for chit funds, the "usual amount" |
| investedAmount | After charges; blank means the same as paid |
| valueAdj | Current value − invested, set by "Update value" |
| startDate, tenureMonths | Tenure blank means it runs until stopped |
| freqMonths | Chit funds: 1, 2, 3, 4, 6 or 12 |
| amounts[] | Chit funds: the amount for each installment |
| payments[] | Imported holdings: `{date, amount, mode, accountId}` |
| skipped[] | SIP installment numbers skipped by deleting them |
| status, stoppedOn | `active` or `stopped` |
| mode, accountId, description, createdAt | |

## Bucket

`id, name, target, icon, note, createdAt`

## Goal entry

`from (YYYY-MM; 0000-00 = all months), mode (amount | percent), value, setAt`

## Transaction (single source of truth)

| Field | Used by | Notes |
|---|---|---|
| id, type | all | type: `income`, `expense`, `transfer`, `bucket` |
| amount, date, description | all | |
| categoryId, subcategory | income / expense | |
| mode | all | `upi`, `bank`, `debit`, `wallet`, `cc`, `cash`, `other` |
| accountId | all | Bank, wallet or card id, or `friend` |
| meta | various | `rechargeFor`, `friendName`, `incomeType`, `giftCardId`, `chitId` |
| toCardId, paymentStatus, outstandingAfter | card bill payment | toCardId may be `friend` |
| emiId, emiIndex, emiInterest | EMI | A purchase has emiId; installments also have emiIndex |
| investmentId, sipIndex, payIndex | investments | |
| bucketId, action | buckets | action: `deposit`, `withdraw`, `spend` |
| auto, imported | | Created by schedule or import |
| createdAt, updatedAt | | |

**Generated entries.** SIP, chit and EMI installments are *generated* from their plans each time the app opens or data changes. Their ids are fixed (for example `sip_<invId>_<k>`, `emi_<planId>_<k>`), so nothing is ever created twice.

## Preferences

`onboarded, demo, theme (stored separately per device)`

## Planned (v2)

| Entity | Fields |
|---|---|
| **Loan** | id, type (car, bike, personal, mobile, ecommerce, home, education, custom), lender, principal, annualRate, tenure, startDate, emiAmount, payMode, payAccountId, status |
| **Reminder** | id, kind (friend, cardBill, recharge, bill, custom), title, amount, dueDate, repeat (none, monthly, every N days), linkedId (card, recharge transaction), friendName, done, snoozedTo |
| **Recharge validity** | On a Mobile Recharge transaction: `meta.validityDays` → works out the expiry for a reminder |
| **Budget** | id, month (YYYY-MM), mode (fixed, items), amount, items[] {name, amount}, categoryIds[] |
| **Challenge** | enabled, startDate, bucketId, sourceMode, sourceAccountId, doneDays[] |
| **Split payment** | On a transaction: `parts[] {mode, accountId, amount}`; the parts add up to the amount |
| **Discount** | On a transaction: `meta.originalAmount`, `meta.discountPct` or `meta.discountAmt` |
| **Reward** | A cashback income transaction with `meta.rewardFor = <txnId>`; points or vouchers in `meta.rewardPoints` / `meta.voucher` |
