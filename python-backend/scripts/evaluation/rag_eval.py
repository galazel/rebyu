"""Retrieval quality of the RAG knowledge base (read-only).

Query    = the stem of a bank question that is NOT an official past paper
Relevant = a retrieved chunk whose metadata.lesson_id is the question's own lesson
Pipeline = production settings: vector search fetch_k=80 -> cross-encoder rerank -> top_k=24
Compares the vector order alone against the reranked order.
"""
import json
import random
import re
import sys
import time
from collections import Counter

from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))  # python-backend
import numpy as np  # noqa: E402

from app.rag.store import load_index  # noqa: E402
from app.rag.retriever import _rerank  # noqa: E402
from db import q  # noqa: E402

PER_CERT = int(sys.argv[1]) if len(sys.argv) > 1 else 60
random.seed(7)

_, rows = q("""
select qu.question_id, qu.question_text, qu.lesson_id, mc.certification_id
from questions qu
join lessons l on l.lesson_id = qu.lesson_id
join middle_categories mid on mid.middle_category_id = l.middle_category_id
join major_categories mc on mc.major_category_id = mid.major_category_id
where qu.parent_question_id is null and qu.question_text not like '%%Source: (%%'
  and mc.certification_id in (4, 13, 14, 51, 58) and length(qu.question_text) between 40 and 1500
""")
by_cert = {}
for r in rows:
    by_cert.setdefault(r[3], []).append(r)

out = {}
meta_kinds = Counter()
for cert, items in sorted(by_cert.items()):
    sample = random.sample(items, min(PER_CERT, len(items)))
    index = load_index(f"cert_{cert}")
    ranks_vec, ranks_rr = [], []
    t0 = time.time()
    for qid, text, lesson, _ in sample:
        query = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", text)).strip()[:1000]
        cands = index.similarity_search(query, k=80)
        for c in cands[:5]:
            m = c.metadata or {}
            meta_kinds["lesson" if m.get("lesson_id") is not None else str(m.get("source_file", "?")).split(":")[0][:20]] += 1
        hit = [int((c.metadata or {}).get("lesson_id") or -1) == lesson for c in cands]
        ranks_vec.append(hit.index(True) + 1 if True in hit else None)
        rr = _rerank(query, cands, 24)
        hit = [int((c.metadata or {}).get("lesson_id") or -1) == lesson for c in rr]
        ranks_rr.append(hit.index(True) + 1 if True in hit else None)

    def summ(ranks, kmax):
        r = [x if x is not None and x <= kmax else None for x in ranks]
        return {
            "Hit@1": np.mean([x == 1 for x in r]),
            "Hit@5": np.mean([x is not None and x <= 5 for x in r]),
            "Hit@24": np.mean([x is not None and x <= 24 for x in r]),
            "MRR@24": np.mean([1 / x if x else 0 for x in r]),
        }
    out[cert] = {"queries": len(sample), "lessons_in_cert": len({i[2] for i in items}),
                 "vector_only": summ(ranks_vec, 24), "reranked": summ(ranks_rr, 24),
                 "seconds": round(time.time() - t0)}
    print(cert, json.dumps(out[cert], default=float), flush=True)

print("top-5 chunk kinds", meta_kinds)
json.dump(out, open("rag_results.json", "w"), indent=1, default=float)
