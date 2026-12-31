# 09 · Test plan

Test with **sample data and a fresh empty login**, on a **desktop (1366px)** and a **phone (375px)**. Use real clicks, not only typing. The Excel backlog has these tests as rows, to tick off.

## How to test

1. Create a fresh login for each test round, and delete it after.
2. Work through the cases for the phase you built.
3. Check numbers against the worked examples in 03.
4. Check light and dark themes, and the phone size.
5. Note any failure with steps to repeat it, fix it, and test again.

## Test cases

| ID | Area | Steps | Expected |
|---|---|---|---|
| T-01 | Login | Register A, add an expense; log out; register B | B sees no data from A |
| T-02 | Login | Register page before login | No personal name shown; placeholder "Your full name" |
| T-03 | Transactions | Add an expense dated 10 days ago | It appears inside its own month, in date order |
| T-04 | Transactions | Expense by UPI without picking a bank | Error "Choose the bank account" |
| T-05 | Accounts | Set HDFC to ₹30,000, then add a ₹500 UPI expense from HDFC | HDFC shows ₹29,500 |
| T-06 | Accounts | ATM withdrawal of ₹2,000 from HDFC | HDFC −₹2,000, Cash +₹2,000 |
| T-07 | Categories | Choose OTT, save without a subcategory | "Which OTT is this for?" |
| T-08 | Categories | Add "Pet care" in login A | Not visible in login B |
| T-09 | Cards | Card limit ₹1,00,000; spend ₹3,000; pay ₹2,000 | Outstanding ₹1,000; available ₹99,000; status follows the payment |
| T-10 | EMI | ₹24,000 purchase, 6-month no-cost EMI | Limit blocked ₹24,000; installments of ₹4,000 from next month |
| T-11 | EMI | Delete that EMI | Plan, installments and purchase removed; limit restored |
| T-12 | Friend CC | Spend ₹500 on Friend's card | Expense +₹500; none of your cards change |
| T-13 | Investments | SIP of ₹5,000 started 3 months ago | 3–4 installments posted right away |
| T-14 | Investments | Update value to invested + ₹2,000 | Returns +₹2,000 and the right % |
| T-15 | Chit fund | 10 installments, every 3 months, #2 = ₹4,620 | Due dates quarterly; #2 posts ₹4,620 |
| T-16 | Chit payout | Record a ₹45,000 payout to HDFC | Investment Income +₹45,000; holding shows "Payout received" |
| T-17 | Buckets | Add ₹3,000 from HDFC, then spend ₹1,000 | HDFC −₹3,000; bucket ₹2,000; total expense unchanged |
| T-18 | Net balance | Recreate the 03 §5 example | Net 15,000 / 17,000 / 12,000 |
| T-19 | Goal | Goal ₹5k, then raise to ₹10k "from this month" | Past months keep ₹5k; the step line shows |
| T-20 | Dashboard | Tap Total expense | Category totals add up to the card |
| T-21 | Dashboard | Compare row heights | Cards in a row are equal height with no empty strip |
| T-22 | Export | Export the month to Excel and PDF | Files have a summary plus every entry |
| T-23 | Import | Import the template with one bad row | Bad row listed with its reason; others imported |
| T-24 | Import | Import the same file again | All rows flagged as duplicates |
| T-25 | Import | Import into Indian Bank with a blank account column | Those rows go to Indian Bank |
| T-26 | Theme | Switch light ↔ dark and reload | Smooth fade; choice kept; no flash |
| T-27 | Phone | Open every page at 375px | No sideways scroll; Transactions list on the first screen |
| T-28 (v2) | Discount | ₹350, 10% off | Records ₹315; saved ₹35 |
| T-29 (v2) | Split | ₹315 = ₹250 wallet + ₹65 bank | Wallet −₹250, bank −₹65; parts must add up |
| T-30 (v2) | Budget | ₹12,000 / 30 days; spend 300, 250, 600 | Running saving 100, 250, 50 |
| T-31 (v2) | Challenge | Switch on, tick day 1 and day 2 | Bucket +₹1, +₹2; source account −₹3 |
| T-32 (v2) | Reminders | Card bill day in 3 days | Appears in Upcoming automatically |
| T-33 (v2) | Recharge | Recharge with 28-day validity | Expiry reminder on day 28 |
| T-34 (v2) | Loans | Bike loan ₹60,000, 12 months, 10% | EMI worked out; posts monthly from the paying account |
| T-35 (v2) | Charts | Choose 9 months | Income / expense / savings chart shows 9 months |
