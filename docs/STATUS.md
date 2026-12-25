# STATUS (every tool updates this at the end of each run)
Last updated: 2026-12-24 by Claude (O4 done as a patch)

| ID | Task | Owner | State | Files | Checked by | Next |
|---|---|---|---|---|---|---|
| E1 | Python engine, real results.json | Claude chat 5 | DOING | engine/ | | drop results.json in public/data |
| O1 | Scaffold app + money.ts + plan.ts (tests pass) | OxCode | DONE | package.json, package-lock.json, .gitignore, index.html, tsconfig.json, tsconfig.app.json, tsconfig.node.json, vite.config.ts, vitest.config.ts, src/ (main.tsx, App.tsx, App.css, index.css, assets/), src/lib/money.ts, src/lib/plan.ts, public/data/ (copies) | `npx vitest run tests/lib/money.test.ts tests/lib/plan.test.ts` 19/19 pass; `npm run build` clean | O2 |
| O2 | csvMap.ts + costMath.ts + estimate.ts (tests pass) | OxCode | DONE | src/lib/costMath.ts, src/lib/csvMap.ts, src/lib/estimate.ts | `npm test` 52/52 pass (5 files); `npm run build` clean | O3 |
| O3 | Shell + Homepage + Dashboard + budget box | OxCode | DONE | src/App.tsx, src/main.tsx, src/styles.css, src/components/Shell.tsx, src/components/NoData.tsx, src/screens/Homepage.tsx, src/screens/Dashboard.tsx, src/screens/Placeholder.tsx, src/state/appState.tsx, src/data/results.ts, public/data/results.json, package.json (react-router-dom) | `npm test` 52/52 pass; `npm run build` clean | O4 |
| O4 | Analysis + Recommendations + ticks + approval | Claude (patch) | DONE | NEW: src/lib/labels.ts, src/lib/approval.ts, src/components/DecisionBadge.tsx, src/screens/Analysis.tsx, src/screens/Recommendations.tsx, src/screens/screens-o4.css, tests/lib/labels.test.ts, tests/lib/approval.test.ts. TOUCHED: src/state/appState.tsx (ticks + approval state), src/App.tsx (2 routes) | Claude sandbox on a fresh copy of the repo: `npm test` 67/67 pass (7 files), `npm run build` clean, plus a simulated-browser click-through of both screens (not in repo). USER to re-run both commands. | O5 |
| O5 | Decision timeline + Agent activity | OxCode | TODO | | | O6 |
| O6 | Own CSV upload + query estimator screen | OxCode | TODO | | | O7 |
| O7 | Real results.json, polish, build | OxCode | TODO | | | H1 |
| H1 | Import repo, public link | ProjectAAL | TODO | | | QA |
| Q1 | QA run | Fulminare | TODO | | | fixes |

## Open issues
- Groq 8,000 tokens-per-minute limit on the user's plan: CHECK ON THE DAY.
- TOO_SMALL threshold: set by the engine chat (above 5).
- OxCode free run limit, ProjectAAL GitHub import/export: CHECK ON THE DAY.
- FOLDER LAYOUT: the app was built in THIS folder (the editor workspace, one level inside optiagent01/). The pack expects docs/, tests/, public/data/ at the repo root, so example_results.json, model_info.json and optiagent_sample.csv were COPIED into public/data/ (the originals at the folder root were not moved or changed). Before the GitHub import, decide whether this folder is the repo root or the app moves up one level.
- TESTS NEED pool 'vmThreads' (set in vitest.config.ts). This path is stored on disk as decomposed Unicode ("Ta\u0300i lie\u0323\u0302u") while the shell reports it precomposed ("Tài liệu"); Node resolves bare imports to one spelling and relative imports to the other, so the default thread/process pools load @vitest/runner twice and every describe() throws "Cannot read properties of undefined (reading 'config')". Do not delete that setting on this machine.

## Rules for files written by Claude (O4)
- Files listed as Claude (patch) are final. OxCode must NOT refactor or restyle them. Only add what a later task asks for.
- appState.tsx now also holds: tickedIds, toggleTick, approvalStatus (PENDING/APPROVED/REJECTED), approvalDecidedAt, approve(), reject(). setBudgetUsd and setSource reset a decided approval to PENDING (HA-6); toggleTick does the same (HA-3).
- Recommendations.tsx calls checkPlan(... guardRun: true) because sample results are precomputed by Python. For an uploaded own CSV (O6) pass guardRun: false (HA-4: Approve disabled, "Guard and Advisor not run on this file").
- O5 (Decision timeline, Agent activity) can read approvalStatus and approvalDecidedAt from useAppState() and the rule texts from src/lib/labels.ts (ruleText, taskLabel, formatTokens).

## Log (newest first)
- 2026-12-24: O4 DONE by Claude (patch, because OxCode free runs ran out). Analysis (waste table sorted by possible saving, Guard badge and plain-words reason per group, totals row), Recommendations (per-group candidate tables with Guard decision, rule chips, real numbers such as GR-L1 11,220 tokens vs 8,000 per minute and 39 of 120 rows; WARN tick boxes off by default; plan recalculated after every tick; Approve/Reject with HA-1..HA-6; Approve disabled with the budget gap or Guard-not-run reason). 67/67 tests pass, build clean. Next: O5.
- 2026-12-24: O3 DONE. Shell (header: OptiAgent + SYNTHETIC badge + USD|INR toggle with the rate from USD_TO_INR, data line, yellow results.json banner, left nav with the active link), Homepage (prompt hero, Analyze my logs / Cost a query switch, Attach CSV shows only the file name, Try sample data, Download sample CSV) and Dashboard (3 CSS bars on one scale: current 22.42 ACTUAL, only OK 14.43 to 14.49 saving 35% to 36%, all WARN ticked 2.73 to 3.50 saving 84% to 88%; OK/WARN/VETO 7/10/9; advisor UNKNOWN; budget box with level badge and gap). The 4 other screens are placeholders. Currency, source, budget and plan choice live in sessionStorage inside try/catch. react-router-dom added; public/data/results.json copied from example_results.json; src/App.css and src/index.css replaced by one src/styles.css. `npm test` 52/52 pass, `npm run build` clean. Next: O4.
- 2026-12-24: O2 DONE. src/lib/costMath.ts (rowCostUsd, daysSpan both ends counted on the first 10 chars, monthly x30/days, groupCostRange low/high with task overhead + ceil(reasoningShare x output) only when reasoning is true or UNKNOWN, x1.10), src/lib/csvMap.ts (quote-aware parser for CRLF/LF, alias mapping that returns the real header text, row validation with tier/model/number reasons and a stop above 50% rejected, grouping with TOO_SMALL below minRows) and src/lib/estimate.ts (TASK_OVERHEAD, REASONING_SHARE, HIGH_RISK_TASKS, estimateQuery with fit VETO on context window or provider_limit_tpm and UNKNOWN when the window is unknown). All 52 tests pass, build clean. Next: O3.
- 2026-12-24: O1 DONE. Vite react-ts app scaffolded (vite 7.3.8, vitest 4.1.12, @types/node, scripts dev/build/preview/test), .gitignore added, tsconfig for the build includes only src/. src/lib/money.ts (USD_TO_INR 92.3532, INR always ESTIMATED, UNKNOWN on bad input) and src/lib/plan.ts (plan rule, GR-Q1 20% buffer, HA-4/HA-5/HA-6) written. money 6/6 and plan 13/13 pass; csvMap/costMath/estimate fail on missing modules as expected; npm run build clean. Next: O2.
- 2026-12-23: Control Pack written (docs + tests). Nothing built yet.
