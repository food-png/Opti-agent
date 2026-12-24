# UI SPEC: 6 desktop screens
Shared: header (logo "OptiAgent", SYNTHETIC badge, USD|INR toggle + small text "INR is ESTIMATED. Rate 92.3532 (FBIL, 21 Dec 2026)"), left nav (Homepage, Dashboard, Analysis, Recommendations, Decision timeline, Agent activity). Toggle choice kept for the browser session. Under the header: "Data: {meta.data_label}. Rows used: {meta.rows_used}". Yellow banner if results.json is missing: "results.json not found. Showing UNKNOWN." Before data is loaded the 5 data screens show: "No data yet. Go to the Homepage and click Try sample data."

| Route | Screen | Hero | Also on screen |
|---|---|---|---|
| / | Homepage | Prompt box with CSV attach | Switch "Analyze my logs" / "Cost a query"; text area; Attach CSV; "Try sample data" button (sets source = sample, opens Dashboard); "Download sample CSV" (public/data/optiagent_sample.csv); line "SYNTHETIC sample. Results precomputed by the Python engine."; one Guard line; confirm step showing parsed fields |
| /dashboard | Dashboard | Spend vs possible saving: 3 CSS bars (Current ACTUAL; Only OK changes ESTIMATED; All WARN ticked ESTIMATED) with saving % range | OK/WARN/VETO counts; budget box (level badge, gap, ESTIMATED, 20% buffer; plan choice); Advisor note or "Advisor note: UNKNOWN" |
| /analysis | Analysis | Waste table by group (group, n, current tier, current cost ACTUAL, best candidate range ESTIMATED, saving %) | Guard badge + confidence per group |
| /recommendations | Recommendations | Candidate cost comparison per group | Decision + reason (rule_ids, numbers, rows_not_fit) per candidate; WARN tick boxes (off by default); Approve / Reject at the bottom with HA-1..HA-6 |
| /timeline | Decision timeline | Steps for one group: Preprocessor, Analyzer, Optimizer, Guard (highlighted), Advisor, Human approval | Group picker |
| /activity | Agent activity | Log of agent actions with the REAL VETO (Groq 20B on email premium, GR-L1, 39 of 120 rows do not fit) | Rule id + numbers; approval record |

Homepage "Cost a query": text box, task type (keyword guess, editable), extra context tokens, then per-model cost per 1,000 queries in USD and INR (low to high), fit check (VETO if it does not fit), "needs human check" for invoice and contract, and "Answer quality NOT TESTED". No model call. Text is not sent or stored.

Own CSV upload (browser only): flexible columns (see src/lib/csvMap.ts), cost math, sorting, budget, USD/INR, estimator. Message: "Guard and Advisor not run on this file". Over 50% rows rejected = stop with a message.
