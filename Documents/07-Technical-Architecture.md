# 07 · Technical architecture

## Recommended stack (same as today's app)

| Need | Choice |
|---|---|
| UI | React 19 + Vite |
| Styling | Tailwind CSS v4, with tokens as CSS variables |
| Components | shadcn/ui-style wrappers on Radix (Dialog, Dropdown, Popover) |
| Charts | Recharts |
| Icons | Lucide React |
| Excel / CSV | SheetJS (xlsx) |
| PDF | jsPDF + jspdf-autotable |
| Routing | React Router (hash routes, so it works as static files) |
| Storage v1 | Browser localStorage, behind one adapter |
| Storage later | Google Sheets or Drive (Apps Script or Sheets API), swapped in at the adapter |

## Folder layout

```
src/
  main.jsx  App.jsx  index.css (tokens)
  lib/
    storage.js      ← the ONLY place that reads/writes data (swap for Sheets later)
    constants.js    ← default categories, banks, wallets, modes, statuses
    finance.js      ← all calculations: totals, balances, cards, EMIs, SIPs, goals, monthly balance
    importer.js     ← template, file reading, row checking, applying an import
    export.js       ← Excel / PDF writers
    utils.js        ← money format, dates, periods
    demo.js         ← sample data
  context/
    AuthContext  ThemeContext  ToastContext
    DataContext     ← every action (save/delete transaction, card, investment, bucket…) and its side effects
  components/
    ui/ (Button, Card, Dialog, Field, Select, Segmented, Menu, Badge, EmptyState)
    Pickers (CategoryGrid, CategoryPicker, AccountPicker, ModeChips, SubcategoryPicker)
    TransactionForm  InvestmentForm  CardParts  BucketParts  ImportDialog  ExportDialog  charts/ …
  pages/
    Auth  Dashboard  Transactions  Investments  Cards  CardDetail  Accounts  Buckets  Settings
    (v2) Expenses  Budget  Reminders  Loans  Challenge
```

## Key building blocks

1. **Single source of truth.** Store transactions and plans. *Work out* every balance, total and chart in `finance.js`. Never store a balance, except a starting balance.
2. **Schedule engine** (`materialize`). Runs after every change and when the app opens. It regenerates SIP, chit, EMI, loan (v2) and challenge (v2) entries from their plans, with fixed ids, up to today.
3. **Actions with side effects in one place** (`DataContext`). For example, saving an Investing expense creates or updates a holding; a card bill payment updates the card's status; deleting an EMI removes its purchase.
4. **Storage adapter.** `getUsers / saveUsers / getSession / loadData(userId) / saveData(userId, data)`. Swap the inside of this file for Google Sheets without touching any screen.
5. **Period helper.** Converts "Last 3 months", "Last year" and so on into start and end dates, used everywhere.
6. **Import pipeline.** read file → match names (record new ones) → check each row → preview → apply in one update.

## Conventions

- Dates are `YYYY-MM-DD` strings in local time. Amounts are rounded to paise.
- Every popup checks its own fields and shows errors under them.
- A component reads data with `useData()` and calls actions; it never writes to storage directly.
- Keep each page under about 300 lines; move shared pieces into components.

## Hosting and backup

- `npm run build` → a static `dist/` folder that can be hosted on Netlify, Vercel, Cloudflare Pages or GitHub Pages.
- Code lives on GitHub (private repo). User data is **not** in the repo.
- Users back up their data with Excel export, until a backend is connected.
