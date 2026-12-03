"""IRT, content prioritization, and item-quality metrics from the live log (read-only).

Learner accounts only: administrator and other staff accounts are left out (see clean.py)."""
import json
import warnings

import numpy as np
import pandas as pd
from scipy.stats import spearmanr, pearsonr
from sklearn.metrics import roc_auc_score, log_loss
from db import connect

warnings.filterwarnings("ignore")
EPS = 1e-6
B = {"EASY": -1.5, "AVERAGE": 0.0, "HARD": 1.5}
WORKSPACE = {"DESCRIPTIVE", "PROGRAMMING", "DIAGRAM"}
R = {}


def m(y, p):
    y = np.asarray(y, int); p = np.clip(np.asarray(p, float), EPS, 1 - EPS)
    bins = np.minimum((p * 10).astype(int), 9)
    ece = sum(abs(y[bins == b].mean() - p[bins == b].mean()) * (bins == b).sum() for b in range(10) if (bins == b).any()) / len(y)
    return {"n": int(len(y)), "AUC": roc_auc_score(y, p) if len(set(y)) == 2 else None,
            "RMSE": float(np.sqrt(np.mean((y - p) ** 2))), "LogLoss": log_loss(y, p, labels=[0, 1]),
            "Accuracy": float(np.mean((p >= .5) == (y == 1))), "ECE": float(ece)}


with connect() as c:
    items = pd.read_sql("""
      select aq.attempt_question_id, aq.assessment_attempt_id, a.learner_id, a.exam_id, et.exam_type_text as exam_type,
             a.adaptive, aq.display_order, aq.stage, aq.theta_before, aq.theta_after, aq.item_information,
             aq.selection_reason, aq.lesson_id, aq.question_type, aq.source_question_id,
             qu.difficulty_level, qu.difficulty_source, qu.question_text like '%%Source: (%%' as official,
             ans.is_correct, ans.credit, ans.attempt_answer_id is not null as answered
      from assessment_attempt_questions aq
      join assessment_attempts a on a.assessment_attempt_id = aq.assessment_attempt_id
      left join exams e on e.exam_id = a.exam_id left join exam_types et on et.exam_type_id = e.exam_type_id
      left join questions qu on qu.question_id = aq.source_question_id
      left join assessment_attempt_answers ans on ans.attempt_question_id = aq.attempt_question_id
      join learners lr on lr.learner_id = a.learner_id
      join users usr on usr.user_id = lr.user_id
      join user_types ust on ust.user_type_id = usr.user_type_id and ust.user_type_text = 'LEARNER'
      where a.status = 'SUBMITTED'
    """, c)
    attempts = pd.read_sql("""
      select a.assessment_attempt_id, a.learner_id, a.adaptive, et.exam_type_text as exam_type, a.theta_current, a.theta_se,
             a.percentage, a.item_count, a.answered_count, a.correct_count, a.forfeited
      from assessment_attempts a left join exams e on e.exam_id = a.exam_id left join exam_types et on et.exam_type_id = e.exam_type_id
      join learners lr on lr.learner_id = a.learner_id
      join users usr on usr.user_id = lr.user_id
      join user_types ust on ust.user_type_id = usr.user_type_id and ust.user_type_text = 'LEARNER'
      where a.status = 'SUBMITTED'
    """, c)

R["data"] = {"submitted_attempts": int(len(attempts)), "adaptive_attempts": int(attempts.adaptive.fillna(False).sum()),
             "served_items": int(len(items)), "learners": int(attempts.learner_id.nunique())}
R["exam_types"] = attempts.groupby([attempts.exam_type.fillna("?"), attempts.adaptive.fillna(False)]).size().rename("n").reset_index().to_dict("records")

