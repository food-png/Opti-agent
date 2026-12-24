# TESTS: acceptance numbers (hand-checked on 2026-12-23)
Run: `npm test` (vitest). Test files are in tests/lib/. They read public/data/*.json and optiagent_sample.csv. DO NOT edit a test to make it pass. If you think a test is wrong, stop and say why in STATUS.md.

## Required library files (src/lib/) and API
- money.ts: USD_TO_INR, toInr(usd), formatMoney(usd, currency, withLabel=true), formatRange(low, high, currency)
- plan.ts: groupTask(id), groupTier(id), planTotals(groups, tickedIds), budgetLevel(budgetUsd, low, high), countDecisions(groups), canSelect(candidate), approvalState({planLevel, guardRun, gap}), resetApproval()
- csvMap.ts: parseCsv(text), mapColumns(headers), validateRows(rows, mapping, knownModelIds), groupRows(accepted, minRows)
- costMath.ts: rowCostUsd(inTok, outTok, pricePerMIn, pricePerMOut), daysSpan(timestamps), monthly(total, days), groupCostRange(rows, model, opts)
- estimate.ts: TASK_OVERHEAD, REASONING_SHARE, HIGH_RISK_TASKS, estimateQuery(input, modelFacts)
The exact names, arguments and results are fixed by the tests.

## Key numbers (from public/data/example_results.json)
- Decisions over all 26 candidates: OK 7, WARN 10, VETO 9.
- Plan current 22.4211. Only OK changes: low 14.4322, high 14.4913. All WARN ticked: low 2.7283, high 3.504. (Sums of group numbers differ from the file by 0.0001; tests use a tolerance.)
- Budget levels, only-OK plan: B=10 Insufficient (gap about 4.432); B=14.45 High risk; B=15 Potentially insufficient; B=20 Sufficient. All ticked: B=10 Sufficient. No budget = "Budget not given".
- formatMoney(0.0105): "$0.01" in USD; "₹0.97 (ESTIMATED)" in INR (0.0105 x 92.3532 = 0.9697).
- Cost math: 1200 in / 300 out on gpt-6-luna (0.10 / 0.50 per 1M) = 0.00027.
- Query estimator QE-T1: "Reply to a customer who says their order is late and asks for a refund." (71 chars, customer_support_reply, p50 213, p95 272): input 15 to 24, output 213 to 272. USD per 1,000 queries: groq/openai/gpt-oss-20b 0.08 to 0.14; gpt-6-luna 0.11 to 0.15; gpt-6.1-terra 1.08 to 1.52; gpt-6.2-sol 2.16 to 3.79; gpt-6.3-astra-batch 4.32 to 7.59; gpt-6.3-astra 8.64 to 15.17. QE-T2: add 11,000 extra tokens: only Groq 20B does not fit (VETO).
- Sample CSV: 800 rows, 0 rejected, 30 days (2026-11-01 to 2026-11-30), groups email premium 120, invoice premium 440, support premium 60, support mid 60, code mid 60, contract premium 60.
