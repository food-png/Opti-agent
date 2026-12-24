# OptiAgent: PROJECT BRIEF (read this first, every time)

## What it is
OptiAgent = "Autonomous AI Cost Analyst". It reads AI usage logs, finds waste (simple tasks on premium models), recommends cheaper models or configurations, and shows ESTIMATED cost next to current cost. All data is SYNTHETIC.

## Two parts, two builders
| Part | Who builds | Output |
|---|---|---|
| ENGINE (Python 3.11 + pandas): Preprocessor, Optimizer, Guard, cost math, Analyzer and Advisor (LLM) | Claude chat 5, run by the user | results.json, call_log.csv |
| DASHBOARD (React + TypeScript, desktop only, no backend) | OxCode in this repo | 6 screens that READ results.json and model_info.json |
They share ONLY public/data/results.json and public/data/model_info.json. Shape = docs/CONTRACT.md (LOCKED).

## Hard rules for the dashboard
- No backend. No login. No API key anywhere (not in code, not in files). No external services.
- Desktop only. Same header and left nav on all 6 screens. One hero element per screen. SYNTHETIC badge on every screen.
- Missing field = show the word UNKNOWN. Never crash.
- Labels allowed: SYNTHETIC, ACTUAL, ESTIMATED, UNKNOWN, NOT TESTED, EXAMPLE. ACTUAL on logs; ESTIMATED on candidates, savings, plan, every INR value.
- Never write "guaranteed saving" or "same quality".
- A VETO is never hand-written in the UI. It always comes from results.json (made by Python rules).
- Own CSV uploaded in the browser: only cost math, sorting, budget, USD/INR and query estimator. Show: "Guard and Advisor not run on this file".
- "Try sample data" must work offline from public/data files.
- Approval is only a record in the browser (no backend).
- USD to INR = 92.3532 (FBIL, 21 Dec 2026, via NSE). Keep it in ONE place: src/lib/money.ts.

## Guard in short (done by Python, shown by the UI)
Decisions per candidate: OK / WARN / VETO with rule_ids. Plan budget levels (GR-Q1, B = typed budget, buffer 20%): Sufficient HIGH <= 0.8B; Potentially insufficient HIGH <= B; High risk LOW <= B < HIGH; Insufficient LOW > B (vetoes the whole plan, not each model); no budget = "Budget not given".

## Approval rules (browser)
HA-1 plan stays PENDING until Approve or Reject. HA-2 every WARN change has a tick box, off by default; unticked = keep current. HA-3 after any tick recalculate the plan and re-check the budget level. HA-4 plan Insufficient or Guard not run = Approve disabled, show why (budget: show the gap). HA-5 VETO candidates can never be selected. HA-6 new file or new budget resets to PENDING.

## Hackathon
ForgeHacks ends Dec 27 10:30 PM IST. TARGET: SUBMIT Dec 26 evening IST. Feature freeze Dec 25 night. Judges need: public link without login, public GitHub repo with README, video <= 3 min.

## How every tool works here
1. Read docs/PROJECT_BRIEF.md, CONTRACT.md, UI_SPEC.md, TESTS.md, STATUS.md.
2. Do ONLY the one task you were given. Do not change locked rules or the contract.
3. Run `npm test` and `npm run build`. Show the real output. Never say "done" without it.
4. Update docs/STATUS.md (done, files, next, problems). Then stop.
