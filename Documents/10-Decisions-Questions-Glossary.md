# 10 · Decisions, open questions and glossary

## Decisions already made

| # | Decision | Why |
|---|---|---|
| D1 | Each login's data is completely separate | Privacy |
| D2 | Default categories are shared; your own categories, subcategories, banks and wallets are visible only to you | Personal setup without clutter |
| D3 | Credit card bill payments, and paying a friend's card, are **transfers**, not expenses | No double counting |
| D4 | A friend's card spend is your expense; none of your cards change | It's your spending |
| D5 | Total investments on the dashboard is all-time; net balance carries forward month to month | You asked for lifetime figures |
| D6 | Net balance = income − expense − investments − bucket savings | Buckets are money set aside |
| D7 | Bucket money leaves the source account; spending from a bucket isn't a new expense; early use allowed with a warning | You chose these options |
| D8 | Investment totals use **amount paid**; returns use the **invested amount** (after charges) | Matches real money out and true returns |
| D9 | Goal: each month judged against the goal active then; "from this month onwards" is the default | Honest history |
| D10 | Categories in Record transaction are a tile grid | Every category visible, one tap |
| D11 | Calm neutral design: one teal accent, no violet, glows or gradients, 40px controls | Toned down using the design guide |
| D12 | Import: unknown names are created automatically; duplicates skipped (can be included); investments grouped by description; DD-MM-YYYY dates | You chose these options |
| D13 | Chit funds: pay every N months, a separate amount per installment, payout recorded as Investment Income | You asked for it |
| D14 | Reminders: **inside the app only** | Answered 31 Dec 2026 |
| D15 | Daily challenge: each day's amount **moves into a "Daily challenge" bucket** | Answered 31 Dec 2026 |
| D16 | Monthly budget: **categories you choose** (default stay, food, snacks, groceries, healthy food) | Answered 31 Dec 2026 |
| D17 | Storage starts in the browser behind one adapter; Google Sheets or Drive can be connected later | Works offline now, moves easily later |

## Open questions (answer before the phase that needs them)

| # | Question | Needed for | Suggested answer |
|---|---|---|---|
| Q1 | Should budget savings and overspending carry across weeks within a month (fresh each month), or reset each week? | Phase 9 | Carry within the month; weekly totals just add up each week's days |
| Q2 | Smart daily average: learn from the last 30 days, 90 days or all history? Always leave out rent and EMIs? | Phase 9 | Last 60 days; use the median; always leave out rent, EMIs, investments, transfers |
| Q3 | Split payment with a friend: track that the friend owes you, and remind you? | Phase 8 | Yes, with a "friend owes you" list and an optional reminder |
| Q4 | Loan EMIs: track remaining principal and interest, or only the EMI? | Phase 10 | Track both, like card EMIs |
| Q5 | Which v2 feature first? | Phase 8 onward | Split payments and discounts (they affect every payment), then budget |
| Q6 | Real sign-in (Google) and cloud storage: when? | Phase 11 | After v2 features are stable |
| Q7 | Hosting: Netlify, Vercel or GitHub Pages? | Phase 11 | Netlify (drag and drop) or Vercel (auto deploy from GitHub) |

## Glossary

| Term | Meaning |
|---|---|
| Net balance | Money left after all income, expenses, investments and bucket savings, carried forward month to month |
| Left this month | Income − expense − investments − bucket savings for one month |
| Transfer | Moving money between your own things (for example, paying a card bill); not spending |
| Outstanding | What you owe on a credit card |
| Available limit | Card limit − outstanding |
| EMI | Equal monthly installment for a purchase or loan |
| No-cost EMI | EMI with 0% interest |
| SIP | Systematic investment plan: a fixed amount invested on a set day every month |
| Lumpsum | A one-time investment |
| Chit fund | A group savings scheme paid in installments; one payout is received |
| Payout | The chit amount received |
| Amount paid / invested amount | What left your account / what was actually invested after charges |
| Current value / returns | What the holding is worth today / current − invested |
| Bucket | Money set aside for one purchase, kept apart from savings |
| Savings goal | The amount you aim to have left each month |
| Daily budget | Monthly budget ÷ days in the month (v2) |
| Smart daily average | Your usual everyday spending, learned from history (v2) |
| Split payment | One purchase paid from several sources (v2) |
| Template | The Excel file used to import transactions |
| Duplicate | An import row matching an existing entry's date, type, amount and description |
