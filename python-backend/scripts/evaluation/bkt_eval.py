"""Predictive accuracy of BKT on held-out data.

Models
  SD      Smart Defaults as deployed: the P(correct) the live service logged
          before each answer (parameters never fitted -> every row is out of sample)
  BKT-G   standard BKT, one parameter set for all lessons, fitted by EM (pyBKT) on train
  BKT-L   standard BKT, one parameter set per lesson, fitted by EM on train
          (lessons unseen in train fall back to BKT-G)
  Base-M  majority/mean: train correct-rate for every row
  Base-K  per-lesson train correct-rate (falls back to Base-M)
  Base-R  learner's own running accuracy on that lesson so far (prior = train mean)

Protocols
  P1  learner-level 5-fold cross-validation (GroupKFold): no learner is in both train and test
  P2  chronological hold-out: train = events before the 80th time percentile, test = after;
      state for test rows is carried through each learner's full earlier history
"""
import json
import warnings

import numpy as np
import pandas as pd
from sklearn.metrics import roc_auc_score, log_loss, brier_score_loss
from sklearn.model_selection import GroupKFold

warnings.filterwarnings("ignore")
import bktem  # noqa: E402
MIN_LESSON_ROWS = 30

EPS = 1e-6
df = pd.read_csv("events_clean.csv", parse_dates=["occurred_at"])  # written by clean.py
df = df.sort_values(["learner_id", "lesson_id", "occurred_at"]).reset_index(drop=True)
df["order_id"] = np.arange(len(df))
df["user_id"] = df.learner_id.astype(str)
df["skill_name"] = df.lesson_id.astype(str)
df["opp"] = df.groupby(["learner_id", "lesson_id"]).cumcount()  # prior attempts on this lesson


def metrics(y, p):
    y = np.asarray(y, int)
    p = np.clip(np.asarray(p, float), EPS, 1 - EPS)
    bins = np.minimum((p * 10).astype(int), 9)
    ece = sum(abs(y[bins == b].mean() - p[bins == b].mean()) * (bins == b).sum() for b in range(10) if (bins == b).any()) / len(y)
    return {
        "n": int(len(y)),
        "AUC": roc_auc_score(y, p) if len(set(y)) == 2 else np.nan,
        "RMSE": float(np.sqrt(np.mean((y - p) ** 2))),
        "LogLoss": log_loss(y, p, labels=[0, 1]),
        "Accuracy": float(np.mean((p >= 0.5) == (y == 1))),
        "ECE": float(ece),
    }


def fit_bkt(train, per_lesson):
    t = train.assign(skill_key=train.lesson_id)
    g = bktem.fit(t, restarts=3, iters=60)
    if not per_lesson:
        return {"global": g}
    per = {}
    for k, d in train.groupby("lesson_id"):
        if len(d) >= MIN_LESSON_ROWS:
            per[k] = bktem.fit(d.assign(skill_key=k), restarts=2, iters=40)
    return {"global": g, "per": per}


def predict_bkt(m, full, per_lesson, fallback=None):
    if not per_lesson:
        d = full.assign(skill_key=full.lesson_id)
        return pd.Series(bktem.predict(d, m["global"]), index=full.order_id)
    d = full.assign(skill_key=full.lesson_id)
    p = bktem.predict(d, lambda k: m["per"].get(k, m["global"]))
    return pd.Series(p, index=full.order_id)


def baselines(train, full):
    mean = train.correct.mean()
    per_k = train.groupby("lesson_id").correct.mean()
    base_k = full.lesson_id.map(per_k).fillna(mean)
    # running accuracy on this learner+lesson before the row, smoothed toward the train mean
    g = full.groupby(["learner_id", "lesson_id"]).correct
    prev_sum = g.cumsum() - full.correct
    base_r = (prev_sum + 2 * mean) / (full.opp + 2)
    return (pd.Series(mean, index=full.order_id),
            pd.Series(base_k.values, index=full.order_id),
            pd.Series(base_r.values, index=full.order_id))


def run(train_idx, test_mask, full):
    train = full.loc[train_idx]
    ml = fit_bkt(train, per_lesson=True)
    mg = {"global": ml["global"]}
    pg = predict_bkt(mg, full, False)
    pl = predict_bkt(ml, full, True, fallback=pg)
    bm, bk, br = baselines(train, full)
    test_ids = full.order_id[test_mask]
    preds = {
        "Smart Defaults (deployed)": full.set_index("order_id").p_logged,
        "BKT fitted, global": pg, "BKT fitted, per lesson": pl,
        "Baseline: train mean": bm, "Baseline: lesson mean": bk, "Baseline: running accuracy": br,
    }
    params = {"global": mg["global"], "lessons_fitted": len(ml["per"])}
    return {k: v.reindex(test_ids) for k, v in preds.items()}, params


