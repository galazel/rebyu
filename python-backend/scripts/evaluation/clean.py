"""Data cleaning for the Chapter IV evaluation (read-only).

Run after pull.py. Reads events.csv (the raw BKT answer log) and the live assessment
tables, applies each cleaning rule in turn, and writes:

  events_clean.csv     the BKT answer log after cleaning (input of eda.py and bkt_eval.py)
  clean_results.json   every step with the rows it removed or flagged, for BKT and for IRT

Rules (in order):
  1. exact duplicates               same learner, question and timestamp recorded twice
  2. missing required values        learner, lesson, result, prediction, mastery or time missing
  3. impossible values              a probability outside 0..1, a result other than 0/1,
                                    an unknown difficulty or assessment type
  4. not a learner                  answers from an administrator, institution or
                                    department-head account, or from an account that no
                                    longer exists (its role cannot be confirmed)
  Flagged but kept:
  5. question deleted since         the answer is real; only its question type is unknown
  6. partial credit                 typed answers scored between 0 and 1
  Integrity check:
  7. the logged prediction is recomputed from the logged mastery with Equation 1
"""
import json

import numpy as np
import pandas as pd
from db import connect

R = {"bkt": {"steps": []}, "irt": {"steps": []}}


def step(kind, name, before, after, note):
    R[kind]["steps"].append({"step": name, "rows_before": int(before), "removed": int(before - after),
                             "rows_after": int(after), "note": note})


with connect() as c:
    roles = pd.read_sql("""
        select l.learner_id, ut.user_type_text as role
        from learners l left join users u on u.user_id = l.user_id
        left join user_types ut on ut.user_type_id = u.user_type_id""", c)
    items = pd.read_sql("""
      select aq.attempt_question_id, aq.assessment_attempt_id, a.learner_id, a.adaptive, a.forfeited,
             aq.theta_before, aq.question_type, qu.difficulty_level,
             ans.attempt_answer_id is not null as answered
      from assessment_attempt_questions aq
      join assessment_attempts a on a.assessment_attempt_id = aq.assessment_attempt_id
      left join questions qu on qu.question_id = aq.source_question_id
      left join assessment_attempt_answers ans on ans.attempt_question_id = aq.attempt_question_id
      where a.status = 'SUBMITTED'""", c)
    attempts_all = pd.read_sql("select status, count(*) n from assessment_attempts group by 1", c)

role_of = dict(zip(roles.learner_id, roles.role))

# ----------------------------------------------------------------------------- BKT log
raw = pd.read_csv("events.csv", parse_dates=["occurred_at"])
df = raw.copy()
R["bkt"]["raw_rows"] = int(len(raw))
R["bkt"]["missing_by_column"] = {k: int(v) for k, v in raw.isna().sum().items()}

n = len(df); df = df.drop_duplicates(["learner_id", "question_id", "occurred_at"])
step("bkt", "1. Remove exact duplicates", n, len(df), "same learner, question and time recorded twice")

req = ["learner_id", "lesson_id", "correct", "p_logged", "mastery_before", "occurred_at"]
n = len(df); df = df.dropna(subset=req)
step("bkt", "2. Remove rows with a missing required value", n, len(df), ", ".join(req))

ok = (df.p_logged.between(0, 1) & df.mastery_before.between(0, 1) & df.mastery_after.between(0, 1)
      & df.correct.isin([0, 1]) & df.difficulty_level.isin(["EASY", "AVERAGE", "HARD"])
      & df.assessment_type.notna())
n = len(df); df = df[ok]
step("bkt", "3. Remove impossible values", n, len(df), "probabilities outside 0-1, results other than 0/1, unknown labels")

df["role"] = df.learner_id.map(role_of)
excluded = (df[df.role != "LEARNER"].groupby("learner_id").size().rename("answers").reset_index()
            .assign(role=lambda d: d.learner_id.map(role_of).fillna("account deleted")))
n = len(df); df = df[df.role == "LEARNER"]
step("bkt", "4. Remove answers from accounts that are not learners", n, len(df),
     "; ".join(f"{r.role}: {r.answers} answers" for r in excluded.itertuples()))
