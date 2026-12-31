# FinTrack fresh start: development pack

This pack has everything needed to build FinTrack again from scratch, cleanly and in a sensible order. It covers every feature that exists today and the features planned next, written so you always know **what to build, how it should behave, and how to check it's done**.

*Version 1.0 · 31 December 2026*

## What's in the pack

| # | Document | Use it to… |
|---|---|---|
| 00 | Start here (this file) | Understand the pack and the order to work in |
| 01 | Product requirements | Know what FinTrack is, who it's for, and what's in and out of scope |
| 02 | Functional specification | Build each feature: numbered requirements (FR-xxx) with "done when" checks |
| 03 | Business rules and calculations | Get every number right: formulas and worked examples |
| 04 | Data model | Know every record and field the app stores |
| 05 | Screens and navigation | Know every screen, what's on it, and its empty states |
| 06 | Design system | Make everything look and feel consistent |
| 07 | Technical architecture | Set up the project, folder layout and key building blocks |
| 08 | Roadmap and phases | Build in the right order, with a checklist per phase |
| 09 | Test plan | Test each feature before calling it done |
| 10 | Decisions, open questions and glossary | See what's already decided, what still needs an answer, and what terms mean |
| — | FinTrack-Backlog.xlsx | Track every user story, its phase, priority and status, plus test cases |

## How to use it

1. **Read 01** once, so the whole picture is clear.
2. **Settle the open questions in 10** that affect the phase you're about to build.
3. **Follow 08 phase by phase.** For each phase:
   - Read its requirements in **02** and its rules in **03**.
   - Use **04** for the data, **05** for the screens and **06** for the look.
   - Build it using the structure in **07**.
   - Test it with **09**, and tick it off in the Excel backlog.
4. **Don't start the next phase** until the current phase's "done when" checks all pass.

## Golden rules for this build

- **One source of truth.** Every card balance, account balance, investment total and chart is *worked out from the transactions list*. It is never stored separately. That's what keeps every page in sync.
- **Each login's data is separate.** Nothing ever leaks between logins.
- **Show, then build.** For any new screen, make a quick sample image first and agree on it before coding.
- **Test with real clicks** on desktop and phone sizes, and with sample data, before marking anything done.
- **Rupees everywhere.** Indian number style: ₹1,20,000, ₹2.5L, ₹42k.
- **Friendly, plain words.** Warm, encouraging copy, and no jargon on screen.
