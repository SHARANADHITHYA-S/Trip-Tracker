# 03 · Business rules and calculations

Every number in FinTrack comes from the transactions list. This document says exactly how.

## 1. What counts as what

| Transaction | Counts as | In Total expense? | Notes |
|---|---|---|---|
| Income | Income | — | |
| Normal expense | Expense | Yes | |
| Investing expense or SIP / chit installment | Investment | No | Shown in Total investments |
| Credit card bill payment | Transfer | No | Lowers the card's outstanding; not counted twice |
| Friend's credit card spend | Expense | Yes | None of your own cards change |
| Paying a friend's card | Transfer | No | |
| EMI purchase (the full amount) | — | No | Blocks the card limit |
| Each EMI installment | Expense | Yes | In the month it falls |
| Money added to a bucket | Bucket savings | No | |
| Purchase paid from a bucket | — | No | Already set aside |
| ATM Withdrawal | Expense | Yes | Also moves bank → cash |

**Totals for a period**

- Total income = sum of income
- Total expense = sum of expenses that count (above)
- Total investments = sum of investing entries
- Bucket savings = deposits − money taken back

## 2. Account balances

**Balance = starting balance + money in − money out**

| Transaction | Effect on accounts |
|---|---|
| Income into an account | + that account |
| Expense by UPI, bank transfer or debit card | − the bank |
| Expense by wallet | − the wallet |
| Expense by cash | − cash in hand |
| Expense by credit card | none (only the card changes) |
| Card bill payment | − the account paid from |
| ATM withdrawal | − the bank, + cash in hand |
| Bucket add | − the source account |
| Bucket take back | + the chosen account |

**Set balance:** starting balance = typed balance − (money in − money out so far).

> **Example.** HDFC has had ₹42,000 in and ₹17,900 out. You type "₹30,000 today". The starting balance is saved as ₹30,000 − ₹24,100 = ₹5,900, so the shown balance is ₹30,000.

## 3. Credit cards

**Outstanding** = starting outstanding + spends (including the EMI purchase principal, plus each EMI's interest and fee) − bill payments.

- If a partial payment was saved with a typed outstanding amount, the balance is reset to that amount at that point.
- **Available** = limit − outstanding.
- **Used %** = outstanding ÷ limit.

**Bill status after a payment:** Paid → Paid · Partially paid → Partially paid · Outstanding → Unpaid. It can also be changed by hand.

**Next bill date** = the next time the bill day comes round. In a short month it falls on the last day.

**Spent this cycle** = card spends since the last bill date. The EMI purchase itself isn't counted; each EMI installment is.

## 4. EMI schedule

- **No-cost EMI:** monthly EMI = principal ÷ tenure.
- **With interest** (reducing balance): EMI = P × r × (1 + r)ⁿ ÷ ((1 + r)ⁿ − 1), where r = annual % ÷ 12 ÷ 100 and n = months.
- **Processing fee:** added to the first installment.
- **First EMI date:** one month after the purchase, on the same day.

> **Example.** ₹24,000 for 6 months, no cost → ₹4,000 a month. The purchase blocks ₹24,000 of the limit straight away.

## 5. Monthly balance and net balance

- **Left this month** = income − expense − investments − bucket savings
- **Net balance** = last month's net balance + left this month

> **Example.**
>
> | Month | Income | Expense | Invested | Bucket | Left | Net |
> |---|---|---|---|---|---|---|
> | Jul | 30,000 | 10,000 | 2,000 | 3,000 | 15,000 | 15,000 |
> | Aug | 30,000 | 24,000 | 2,000 | 2,000 | 2,000 | 17,000 |
> | Sep | 30,000 | 33,000 | 2,000 | 0 | −5,000 | 12,000 |
>
> September's shortfall is covered by what was carried forward.

**On the dashboard**

- The **Net balance** card shows the net balance up to the end of the chosen period.
- The **Total investments** card shows all investments up to the end of the period. Total income and Total expense show the period only.

## 6. Savings goal

- **Goal for a month:** the goal entry that was active in that month. A fixed ₹ amount, or % × that month's income.
- **From this month onwards:** past months keep their goal.
- **Apply to all:** replaces the history.
- **Saved in a month** = left this month. It's green if saved ≥ goal, amber if not.

## 7. Investments

- **SIP dates:** start date + k × frequency (1 month for a SIP; 1–12 months for a chit fund), on the same day of the month. They stop at the tenure, at today, or at the stop date.
- **Invested:**
  - SIP or lumpsum: installments × invested amount per installment.
  - Chit funds and imported holdings: the sum of each payment.
- **Current value** = invested + adjustment. "Update value" sets the adjustment to the typed value − invested, so future installments add on top.
- **Returns** = current − invested. **Returns %** = returns ÷ invested.
- **Charges** = amount paid − invested.

## 8. Monthly budget (v2)

- **Daily budget** = monthly budget ÷ days in the month.
- **Each day:** difference = daily budget − spending in the chosen categories that day.
- **Running saving** = sum of the daily differences so far. An overspent day reduces the running saving first.

> **Example.** ₹12,000 for a 30-day month gives ₹400 a day.
>
> | Day | Spent | Difference | Running saving |
> |---|---|---|---|
> | 1 | 300 | +100 | 100 |
> | 2 | 250 | +150 | 250 |
> | 3 | 600 | −200 | 50 |
>
> Week and month totals add up the differences inside them. (Week carry rule: open question Q1.)

## 9. Discounts and split payments (v2)

- **Amount paid** = original − discount, where discount = original × % or a fixed ₹. "Saved via offers" adds up the discounts.
- **Split:** the parts must add up to the amount paid. Each part follows the account rules in §2. A part paid by a friend doesn't reduce any of your accounts (owed tracking: open question Q3).
- **Cashback** is income into the chosen account, tagged as a reward, linked to the original payment.

## 10. Daily saving challenge (v2)

- **Day N amount** = ₹N. A full year = 365 × 366 ÷ 2 = **₹66,795**.
- **Each tick** = a bucket add of ₹N into the "Daily challenge" bucket, from the chosen account.

## 11. Smart daily average (v2)

- **Average** = the typical daily spend over the look-back window, counting only everyday categories.
- Days with no spending count as zero.
- One-off big items (rent, EMIs, investments, transfers, buckets) are left out.
- Using the middle value (median) of daily totals instead of the plain average keeps a single big day from skewing it. Recommended.

## 12. Import rules

- **Duplicate:** same date, type, amount and description (lower case) as an existing entry or an earlier row in the file.
- **Unknown names** are created only if a row that will actually be imported uses them.
- **Type from category:** an Expense row with category Investing becomes an Investment; with Credit Card Payment it becomes a CC payment.
