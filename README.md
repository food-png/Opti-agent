# OptiAgent: Autonomous AI Cost Analyst

OptiAgent reads AI usage logs, finds waste (simple tasks sent to premium models), and shows cheaper models or settings with the **estimated cost next to the current cost**. A rule-based **Predictive Guard** checks every suggestion and can **WARN** or **VETO** it before anything is switched. A human makes the final click.

> **Live demo:** ADD THE PUBLIC LINK HERE BEFORE SUBMITTING
> **Video (3 min):** ADD THE VIDEO LINK HERE BEFORE SUBMITTING
> All data in this repo is **SYNTHETIC** (made up). No real company data, no real bill.

## The problem
Teams send simple tasks (email sorting, invoice reading) to premium models because nobody can see what the other choices would cost. OptiAgent makes that visible, and tells you when a cheaper choice is risky.

## What it does (sample data: 800 requests, 30 days)
| Item | Result | Label |
|---|---|---|
| Current spend | $22.42 per month | ACTUAL (from the synthetic logs) |
| Only changes the Guard calls OK | $14.43 to $14.49 | ESTIMATED |
| Also the WARN changes (you tick each one) | $2.73 to $3.50 | ESTIMATED |
| A real VETO | Groq 20B on email classification: one request needs about 11,220 tokens, the tokens-per-minute limit is 8,000, so 39 of 120 requests do not fit | made by rule GR-L1 |

We never say "guaranteed saving" or "same quality". **Answer quality is NOT TESTED.**

## How it works
```
CSV + typed directions
   -> Preprocessor (code)      checks rows, makes groups
   -> Hybrid Analyzer          code first; an LLM only when the rules are unsure
   -> Optimizer (code)         candidate models with cost ranges
   -> Predictive Guard (code)  OK / WARN / VETO with rule ids and numbers
   -> Advisor (LLM)            explains the result in simple words
   -> Human approval           one final click (a record in the browser)
```
- **No model touches the cost math or the Guard.** Both are plain code, so a VETO always comes from a rule, never from a guess.
- The LLM is used only in the Analyzer (unclear groups, reading typed directions) and the Advisor, capped at about 30 cached calls, all logged in `call_log.csv`.
- Text inside logs or prompts is treated as data. Instructions hidden in it are ignored.
- The Advisor note in the demo was written by an LLM (Groq) in one run on 2026-12-26. Answers are cached, so a re-run makes zero new calls. To run live, copy engine/.env.example to engine/.env and add your own key.

## The 6 screens (desktop)
Homepage, Dashboard (spend vs possible saving, budget box), Analysis (waste table with Guard badge), Recommendations (candidate costs, WARN tick boxes, Approve / Reject), Decision timeline, Agent activity (shows the real VETO).

Also on the Homepage: **Cost a query** (what will this prompt cost on each model, no model call) and **your own CSV** (read in your browser only; flexible column names; "Guard and Advisor not run on this file"). USD / INR toggle (INR is ESTIMATED, rate 92.3532, FBIL, 21 Dec 2026).

## Run it
**Dashboard** (needs Node.js 18 or newer):
```
npm install
npm run dev        # open the address it prints, click "Try sample data"
npm test           # unit tests for the logic
npm run build
```
**Engine** (Python 3.11 + pandas), folder `engine/`:
```
cd engine
py run.py          # reads the sample CSV, writes out/results.json and call_log.csv
```
Copy the new `results.json` into `public/data/` to show it in the dashboard. A re-run uses the cache and makes zero new LLM calls. An API key (optional, for new LLM calls) goes only in a local `.env` file, which is never committed.

## Honest limits
- Quality of the cheaper models is **NOT TESTED**. Guard warns; it does not prove.
- Model prices and limits were read from official pages on 2026-12-21 and may change. Anything without a source is shown as **UNKNOWN**. The Groq 8,000 tokens-per-minute limit is read as the free plan; confirm on your own plan.
- Full Guard and Advisor run only in Python. A CSV you upload in the browser gets cost math, sorting, budget and the query estimator, and no Guard.
- Approval is only a record in your browser. It changes no real system. No backend, no login, no API key in the app.
- The character-to-token ranges (1 token per 3 to 5 characters) are our own rough guess; Hindi, code and other text can differ.

## Labels used everywhere
`SYNTHETIC` made-up data, `ACTUAL` read from the logs, `ESTIMATED` calculated, `UNKNOWN` no official source, `NOT TESTED` answer quality, `EXAMPLE` sample numbers.

## Repo map
`src/` dashboard (React + TypeScript) | `src/lib/` tested logic | `tests/` unit tests | `public/data/` results.json, model_info.json, sample CSV | `engine/` Python engine | `docs/` project brief, contract, tests, status

## Built with
Claude (planning, tests, logic and parts of the dashboard), OxCode (dashboard screens), ProjectAAL (hosting), Fulminare (QA). Model facts from the official OpenAI and Groq pages.
