# OptiAgent engine (Python 3.11 + pandas). All data is SYNTHETIC.

Run everything from the `engine` folder.

| Goal | Command |
|---|---|
| Install | `pip install pandas` |
| Run tests (no real LLM calls) | `python -m unittest discover -s tests -v` |
| Make results.json from the sample (offline, 0 calls) | `python run.py` |
| Same, with a monthly budget in USD | `python run.py --budget-usd 20` |
| Your own CSV | `python run.py --csv path/to/file.csv` |
| Typed directions (1 LLM call) | `python run.py --mode live --directions "focus on support team, budget Rs 20,000 a month"` |
| First real Groq run (Advisor text, saved in cache) | `python run.py --mode live` |
| Query cost estimate | `python estimate_query.py --task customer_support_reply --text "Reply to a customer..."` |

Output: `out/results.json` and `out/call_log.csv`. UI chat needs `out/results.json` and `data/model_info.json`.

## Live mode (only when you are ready)
1. Copy `.env.example` (in the OptiAgent folder) to `.env`, fill the key and the model name from YOUR Groq page.
2. `python run.py --mode live`. Real calls happen only on a cache miss; total cap 30 (Advisor 6) is saved in `data/llm_cache.json`.
3. Run `python run.py` again: `call_summary.calls` and `cache_hits` must match (0 new calls).
4. Keep `data/llm_cache.json` (no keys, no prompt text inside) so the sample works offline for judges.

## Files
config.py (shared settings) | cost.py | preprocess.py | optimizer.py | guard.py | analyzer.py | advisor.py | cache.py (cache, cap, log, Groq client) | run.py | estimate_query.py | tests/
call_log.csv: `cache_hit` is true (from cache), false (real call) or na (no call was made: offline or cap reached).
