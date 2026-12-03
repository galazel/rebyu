# AI evaluation (manuscript Chapter IV, "Evaluation of the AI Components")

Read-only: every connection sets `default_transaction_read_only`. Run from this folder with the
python-backend virtualenv; outputs (`*.csv`, `*_results.json`) are written to the current folder.

| Script | Produces |
|---|---|
| `pull.py` | `events.csv`: the BKT event log with the prediction logged before each answer |
| `bkt_eval.py` (+ `bktem.py`) | Tables 112-115: held-out BKT accuracy, fitted parameters per fold, calibration, mastery bands |
| `irt_eval.py` | Tables 116-118: IRT prediction, calibration, item information, focus plan, label validity |
| `gen_eval.py` | Table 119: structural quality of the question bank by provenance |
| `rag_eval.py [N]` | Table 120: retrieval Hit@k / MRR, N queries per certification (needs Qdrant + local models) |

`bktem.py` is a plain EM (Baum-Welch) BKT fitter: pyBKT 1.4's `fit` fails on NumPy 2.
`bkt_eval.py` takes about 10 minutes (pure-Python EM); `rag_eval.py 40` about 25 minutes on CPU.
