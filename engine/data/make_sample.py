"""Builds the SYNTHETIC sample CSV and an EXAMPLE results JSON from the Guard rules (files 04, 05)."""
import csv, json, math, random
from datetime import datetime, timedelta
random.seed(42)
# model facts come from model_info.json (official pages, checked 2026-12-21)
I={x["model_id"]:x for x in json.load(open("model_info.json"))["models"]}
v=lambda m,k: I[m][k]["value"]
M={m:(x["tier"],x["price_in"]["value"],x["price_out"]["value"],x["context_window"]["value"],x["max_output"]["value"]) for m,x in I.items()}
BASE = {"small":"gpt-6-luna","mid":"gpt-6.2-sol","premium":"gpt-6.3-astra"}
RANK = {"small":0,"mid":1,"premium":2}
# task: recommended tier, overhead, reasoning share, high risk
T = {"email_classification":("small",100,0,False), "invoice_data_extraction":("small",200,0,True),
     "customer_support_reply":("mid",0,.25,False), "code_generation":("mid",0,1.0,False),
     "contract_summarization":("premium",0,.5,True)}
# task, tier, rows, input median, output median, team
PLAN = [("email_classification","premium",120,6500,70,"support"),
        ("invoice_data_extraction","premium",440,1200,300,"finance"),
        ("customer_support_reply","premium",60,800,200,"support"),
        ("customer_support_reply","mid",60,800,200,"support"),
        ("code_generation","mid",60,2000,500,"engineering"),
        ("contract_summarization","premium",60,4500,700,"legal")]
def cost(i,o,m): return (i*M[m][1]+o*M[m][2])/1e6
rows=[]
for task,tier,n,mi,mo,team in PLAN:
    long = task=="email_classification"
    for k in range(n):
        i=int(mi*random.uniform(.6,1.45)); o=int(mo*random.uniform(.65,1.4))
        if long:
            i=min(i,9800); o=min(o,100)
            if k==0: i,o=11000,120   # planted long thread (stated in README)
        ts=datetime(2026,11,1)+timedelta(days=k%30,minutes=random.randrange(1440))
        rows.append(dict(timestamp=ts.isoformat(),task_type=task,model_tier=tier,input_tokens=i,output_tokens=o,
          cost_usd=round(cost(i,o,BASE[tier]),8),latency_sec=round(random.uniform(.4,4),2),user_team=team))
rows.sort(key=lambda r:r["timestamp"])
with open("optiagent_sample.csv","w",newline="") as f:
    w=csv.DictWriter(f,fieldnames=rows[0].keys()); w.writeheader(); w.writerows(rows)
