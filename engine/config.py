"""Shared settings. One place for the numbers that several files use.
Change a number here, not inside the rule code. (Plan decision E7.)"""

TIER_RANK = {"small": 0, "mid": 1, "premium": 2}

# The CSV has no model name, so "current model" = the base model of the tier.
# Same choice as make_sample.py. Prices are NOT here: they come from model_info.json.
BASE_BY_TIER = {"small": "gpt-6-luna", "mid": "gpt-6.2-sol", "premium": "gpt-6.3-astra"}

# Task table: recommended tier, extra prompt tokens, reasoning share, high risk, needs strict JSON.
# Order here = order of groups in results.json.
TASKS = {
    "email_classification":    dict(rec_tier="small",   overhead=100, share=0.0,  high_risk=False, needs_json=False),
    "invoice_data_extraction": dict(rec_tier="small",   overhead=200, share=0.0,  high_risk=True,  needs_json=True),
    "customer_support_reply":  dict(rec_tier="mid",     overhead=0,   share=0.25, high_risk=False, needs_json=False),
    "code_generation":         dict(rec_tier="mid",     overhead=0,   share=1.0,  high_risk=False, needs_json=False),
    "contract_summarization":  dict(rec_tier="premium", overhead=0,   share=0.5,  high_risk=True,  needs_json=False),
}

TOO_SMALL_ROWS = 30        # group with fewer rows = TOO_SMALL (proposed, waiting for your yes)
MAX_REJECT_SHARE = 0.5     # more than 50% rejected rows = stop (exactly 50% continues)
HIGH_BUFFER = 1.10         # CF-3
CONTEXT_MARGIN = 0.9       # GR-C2
WEAK_EVIDENCE_ROWS = 30    # GR-R2: high-risk group with fewer rows = weak evidence
BUDGET_SUFFICIENT = 0.8    # GR-Q1 buffer 20%

CONF_NUM = {"High": 0.90, "Medium": 0.75, "Low": 0.55}   # rule label -> number
LLM_CALL_BELOW = 0.80      # rule confidence under this = ask the LLM (one call per group)
KEEP_CURRENT_BELOW = 0.70  # confidence under this = keep current, flagged

REAL_CALL_CAP = 30         # total real calls (cache_hit = false)
ADVISOR_CAP = 6
PROMPT_VERSION = "v1"      # change it when a prompt changes: old cache answers stop matching
CALL_LOG_COLUMNS = ["timestamp", "call_id", "agent", "group_id", "model_id", "cache_hit",
                    "input_tokens", "output_tokens", "latency_sec", "status", "error"]
