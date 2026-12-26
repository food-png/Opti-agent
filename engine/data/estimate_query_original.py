"""Estimate the cost of one typed query. No model is called."""
import csv, json, math
info=json.load(open("model_info.json")); rows=list(csv.DictReader(open("optiagent_sample.csv")))
FX=info["fx"]["usd_inr"]["value"]
TASK={"email_classification":(100,0),"invoice_data_extraction":(200,0),"customer_support_reply":(0,.25),
      "code_generation":(0,1.0),"contract_summarization":(0,.5)}   # overhead tokens, reasoning share
def pct(v,p): v=sorted(v); return v[math.ceil(p*len(v))-1]
def estimate(text,task,extra_tokens=0):
    ov,share=TASK[task]; out=[int(r["output_tokens"]) for r in rows if r["task_type"]==task]
    lo_in=math.ceil(len(text)/5)+extra_tokens; hi_in=math.ceil(len(text)/3)+extra_tokens+ov
    res=[]
    for m in info["models"]:
        pi,po=m["price_in"]["value"],m["price_out"]["value"]
        think=share if m["reasoning"]["value"] in (True,"UNKNOWN") else 0
        hi_out=pct(out,.95)+math.ceil(think*pct(out,.95))
        limit=m["context_window"]["value"]; tpm=m["provider_limit_tpm"]["value"]
        if tpm!="UNKNOWN": limit=min(limit,tpm)
        res.append((m["model_id"],(lo_in*pi+pct(out,.5)*po)/1e6,1.10*(hi_in*pi+hi_out*po)/1e6,hi_in+hi_out<=limit))
    return (lo_in,hi_in),(pct(out,.5),pct(out,.95)),res
if __name__=="__main__":
    q="Reply to a customer who says their order is late and asks for a refund."
    i,o,res=estimate(q,"customer_support_reply"); print(len(q),i,o)
    for m,a,b,fits in res: print(m,f"{a*1000:.4f} {b*1000:.4f} INR {a*1000*FX:.2f} {b*1000*FX:.2f}",fits)