R["bkt"]["excluded_accounts"] = excluded[["role", "answers"]].to_dict("records")

R["bkt"]["flag_question_deleted"] = int(df.question_type.isna().sum())
part = df.score.notna() & (df.score > 0) & (df.score < 1)
R["bkt"]["flag_partial_credit"] = int(part.sum())
R["bkt"]["partial_credit_marked_correct_at"] = (float(df[part & (df.correct == 1)].score.min())
                                               if (part & (df.correct == 1)).any() else None)

G = df.difficulty_level.map({"EASY": .30, "AVERAGE": .25, "HARD": .20})
S = df.difficulty_level.map({"EASY": .08, "AVERAGE": .10, "HARD": .15})
eq1 = df.mastery_before * (1 - S) + (1 - df.mastery_before) * G
# Before the per-difficulty guess/slip went live (20 Sep 2026), every item used 0.25 / 0.10.
uniform = df.mastery_before * 0.90 + (1 - df.mastery_before) * 0.25
mismatch = (eq1 - df.p_logged).abs() > 0.001
explained = mismatch & ((uniform - df.p_logged).abs() <= 0.001)
R["bkt"]["eq1_match_current_settings"] = int((~mismatch).sum())
R["bkt"]["eq1_match_earlier_uniform_settings"] = int(explained.sum())
R["bkt"]["eq1_unexplained"] = int((mismatch & ~explained).sum())
R["bkt"]["uniform_settings_until"] = str(df.occurred_at[mismatch].max()) if mismatch.any() else None

df = df.drop(columns="role").sort_values(["learner_id", "lesson_id", "occurred_at"])
df.to_csv("events_clean.csv", index=False)
R["bkt"]["clean_rows"] = int(len(df))
R["bkt"]["clean_learners"] = int(df.learner_id.nunique())
R["bkt"]["clean_lessons"] = int(df.lesson_id.nunique())

# ----------------------------------------------------------------------------- IRT log
R["irt"]["attempts_by_status"] = dict(zip(attempts_all.status, attempts_all.n.astype(int)))
it = items.copy()
R["irt"]["raw_rows"] = int(len(it))
it["role"] = it.learner_id.map(role_of)
n = len(it); it = it[it.role == "LEARNER"]
step("irt", "1. Remove questions served to accounts that are not learners", n, len(it), "administrator and other staff accounts")
n = len(it); it = it[it.adaptive.fillna(False)]
step("irt", "2. Keep adaptive attempts only", n, len(it), "fixed papers are analysed separately for the difficulty labels")
n = len(it); it = it[it.answered]
step("irt", "3. Keep answered questions", n, len(it), "a question shown but not answered has no result")
n = len(it); it = it[it.theta_before.notna()]
step("irt", "4. Keep questions with the ability recorded before them", n, len(it), "needed to compute the prediction")
n = len(it); it = it[it.difficulty_level.isin(["EASY", "AVERAGE", "HARD"])]
step("irt", "5. Keep questions with a known difficulty label", n, len(it), "the question still exists and is labelled")
R["irt"]["clean_rows"] = int(len(it))

json.dump(R, open("clean_results.json", "w"), indent=1, default=str)
for k in ("bkt", "irt"):
    print(f"\n{k.upper()}  raw {R[k]['raw_rows']}")
    for s in R[k]["steps"]:
        print(f"  {s['step']:<62} -{s['removed']:>5}  -> {s['rows_after']:>6}   {s['note']}")
print("\nBKT flags: question deleted", R["bkt"]["flag_question_deleted"],
      "| partial credit", R["bkt"]["flag_partial_credit"],
      "| Eq.1 matches: current settings", R["bkt"]["eq1_match_current_settings"],
      "earlier uniform settings", R["bkt"]["eq1_match_earlier_uniform_settings"],
      "unexplained", R["bkt"]["eq1_unexplained"], "(uniform until", R["bkt"]["uniform_settings_until"], ")")
print("missing by column", R["bkt"]["missing_by_column"])
