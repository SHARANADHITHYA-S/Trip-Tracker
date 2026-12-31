# SDLC template (from the Trip Tracker practice project)

Reuse this order on the next project. Each step has an output and a sign-off. Do not start the next step before the previous output is approved.

| # | Step | Output | Done when |
|---|------|--------|-----------|
| 1 | Charter | goal, scope, users, constraints, success measures, risks | you can say in two sentences what it is and what it is not |
| 2 | Requirements | register with IDs (FR/NFR), rules written as testable sentences | every rule has an ID and an example with numbers |
| 3 | Process and workflows | state machines, who does what, edge cases | every state has a way in and a way out |
| 4 | Traceability matrix | requirement -> design -> test | no requirement without a test, no test without a requirement |
| 5 | Design pack | architecture, database, API, permissions, screens, operations plan, test plan | a consistency script passes (names, IDs, releases agree) |
| 6 | Decision records (ADRs) | one short file per hard decision | each says what, why, and what was rejected |
| 7 | Build in releases | R1 foundation, then features, each release ends with tests green + a manual check | `npm run verify` and `npm run build` pass; the browser check is written down |
| 8 | Hardening | read-only closed states, backups, consistency check, maintenance mode | restore tested, not just backup taken |
| 9 | Release and operate | setup guide, hosting plan, runbook | someone else could follow it |
| 10 | Retrospective | what was missed, what to change in this template | written within a week |

## Habits that paid off
- **Domain first.** Put the money rules in a library with no database or framework imports; test it with worked examples and random property tests before any screen exists.
- **One rule, one place.** Access decisions in `authorize()`, money maths in `src/domain`, history in `audit()`. Screens call operations; operations call these.
- **Never store what you can compute** (balances, suggestions). Store facts; reverse with a new row instead of editing.
- **Every write is idempotent and audited**, and a failed write leaves nothing behind (one transaction).
- **Tests mirror the written examples.** A test that fails should point at a requirement ID.
- **Record deviations** (`docs/design-deviations.md`) the day they happen; update the design at the next release.
- **Scripted consistency checks** over the documents catch more than re-reading them.

## Folder layout to copy
```
Documents/        charter, requirements, design pack, test plan (versioned folders)
app/
  src/domain      pure rules
  src/server      db access, authorize, audit, operations
  src/app         screens and actions
  db/migrations   numbered SQL, never edited after release
  tests           domain, property, operation and release tests
  docs            ADRs, deviations, setup, hosting
  scripts         backup, schedule, schema checks
```
