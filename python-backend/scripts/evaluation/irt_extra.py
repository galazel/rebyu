"""Focus-plan detail and fixed-paper item analysis (read-only); reuses the irt_eval.py queries."""
import json, numpy as np, pandas as pd, warnings
warnings.filterwarnings("ignore")
exec(open("irt_eval.py").read().split("R[\"data\"]")[0])  # reuse the two queries
items["reason"] = items.selection_reason.apply(lambda s: json.loads(s) if isinstance(s, str) else None)
items["focus"] = items.reason.apply(lambda r: r.get("focus") if r else None)
items["pKnown"] = items.reason.apply(lambda r: r.get("pKnown") if r else None)
items["y"] = items.is_correct.fillna(False).astype(int)
cat = items[items.exam_type.isin(["MIDDLE_EXAM","MAJOR_EXAM"]) & items.answered & items.focus.notna()]
print("category exams, by focus:\n", cat.groupby("focus").agg(n=("y","size"), pKnown=("pKnown","mean"), correct=("y","mean")).round(3))
# same attempt only: attempts that contain both kinds
both = cat.groupby("assessment_attempt_id").focus.nunique()
cb = cat[cat.assessment_attempt_id.isin(both[both==2].index)]
print("attempts with both:", cb.assessment_attempt_id.nunique())
print(cb.groupby("focus").agg(n=("y","size"), pKnown=("pKnown","mean"), correct=("y","mean")).round(3))
# first-served pKnown per (attempt, lesson): the plan input
fl = cb.sort_values("display_order").groupby(["assessment_attempt_id","lesson_id"]).head(1)
print("pKnown at first serve of lesson:\n", fl.groupby("focus").pKnown.describe().round(3))
# does a lesson's mastery rise after it was focused? next BKT event outcome later

print("tier share fresh:", items.reason.apply(lambda r: r.get("tier") if r else None).isin(["UNSEEN","NEW_THIS_CYCLE"]).mean())
# corrected item-total on fixed papers
fx = items[~items.adaptive.fillna(False) & items.answered]
fx = fx.assign(tot=fx.groupby("assessment_attempt_id").y.transform("sum"), k=fx.groupby("assessment_attempt_id").y.transform("size"))
fx = fx[fx.k >= 10]
fx["rest"] = (fx.tot - fx.y) / (fx.k - 1)
rows = []
for q, g in fx.groupby("source_question_id"):
    if len(g) >= 5 and g.y.nunique() == 2 and g.rest.nunique() > 1:
        rows.append({"p": g.y.mean(), "r": np.corrcoef(g.y, g.rest)[0,1], "official": bool(g.official.iloc[0]), "n": len(g)})
st = pd.DataFrame(rows)
print("fixed-paper items analysed:", len(st))
if len(st): print(st.groupby("official").agg(items=("p","size"), mean_p=("p","mean"), med_r=("r","median"), low=("r", lambda s:(s<.2).mean()), neg=("r", lambda s:(s<0).mean())).round(3))