# ------------------------------------------------------------------ IRT prediction
ad = items[items.adaptive.fillna(False) & items.theta_before.notna() & items.answered & items.difficulty_level.isin(B)].copy()
ad["y"] = np.where(ad.question_type.isin(WORKSPACE), (ad.credit.fillna(0) >= .6).astype(int), ad.is_correct.fillna(False).astype(int))
ad["a"] = np.where(ad.question_type.isin(WORKSPACE), 2.0, 1.0)
ad["b"] = ad.difficulty_level.map(B)
ad["p_irt"] = 1 / (1 + np.exp(-ad.a * (ad.theta_before - ad.b)))
ad["p_b_only"] = 1 / (1 + np.exp(-ad.a * (0 - ad.b)))       # same items, ability ignored
ad["p_theta_only"] = 1 / (1 + np.exp(-(ad.theta_before)))     # ability, difficulty ignored
R["irt"] = {
    "3PL/2PL with theta_before (deployed)": m(ad.y, ad.p_irt),
    "difficulty label only (theta = 0)": m(ad.y, ad.p_b_only),
    "theta only (b = 0)": m(ad.y, ad.p_theta_only),
    "constant (overall correct rate)": m(ad.y, np.full(len(ad), ad.y.mean())),
}
first = ad.sort_values("display_order").groupby("assessment_attempt_id").head(1)
later = ad.drop(first.index)
R["irt_first_vs_later"] = {"first item (theta=0)": m(first.y, first.p_irt), "later items": m(later.y, later.p_irt)}
R["irt_by_exam_type"] = {k: m(g.y, g.p_irt) for k, g in ad.groupby("exam_type") if len(g) >= 50}
cb = pd.cut(ad.p_irt, [0, .2, .4, .6, .8, 1.0], include_lowest=True)
R["irt_calibration"] = {str(k): v for k, v in ad.groupby(cb, observed=True).agg(n=("y", "size"), mean_pred=("p_irt", "mean"), observed=("y", "mean")).round(3).to_dict("index").items()}
R["irt_info_served"] = {"mean": float(ad.item_information.mean()), "median": float(ad.item_information.median()),
                        "share_at_least_0.20": float((ad.item_information >= .20).mean()), "max_possible_a1": 0.25}

# ------------------------------------------------------------------ attempt-level
aa = attempts[attempts.adaptive.fillna(False) & attempts.theta_current.notna() & ~attempts.forfeited.fillna(False)].copy()
aa["rating"] = ((aa.theta_current + 3) / 6 * 100).round()
ok = aa.percentage.notna()
R["irt_attempts"] = {
    "n": int(len(aa)),
    "pearson_rating_vs_percentage": pearsonr(aa.rating[ok], aa.percentage[ok])[0] if ok.sum() > 2 else None,
    "spearman_rating_vs_percentage": spearmanr(aa.rating[ok], aa.percentage[ok])[0] if ok.sum() > 2 else None,
    "theta_se_median": float(aa.theta_se.median()), "theta_se_p10": float(aa.theta_se.quantile(.1)), "theta_se_p90": float(aa.theta_se.quantile(.9)),
    "items_median": float(aa.answered_count.median()),
    "se_by_length": {str(k): float(v) for k, v in aa.groupby(pd.cut(aa.answered_count, [0, 10, 20, 30, 60, 200]), observed=True).theta_se.median().items()},
    "reliability_proxy_1_minus_se2": float(1 - (aa.theta_se ** 2).median()),
}

# ------------------------------------------------------------------ content prioritization (focus plan)
fx = items[items.selection_reason.notna()].copy()
fx["reason"] = fx.selection_reason.apply(lambda s: json.loads(s) if isinstance(s, str) else s)
fx["focus"] = fx.reason.apply(lambda r: r.get("focus"))
fx["pKnown"] = fx.reason.apply(lambda r: r.get("pKnown"))
fx["tier"] = fx.reason.apply(lambda r: r.get("tier"))
cat = fx[fx.exam_type.isin(["MIDDLE_EXAM", "MAJOR_EXAM"])]
per_att = cat.groupby("assessment_attempt_id").agg(n=("focus", "size"), weak=("focus", lambda s: (s == "WEAK").mean()))
R["focus_plan"] = {
    "category_exam_attempts": int(len(per_att)),
    "attempts_with_any_weak_focus": int((per_att.weak > 0).sum()),
    "weak_share_when_focus_active_mean": float(per_att.weak[per_att.weak > 0].mean()) if (per_att.weak > 0).any() else None,
    "weak_share_when_focus_active_median": float(per_att.weak[per_att.weak > 0].median()) if (per_att.weak > 0).any() else None,
    "focus_counts_all_types": fx.focus.value_counts(dropna=False).to_dict(),
    "tier_counts": fx.tier.value_counts(dropna=False).to_dict(),
}
# Did focus items actually land on low-mastery lessons, and were they harder for the learner?
fa = fx[fx.answered & fx.pKnown.notna()].copy()
fa["y"] = fa.is_correct.fillna(False).astype(int)
R["focus_validity"] = {k: {"n": int(len(g)), "mean_pKnown": float(g.pKnown.mean()), "observed_correct": float(g.y.mean())}
                       for k, g in fa.groupby("focus")}

