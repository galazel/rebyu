"""Structural quality of the question bank and lessons, by provenance class (read-only)."""
import json
import re

import pandas as pd
from db import connect

with connect() as c:
    qs = pd.read_sql("""
      select qu.question_id, qu.question_type, qu.difficulty_level, qu.difficulty_source, qu.question_text,
             coalesce(qu.explanation,'') explanation, mc.certification_id cert,
             qu.question_text like '%%Source: (%%' official
      from questions qu join lessons l on l.lesson_id = qu.lesson_id
      join middle_categories mid on mid.middle_category_id = l.middle_category_id
      join major_categories mc on mc.major_category_id = mid.major_category_id
      where qu.parent_question_id is null and mc.certification_id in (4, 13, 14, 51, 58)""", c)
    ch = pd.read_sql("""select question_id, choice_text, is_correct, coalesce(explanation,'') expl, image_key
                        from choices""", c)
    les = pd.read_sql("""
      select l.lesson_id, l.lesson_component_structure::text s, mc.certification_id cert
      from lessons l join middle_categories mid on mid.middle_category_id = l.middle_category_id
      join major_categories mc on mc.major_category_id = mid.major_category_id
      where mc.certification_id in (4, 13, 14, 51, 58)""", c)

qs["cls"] = qs.apply(lambda r: "P1 official past paper" if r.official else ("P4 AI-generated (certs 51, 58)" if r.cert in (51, 58) else "P3/P4 authored or generated (certs 4, 13, 14)"), axis=1)
mcq = qs[qs.question_type.isin(["MCQ"])]
g = ch[ch.question_id.isin(mcq.question_id)].copy()
g["len"] = g.choice_text.fillna("").str.len()
agg = g.groupby("question_id").agg(n_choices=("is_correct", "size"), n_correct=("is_correct", "sum"),
                                   has_img=("image_key", lambda s: s.notna().any()),
                                   choice_expl=("expl", lambda s: (s.str.len() > 0).mean()))
longest = g.sort_values("len", ascending=False).groupby("question_id").head(1).set_index("question_id").is_correct
ties = g.groupby("question_id").len.apply(lambda s: (s == s.max()).sum() > 1)
agg["correct_is_longest"] = longest & ~ties
mcq = mcq.join(agg, on="question_id")
norm = qs.question_text.str.lower().str.replace(r"source: \(.*$", "", regex=True).str.replace(r"\W+", " ", regex=True).str.strip()
qs["dup_stem"] = norm.duplicated(keep=False) & (norm.str.len() > 20)
# Stem AND options identical (a true repeat, not just a shared question wording).
opts = (ch.assign(t=ch.choice_text.fillna("").str.lower().str.replace(r"\W+", " ", regex=True).str.strip())
        .groupby("question_id").t.apply(lambda s: "|".join(sorted(s))))
sig = norm + "##" + qs.question_id.map(opts).fillna("")
qs["dup_item"] = sig.duplicated(keep=False) & (norm.str.len() > 20)

out = {}
for cls, q in qs.groupby("cls"):
    m = mcq[mcq.cls == cls]
    m_text = m[~m.has_img.fillna(False)]
    out[cls] = {
        "questions": int(len(q)),
        "share_mcq": float((q.question_type == "MCQ").mean()),
        "has_explanation": float((q.explanation.str.len() > 0).mean()),
        "mcq_exactly_one_correct": float((m.n_correct == 1).mean()) if len(m) else None,
        "mcq_four_options": float((m.n_choices == 4).mean()) if len(m) else None,
        "mcq_every_choice_explained": float((m.choice_expl == 1).mean()) if len(m) else None,
        "mcq_correct_is_longest_text_only": float(m_text.correct_is_longest.mean()) if len(m_text) else None,
        "exact_duplicate_stem": float(q.dup_stem.mean()),
        "exact_duplicate_stem_and_options": float(q.dup_item.mean()),
        "difficulty": q.difficulty_level.value_counts(normalize=True).round(3).to_dict(),
        "difficulty_ai_judged": float((q.difficulty_source == "AI_JUDGED").mean()),
    }


m_txt = mcq[~mcq.has_img.fillna(False)]
out["correct_is_longest_by_cert"] = {str(k): {"mcq": int(len(v)), "share": round(float(v.correct_is_longest.mean()), 3)}
                                     for k, v in m_txt.groupby("cert")}


def blocks(s):
    try:
        d = json.loads(s) if s else {}
    except Exception:
        return []
    secs = d.get("sections") if isinstance(d, dict) else d
    out = []
    for sec in secs or []:
        if isinstance(sec, dict):
            out.extend(sec.get("blocks") or sec.get("components") or [sec])
    return out


les["blocks"] = les.s.apply(lambda s: len(blocks(s)))
les["chars"] = les.s.fillna("").apply(lambda s: len(re.sub(r"<[^>]+>|\\[nrt]|[{}\[\]\":,]", " ", s)))
out["lessons"] = {str(k): {"lessons": int(len(v)), "median_blocks": float(v.blocks.median()), "share_ge_3_blocks": float((v.blocks >= 3).mean()),
                          "median_chars": float(v.chars.median())} for k, v in les.groupby("cert")}
json.dump(out, open("gen_results.json", "w"), indent=1, default=str)
print(json.dumps(out, indent=1, default=str))