results = {}
# ---- P1: learner-level 5-fold CV --------------------------------------------
pooled = {}
gkf = GroupKFold(n_splits=5)
fold_params = []
for k, (tr, te) in enumerate(gkf.split(df, groups=df.learner_id)):
    mask = df.index.isin(te)
    preds, params = run(tr, mask, df)
    fold_params.append({**params["global"], "lessons_fitted": params["lessons_fitted"]})
    for name, p in preds.items():
        pooled.setdefault(name, []).append(p)
y1 = df.set_index("order_id").correct
results["P1"] = {name: metrics(y1.reindex(pd.concat(ps).index), pd.concat(ps)) for name, ps in pooled.items()}

# ---- P2: chronological 80/20 --------------------------------------------------
cut = df.occurred_at.quantile(0.80)
tr = df.index[df.occurred_at < cut]
mask = (df.occurred_at >= cut).values
preds, params2 = run(tr, mask, df)
results["P2"] = {name: metrics(y1.reindex(p.index), p) for name, p in preds.items()}
results["P2_cut"] = str(cut)
results["P2_sizes"] = {"train": int(len(tr)), "test": int(mask.sum()),
                       "test_learners": int(df[mask].learner_id.nunique())}
results["fitted_global_params_P2"] = {**params2["global"], "lessons_fitted": params2["lessons_fitted"]}
results["fitted_global_params_P1_folds"] = fold_params

# ---- Deployed model on all rows (no fitting ever happened) -------------------
results["SD_all"] = metrics(df.correct, df.p_logged)
results["SD_all_by_learner"] = {int(l): metrics(g.correct, g.p_logged) for l, g in df.groupby("learner_id") if len(g) >= 50}
results["SD_by_assessment"] = {a: metrics(g.correct, g.p_logged) for a, g in df.groupby("assessment_type") if len(g) >= 50}
results["SD_by_difficulty"] = {a: {**metrics(g.correct, g.p_logged), "observed_rate": g.correct.mean(), "mean_pred": g.p_logged.mean()}
                               for a, g in df.groupby("difficulty_level")}
results["SD_by_qtype"] = {str(a): metrics(g.correct, g.p_logged) for a, g in df.groupby(df.question_type.fillna("unknown")) if len(g) >= 50}

# ---- logged prediction = Eq.1 applied to the logged prior state? ---------------
G = df.difficulty_level.map({"EASY": .30, "AVERAGE": .25, "HARD": .20}).fillna(.25)
S = df.difficulty_level.map({"EASY": .08, "AVERAGE": .10, "HARD": .15}).fillna(.10)
eq1 = df.mastery_before * (1 - S) + (1 - df.mastery_before) * G
results["eq1_max_abs_diff"] = float((eq1 - df.p_logged).abs().max())

# ---- calibration table (deployed) --------------------------------------------
b = pd.cut(df.p_logged, [0, .1, .2, .3, .4, .5, .6, .7, .8, .9, 1.0], include_lowest=True)
cal = df.groupby(b, observed=True).agg(n=("correct", "size"), mean_pred=("p_logged", "mean"), observed=("correct", "mean"))
results["calibration"] = {str(k): v for k, v in cal.round(3).to_dict("index").items()}

# ---- mastery band vs. next-answer correctness (deployed) ---------------------
bands = pd.cut(df.mastery_before, [-0.01, 0.40, 0.70, 0.85, 1.0], labels=["weak <0.40", "developing 0.40-0.70", "good 0.70-0.85", "mastered >=0.85"])
bt = df.groupby(bands, observed=True).agg(n=("correct", "size"), mean_mastery=("mastery_before", "mean"), observed=("correct", "mean"), mean_pred=("p_logged", "mean"))
results["bands"] = {str(k): v for k, v in bt.round(3).to_dict("index").items()}

# ---- dataset description -------------------------------------------------------
results["data"] = {"events": int(len(df)), "learners": int(df.learner_id.nunique()), "lessons": int(df.lesson_id.nunique()),
                   "correct_rate": float(df.correct.mean()), "from": str(df.occurred_at.min()), "to": str(df.occurred_at.max()),
                   "events_per_learner_lesson_median": float(df.groupby(["learner_id", "lesson_id"]).size().median())}

json.dump(results, open("bkt_results.json", "w"), indent=1, default=float)


def show(title, tab):
    print("\n" + title)
    print(pd.DataFrame(tab).T.round(3).to_string())


show("P1 learner-level 5-fold CV", results["P1"])
show(f"P2 chronological (cut {cut})", results["P2"])
print(results["P2_sizes"])
show("Deployed, by learner", results["SD_all_by_learner"])
show("Deployed, by assessment", results["SD_by_assessment"])
show("Deployed, by difficulty", results["SD_by_difficulty"])
show("Deployed, by question type", results["SD_by_qtype"])
print("\nall", results["SD_all"])
print("\ncalibration\n", cal.round(3))
print("\nbands\n", bt.round(3))
print("\nfitted global P2", results["fitted_global_params_P2"])
print("folds", json.dumps(fold_params, default=float))
print(results["data"])