def pct(v,p): v=sorted(v); return v[math.ceil(p*len(v))-1]
days=(max(datetime.fromisoformat(r["timestamp"]).date() for r in rows)-min(datetime.fromisoformat(r["timestamp"]).date() for r in rows)).days+1
mon=30/days; groups=[]; plan=dict(current=0,low=0,high=0,if_all_ticked_low=0,if_all_ticked_high=0)
I_=json.load(open("model_info.json"))["models"]; I_={x["model_id"]:x for x in I_}
for task,tier,*_ in PLAN:
    g=[r for r in rows if r["task_type"]==task and r["model_tier"]==tier]; rec,ov,sh,risk=T[task]; n=len(g)
    In=[r["input_tokens"] for r in g]; O=[r["output_tokens"] for r in g]
    cur=sum(r["cost_usd"] for r in g); spread=max(pct(In,.95)/pct(In,.5),pct(O,.95)/pct(O,.5))
    conf="Low" if n<20 or spread>4 else "High" if n>=50 and spread<=2 else "Medium"
    cands=[]
    for m,(mt,pi,po,ctx,mx) in M.items():
        if m==BASE[tier] or RANK[mt]>RANK[tier]: continue
        lo=sum(cost(i,o,m) for i,o in zip(In,O))
        think=sh if v(m,"reasoning") in (True,"UNKNOWN") else 0
        hi=1.10*sum(cost(i+ov,o+math.ceil(think*o),m) for i,o in zip(In,O))  # reasoning is false for all EXAMPLE models
        need=max(In)+ov+max(O)+math.ceil(think*max(O)); ids=[]; d="OK"
        def fire(x,level):
            global d
            ids.append(x)
            if level=="VETO" or d=="OK": d=level
        if need>ctx: fire("GR-C1","VETO")
        elif need>.9*ctx: fire("GR-C2","WARN")
        if max(O)>mx: fire("GR-O1","VETO")
        tpm=v(m,"provider_limit_tpm")
        if tpm!="UNKNOWN" and need>tpm: fire("GR-L1","VETO")
        if task=="invoice_data_extraction" and v(m,"json_mode")!=True: fire("GR-F1","VETO")
        if v(m,"reasoning")=="UNKNOWN": fire("GR-U2","WARN")
        if I_[m]["batch"]: fire("GR-B1","WARN")
        below=RANK[mt]<RANK[rec]
        if risk:
            fire("GR-R1","WARN")
            if n<30 or below: fire("GR-R2","VETO")
        elif below: fire("GR-T1","WARN")
        if conf=="Low": fire("GR-E1","WARN")
        cands.append(dict(model_id=m,cost_low=round(lo*mon,4),cost_high=round(hi*mon,4),decision=d,rule_ids=ids,
          need_tokens=need,window_tokens=ctx,rows_not_fit=sum(i+ov+o+math.ceil(think*o)>(min(ctx,tpm) if tpm!="UNKNOWN" else ctx) for i,o in zip(In,O))))
    c=cur*mon
    good=[x for x in cands if x["cost_high"]<c and x["decision"]!="VETO" and "GR-E1" not in x["rule_ids"]]
    pick=min(good,key=lambda x:(x["decision"]!="OK",x["cost_high"]),default=None)
    lo,hi=(pick["cost_low"],pick["cost_high"]) if pick else (c,c)
    plan["current"]+=c; plan["if_all_ticked_low"]+=lo; plan["if_all_ticked_high"]+=hi
    w=bool(pick) and pick["decision"]=="WARN"; plan["low"]+=c if w else lo; plan["high"]+=c if w else hi   # HA-2: unticked WARN = keep current
    groups.append(dict(group_id=f"{task}__{tier}",n=n,high_risk=risk,confidence=conf,current_usd=round(c,4),
      recommended_model_id=pick["model_id"] if pick else None,candidates=cands))
# task_stats for the query estimator (07): output tokens by task type, all tiers, nearest rank
task_stats={t:dict(n=len(v),output_p50=pct(v,.5),output_p95=pct(v,.95)) for t in T for v in [[r["output_tokens"] for r in rows if r["task_type"]==t]]}
out=dict(meta=dict(data_label="SYNTHETIC",model_info_label="OFFICIAL SOURCES, checked 2026-12-21",currency="USD",rows_used=len(rows),days=days,
  analyzer_source="EXAMPLE fixed rules, no LLM",period="month"),groups=groups,
  plan={k:round(v,4) for k,v in plan.items()},task_stats=dict(label="SYNTHETIC",rule="nearest rank, all tiers",tasks=task_stats),approval=dict(status="PENDING",ticked_high_risk=[]))
json.dump(out,open("example_results.json","w"),indent=1)
print(len(rows),days,out["plan"])
simple=sum(n for t,tr,n,*_ in PLAN if tr=="premium" and T[t][0]=="small"); print("simple on premium",simple/len(rows))
for g in groups: print(g["group_id"],g["n"],g["confidence"],g["current_usd"],g["recommended_model_id"],
  [(x["model_id"],x["decision"],x["rule_ids"],x["cost_low"],x["cost_high"],x["need_tokens"],x["rows_not_fit"]) for x in g["candidates"]])
