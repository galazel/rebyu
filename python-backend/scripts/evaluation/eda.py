"""Exploratory data analysis of the cleaned pilot data (read-only).

Run after clean.py. Reads events_clean.csv (BKT answers) and the live assessment tables
(learner accounts only), prints the descriptive statistics, writes eda_results.json and
draws the figures into ./figures.
"""
import json
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from db import connect

OUT = Path("figures"); OUT.mkdir(exist_ok=True)
BLUE, ORANGE, INK, INK2, GRID = "#257de0", "#f47230", "#191919", "#666666", "#e6e6e6"
plt.rcParams.update({"font.family": "DejaVu Sans", "font.size": 10, "axes.edgecolor": GRID,
                     "axes.labelcolor": INK2, "xtick.color": INK2, "ytick.color": INK2,
                     "axes.spines.top": False, "axes.spines.right": False, "axes.grid": True,
                     "grid.color": GRID, "grid.linewidth": 0.6, "axes.axisbelow": True})
R = {}
NAMES = {"MCQ": "Multiple choice", "SHORT_ANSWER": "Short answer", "DESCRIPTIVE": "Descriptive",
         "CRITICAL_THINKING": "Programming / diagram", "unknown": "Question deleted",
         "DIAGNOSTIC": "Diagnostic", "KNOWLEDGE_CHECK": "Knowledge check", "LESSON_QUIZ": "Lesson quiz",
         "MIDDLE_EXAM": "Middle exam", "MAJOR_EXAM": "Major exam", "MOCK_EXAM": "Mock exam",
         "EASY": "Easy", "AVERAGE": "Average", "HARD": "Hard",
         "MULTIPLE_ANSWER": "Multiple answer", "GENERATED_QUIZ": "Generated quiz"}


def save(fig, name, title, subtitle=None):
    fig.suptitle(title, x=0.01, ha="left", fontsize=12, fontweight="bold", color=INK)
    if subtitle:
        fig.axes[0].set_title(subtitle, loc="left", fontsize=9, color=INK2, pad=10)
    fig.tight_layout()
    fig.savefig(OUT / name, dpi=160)
    plt.close(fig)


def hbar(series, name, title, subtitle, fmt="{:.0%}", xlabel=None, xmax=None, counts=None):
    s = series[::-1]
    fig, ax = plt.subplots(figsize=(7.5, 0.45 * len(s) + 1.4))
    ax.barh([NAMES.get(i, i) for i in s.index], s.values, color=BLUE, height=0.6)
    for y, v in enumerate(s.values):
        lab = fmt.format(v) + (f"  (n = {counts[s.index[y]]:,})" if counts is not None else "")
        ax.text(v, y, "  " + lab, va="center", fontsize=9, color=INK)
    ax.set_xlim(0, xmax or s.max() * 1.35)
    ax.grid(axis="y", visible=False)
    if xlabel: ax.set_xlabel(xlabel)
    if fmt.endswith("%}"):
        ax.set_xticks([0, .25, .5, .75, 1.0])
        ax.xaxis.set_major_formatter(matplotlib.ticker.PercentFormatter(1.0))
    save(fig, name, title, subtitle)


def rate_table(df, col):
    g = df.groupby(df[col].fillna("unknown")).correct
    return pd.DataFrame({"answers": g.size(), "correct_rate": g.mean().round(3)}).sort_values("answers", ascending=False)


# =============================================================== BKT answer log
df = pd.read_csv("events_clean.csv", parse_dates=["occurred_at"])
order = df.learner_id.value_counts()
alias = {lid: f"L{i}" for i, lid in enumerate(order.index, 1)}  # L1 = most answers
df["learner"] = df.learner_id.map(alias)

R["overview"] = {
    "answers": int(len(df)), "learners": int(df.learner_id.nunique()), "lessons": int(df.lesson_id.nunique()),
    "questions": int(df.question_id.nunique()), "from": str(df.occurred_at.min().date()), "to": str(df.occurred_at.max().date()),
    "correct": int(df.correct.sum()), "wrong": int((1 - df.correct).sum()), "correct_rate": round(df.correct.mean(), 4)}
per_l = df.groupby("learner").agg(answers=("correct", "size"), correct_rate=("correct", "mean"),
                                  lessons=("lesson_id", "nunique")).sort_values("answers", ascending=False)
R["per_learner"] = per_l.round(3).to_dict("index")
R["learner_share_top2"] = round(per_l.answers.iloc[:2].sum() / len(df), 3)
R["per_learner_summary"] = per_l.answers.describe().round(1).to_dict()
for col in ("assessment_type", "difficulty_level", "question_type"):
    R[f"by_{col}"] = rate_table(df, col).to_dict("index")
seq = df.groupby(["learner_id", "lesson_id"]).size()
R["answers_per_learner_lesson"] = {"pairs": int(len(seq)), "median": float(seq.median()), "mean": round(seq.mean(), 1),
                                   "max": int(seq.max()), "share_1": round((seq == 1).mean(), 3),
                                   "share_ge_10": round((seq >= 10).mean(), 3)}