# exposure control: repeat rate of a source question for the same learner
it = items[items.source_question_id.notna()]
dup = it.groupby(["learner_id", "source_question_id"]).size()
R["exposure"] = {"learner_item_pairs": int(len(dup)), "served_more_than_once": float((dup > 1).mean())}

# ------------------------------------------------------------------ item analysis (fixed papers -> no adaptive selection bias)
fixed = items[~items.adaptive.fillna(False) & items.answered & items.difficulty_level.isin(B)].copy()
fixed["y"] = fixed.is_correct.fillna(False).astype(int)
R["label_validity_fixed"] = {
    k: {"n": int(len(g)), "observed_correct": float(g.y.mean())} for k, g in fixed.groupby("difficulty_level")}
# within-learner contrast: logistic regression with learner fixed effects
try:
    from sklearn.linear_model import LogisticRegression
    X = pd.get_dummies(fixed[["difficulty_level", "learner_id"]].astype(str), drop_first=False)
    X = X.drop(columns=["difficulty_level_AVERAGE", X.filter(like="learner_id_").columns[0]])
    lr = LogisticRegression(C=1e6, max_iter=5000).fit(X, fixed.y)
    R["label_logit_fixed"] = {c: float(w) for c, w in zip(X.columns, lr.coef_[0]) if c.startswith("difficulty")}
    R["label_fixed_by_type"] = {f"{t}|{d}": {"n": int(len(g)), "correct": float(g.y.mean())} for (t, d), g in fixed.groupby(["exam_type", "difficulty_level"])}
except Exception as e:  # statsmodels missing
    R["label_logit_fixed"] = str(e)
allans = items[items.answered & items.difficulty_level.isin(B)].copy()
allans["y"] = np.where(allans.question_type.isin(WORKSPACE), (allans.credit.fillna(0) >= .6).astype(int), allans.is_correct.fillna(False).astype(int))
# per-item classical statistics (items with >= 5 responses)
allans["learner_score"] = allans.groupby("assessment_attempt_id").y.transform("mean")
st = []
for qid, g in allans.groupby("source_question_id"):
    if len(g) >= 5 and g.y.nunique() == 2 and g.learner_score.nunique() > 1:
        rest = (g.learner_score * 1)  # attempt score incl. item; small bias, fine for screening
        st.append({"qid": qid, "n": len(g), "p": g.y.mean(), "rpb": np.corrcoef(g.y, rest)[0, 1],
                   "label": g.difficulty_level.iloc[0], "official": bool(g.official.iloc[0]),
                   "ai_judged": g.difficulty_source.iloc[0] == "AI_JUDGED"})
st = pd.DataFrame(st)
if len(st):
    st["flag_low_disc"] = st.rpb < 0.20
    st["flag_negative"] = st.rpb < 0
    R["item_analysis"] = {
        "items_analysed": int(len(st)),
        "by_source": {("official" if k else "non-official"): {"items": int(len(g)), "mean_p": float(g.p.mean()), "median_rpb": float(g.rpb.median()),
                                                              "share_rpb_lt_0.20": float(g.flag_low_disc.mean()), "share_negative": float(g.flag_negative.mean())}
                      for k, g in st.groupby("official")},
        "by_label": {k: {"items": int(len(g)), "mean_p": float(g.p.mean())} for k, g in st.groupby("label")},
        "spearman_label_vs_p": float(spearmanr(st.label.map(B), st.p)[0]),
    }

json.dump(R, open("irt_results.json", "w"), indent=1, default=lambda o: o.item() if hasattr(o, "item") else str(o))
print(json.dumps(R, indent=1, default=lambda o: o.item() if hasattr(o, "item") else str(o)))
