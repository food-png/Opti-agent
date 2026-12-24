# CONTRACT: results.json (FLAT shape, LOCKED on 2026-12-23)
Same as the real example (public/data/example_results.json). The engine adds the optional fields. The UI must treat every optional field as possibly missing (show UNKNOWN).

```
meta{data_label, model_info_label, currency, rows_used, days, analyzer_source, period,
     generated_at?, rows_rejected?}
groups[]{group_id ("task__tier"), n, high_risk, confidence, current_usd,
         recommended_model_id (string or null = keep current),
         candidates[]{model_id, cost_low, cost_high, decision ("OK"|"WARN"|"VETO"),
                      rule_ids[], need_tokens, window_tokens, rows_not_fit}}
plan{current, low, high, if_all_ticked_low, if_all_ticked_high,
     budget_usd?, quota_level?, decision?}
approval?{status, ticked_high_risk[], decided_at?}
task_stats?{label, rule, tasks{task: {n, output_p50, output_p95}}}
advisor?{text, source ("LLM"|"TEMPLATE")}
call_summary?{calls, cache_hits}
events?[]{step, agent, group_id, text, decision, rule_ids}
```
- All money in USD, per month. INR is only a display conversion.
- Task = text before "__" in group_id. Current tier = text after "__".
- Plan rule: a group whose recommended candidate is OK uses that candidate's cost; a WARN group uses it ONLY when ticked; otherwise the group keeps current_usd.
- If events[] is missing, the Agent activity screen builds its log from groups (every VETO and WARN candidate, with rule_ids and numbers).

# model_info.json (public/data/model_info.json)
models[]{model_id, tier, batch, price_in{value}, price_out{value}, context_window{value}, max_output{value}, reasoning{value: true|false|"UNKNOWN"}, json_mode, tool_calling, provider_limit_tpm{value: number|"UNKNOWN"}} + fx.usd_inr{value, checked_date}. Each fact is {value, source_url, checked_date}; value "UNKNOWN" = unknown. Prices are USD per 1M tokens.
