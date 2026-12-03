"""Dump the BKT event log (read-only) to events.csv."""
import pandas as pd
from db import connect

SQL = """
select e.learner_id, e.lesson_id, e.question_id, e.is_correct::int as correct, e.score,
       e.difficulty_level, e.assessment_type, e.mastery_before, e.mastery_after,
       e.predicted_correct_probability as p_logged, e.occurred_at,
       q.question_type
from bkt.bkt_mastery_events e
left join public.questions q on q.question_id = e.question_id
order by e.learner_id, e.lesson_id, e.occurred_at
"""
with connect() as c:
    df = pd.read_sql(SQL, c)
df.to_csv("events.csv", index=False)
print(df.shape)
print(df.question_type.value_counts(dropna=False))
print(df.score.describe())