wk = df.set_index("occurred_at").correct.resample("W-MON", label="left", closed="left").agg(["size", "mean"])
R["weekly"] = {str(k.date()): {"answers": int(v["size"]), "correct_rate": None if pd.isna(v["mean"]) else round(v["mean"], 3)}
               for k, v in wk.iterrows()}
R["predicted"] = df.p_logged.describe().round(3).to_dict()
R["mastery_before"] = df.mastery_before.describe().round(3).to_dict()
R["mean_predicted_vs_observed"] = {"mean_predicted": round(df.p_logged.mean(), 3), "observed": round(df.correct.mean(), 3)}

# --- figures
fig, ax = plt.subplots(figsize=(7.5, 3.6))
ax.bar(per_l.index, per_l.answers, color=BLUE, width=0.6)
for x, v in enumerate(per_l.answers):
    ax.text(x, v, f"{v:,}", ha="center", va="bottom", fontsize=8.5, color=INK)
ax.set_ylabel("Answers"); ax.grid(axis="x", visible=False)
save(fig, "fig01_answers_per_learner.png", "Answers per learner",
     f"{len(df):,} answers from {per_l.shape[0]} learners; the two most active gave {R['learner_share_top2']:.0%} of them")

fig, ax = plt.subplots(figsize=(7.5, 3.4))
ax.bar(wk.index, wk["size"], width=5, color=BLUE)
ax.set_ylabel("Answers"); ax.grid(axis="x", visible=False)
fig.autofmt_xdate()
save(fig, "fig02_answers_per_week.png", "Answers per week",
     f"Pilot period {R['overview']['from']} to {R['overview']['to']}")

for col, name, title in (("assessment_type", "fig03_correct_by_assessment.png", "Correct rate by assessment type"),
                         ("difficulty_level", "fig04_correct_by_difficulty.png", "Correct rate by difficulty label (all answers)"),
                         ("question_type", "fig05_correct_by_question_type.png", "Correct rate by question type")):
    t = rate_table(df, col)
    if col == "difficulty_level": t = t.reindex(["EASY", "AVERAGE", "HARD"])
    hbar(t.correct_rate, name, title, f"Overall correct rate {df.correct.mean():.1%}", xmax=1.25, counts=t.answers)

fig, ax = plt.subplots(figsize=(7.5, 3.4))
ax.hist(df.p_logged, bins=np.linspace(0, 1, 21), color=BLUE, edgecolor="white", linewidth=1.5)
ax.set_xlabel("Predicted chance of a correct answer (logged before the answer)"); ax.set_ylabel("Answers")
save(fig, "fig06_predicted_chance.png", "Spread of BKT's predictions", "Every prediction was logged before the learner answered")

fig, ax = plt.subplots(figsize=(7.5, 3.4))
ax.hist(df.mastery_before, bins=np.linspace(0, 1, 21), color=BLUE, edgecolor="white", linewidth=1.5)
for x in (0.40, 0.70, 0.85): ax.axvline(x, color=INK2, linewidth=0.8, linestyle="--")
ax.set_xlabel("Mastery before the answer (dashed lines: Weak | Developing | Good | Mastered)"); ax.set_ylabel("Answers")
save(fig, "fig07_mastery_before.png", "Spread of mastery before each answer")

cal = df.groupby(pd.cut(df.p_logged, np.linspace(0, 1, 11)), observed=True).agg(p=("p_logged", "mean"), o=("correct", "mean"), n=("correct", "size"))
cal = cal[cal.n >= 20]
fig, ax = plt.subplots(figsize=(5.2, 5.0))
ax.plot([0, 1], [0, 1], color=INK2, linewidth=1, linestyle="--", label="Perfect calibration")
ax.plot(cal.p, cal.o, color=BLUE, linewidth=2, marker="o", markersize=7, label="BKT (deployed)")
ax.set_xlim(0, 1); ax.set_ylim(0, 1); ax.set_xlabel("Predicted chance"); ax.set_ylabel("Real correct rate")
ax.legend(frameon=False, loc="upper left")
save(fig, "fig08_bkt_calibration.png", "BKT: predicted vs real", "Groups with at least 20 answers")

bands = pd.cut(df.mastery_before, [-0.01, .40, .70, .85, 1.0], labels=["Weak", "Developing", "Good", "Mastered"])
bt = df.groupby(bands, observed=True).correct.agg(["mean", "size"])
R["bands"] = {str(k): {"answers": int(v["size"]), "correct_rate": round(v["mean"], 3)} for k, v in bt.iterrows()}
fig, ax = plt.subplots(figsize=(7.5, 3.4))
ax.bar(bt.index.astype(str), bt["mean"], color=BLUE, width=0.6)
for x, (v, n) in enumerate(zip(bt["mean"], bt["size"])):
    ax.text(x, v, f"{v:.0%}\n(n = {n:,})", ha="center", va="bottom", fontsize=8.5, color=INK)
