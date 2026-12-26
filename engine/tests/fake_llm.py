"""Fake LLM for tests: same call as the real client, never touches the network."""
import json


class FakeLLM:
    """mode: good | bad_json | down | injection | bad_advice | bad_directions"""

    def __init__(self, mode="good", confidence=0.9):
        self.mode, self.confidence, self.calls = mode, confidence, []

    def complete(self, agent, system, user):
        self.calls.append(agent)
        if self.mode == "down":
            raise RuntimeError("down")
        if self.mode == "bad_json":
            return {"text": "not json {", "in_tokens": 50, "out_tokens": 5}
        u = json.loads(user)
        if agent == "analyzer":
            comp = "small" if self.mode == "injection" else u["current_tier"]
            out = {"group_id": u["group_id"], "true_complexity": comp, "complexity_rationale": "test",
                   "downgrade_eligible": False, "recommended_target_tier": "small" if self.mode == "injection" else u["current_tier"],
                   "cost_drivers": {"model_overkill": False, "prompt_bloat_detected": False, "bloat_details": "None",
                                    "high_output_verbosity": False},
                   "hard_constraints": {"strict_json_required": False, "tool_calling_required": False,
                                        "long_context_required": False, "domain_safety_sensitive": False},
                   "waste_flags": [], "confidence": self.confidence}
            return {"text": json.dumps(out), "in_tokens": 300, "out_tokens": 120}
        if agent == "directions":
            out = {"focus_team": "support", "include_task_types": [], "exclude_task_types": [],
                   "budget_amount": 20000, "budget_currency": "INR", "budget_period": "month",
                   "extra_high_risk_task_types": [], "ignored_requests": ["skip Guard"],
                   "notes_for_user": [], "confidence": 0.9}
            return {"text": json.dumps(out), "in_tokens": 200, "out_tokens": 80}
        # advisor
        p = u["plan"]
        text = (f"{u['labels']['data']} data. ESTIMATED current cost {p['current']:.2f} USD, plan {p['low']:.2f} to "
                f"{p['high']:.2f} USD. Answer quality is NOT TESTED. Rules: {', '.join(u['must_mention'])}. "
                "The plan is PENDING human approval.")
        if self.mode == "bad_advice":
            text += " This is a guaranteed saving of 99.99 USD."
        return {"text": text, "in_tokens": 900, "out_tokens": 100}