ax.set_ylim(0, 1.05); ax.yaxis.set_major_formatter(matplotlib.ticker.PercentFormatter(1.0)); ax.grid(axis="x", visible=False)
ax.set_ylabel("Real correct rate")
save(fig, "fig09_mastery_bands.png", "Real correct rate in each mastery band", "Band = the learner's mastery just before the answer")

# =============================================================== IRT attempt log
with connect() as c:
    it = pd.read_sql("""
      select aq.assessment_attempt_id, a.adaptive, et.exam_type_text as exam_type, aq.theta_before,
             aq.item_information, aq.question_type, qu.difficulty_level, ans.is_correct,
             ans.attempt_answer_id is not null as answered
      from assessment_attempt_questions aq
      join assessment_attempts a on a.assessment_attempt_id = aq.assessment_attempt_id
      join learners lr on lr.learner_id = a.learner_id join users usr on usr.user_id = lr.user_id
      join user_types ust on ust.user_type_id = usr.user_type_id and ust.user_type_text = 'LEARNER'
      left join exams e on e.exam_id = a.exam_id left join exam_types et on et.exam_type_id = e.exam_type_id
      left join questions qu on qu.question_id = aq.source_question_id
      left join assessment_attempt_answers ans on ans.attempt_question_id = aq.attempt_question_id
      where a.status = 'SUBMITTED'""", c)
att = it.groupby("assessment_attempt_id").agg(adaptive=("adaptive", "first"), exam_type=("exam_type", "first"), items=("answered", "size"))
R["irt_attempts"] = {"attempts": int(len(att)), "adaptive": int(att.adaptive.fillna(False).sum()),
                     "items_per_attempt_median": float(att["items"].median()),
                     "by_exam_type": att.groupby([att.exam_type.fillna("?"), att.adaptive.fillna(False)]).size()
                     .rename("n").reset_index().to_dict("records")}
ad = it[it.adaptive.fillna(False) & it.answered & it.theta_before.notna() & it.difficulty_level.isin(["EASY", "AVERAGE", "HARD"])]
R["irt_theta_before"] = ad.theta_before.describe().round(3).to_dict()
R["irt_item_information"] = ad.item_information.describe().round(3).to_dict()
R["irt_served_difficulty"] = ad.difficulty_level.value_counts().to_dict()

fig, ax = plt.subplots(figsize=(7.5, 3.4))
ax.hist(ad.theta_before, bins=np.linspace(-3, 3, 25), color=BLUE, edgecolor="white", linewidth=1.5)
ax.set_xlabel("Ability (θ) before each question  (0 = pass line)"); ax.set_ylabel("Questions")
save(fig, "fig10_irt_ability.png", "IRT: learners' ability when each question was served", f"{len(ad):,} adaptive answers")

fig, ax = plt.subplots(figsize=(7.5, 3.4))
ax.hist(ad.item_information.dropna(), bins=np.linspace(0, 0.25, 26), color=BLUE, edgecolor="white", linewidth=1.5)
ax.axvline(0.25, color=INK2, linestyle="--", linewidth=0.8)
ax.set_xlabel("Information of the served question (most possible = 0.25)"); ax.set_ylabel("Questions")
save(fig, "fig11_irt_item_information.png", "IRT: how much each served question told about the learner",
     f"Median {ad.item_information.median():.3f}")

fixed = it[~it.adaptive.fillna(False) & it.answered & it.difficulty_level.isin(["EASY", "AVERAGE", "HARD"])].copy()
fixed["correct"] = fixed.is_correct.fillna(False).astype(int)
ft = fixed.groupby("difficulty_level").correct.agg(["mean", "size"]).reindex(["EASY", "AVERAGE", "HARD"])
R["fixed_paper_labels"] = {k: {"answers": int(v["size"]), "correct_rate": round(v["mean"], 3)} for k, v in ft.iterrows()}
hbar(ft["mean"], "fig12_labels_on_fixed_papers.png", "Correct rate by difficulty label on fixed papers",
     "Every learner gets the same questions, so the label is the only difference", xmax=1.25, counts=ft["size"])

json.dump(R, open("eda_results.json", "w"), indent=1, default=str)
print(json.dumps({k: R[k] for k in ("overview", "learner_share_top2", "per_learner_summary", "answers_per_learner_lesson",
                                     "mean_predicted_vs_observed", "bands", "irt_attempts", "irt_theta_before",
                                     "irt_item_information", "irt_served_difficulty")}, indent=1, default=str))
for col in ("assessment_type", "difficulty_level", "question_type"):
    print(col, json.dumps(R[f"by_{col}"]))
print("per learner", json.dumps(R["per_learner"]))
print("weekly", json.dumps(R["weekly"]))
print("predicted", R["predicted"]); print("mastery_before", R["mastery_before"])
