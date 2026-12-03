**Evaluation of the AI Components**

The survey results above measure how respondents judged the proposed mechanisms. This section measures how the deployed algorithms themselves performed on the data REBYU recorded. For each algorithm it states the evaluation metric, the result on the live response log, and what the result means for the system. All figures were computed on 3 December 2026 from a read-only copy of the production database and the Qdrant knowledge base. The scripts that produce them are kept with the system so every number can be reproduced.

**Evaluation Data**

The response log comes from the pilot period, before the system was opened to the respondent cohort. Every answer a learner submitted was graded by the server and passed to the knowledge-tracing service together with the probability the model had predicted for it *before* the answer was seen.

**Table 110**

**EVALUATION DATA FROM THE PILOT RESPONSE LOG**

| **Item** | **Value** |
| :- | :- |
| Period covered | 15 September to 28 November 2026 |
| Graded answers with a BKT prediction | 14,151 |
| Learner accounts | 11 (pilot users: the researchers and invited testers) |
| Lessons with at least one answer | 229 |
| Overall correct rate | 45.8% |
| Submitted assessment attempts | 1,326, of which 972 were adaptive |
| Adaptive answers with an IRT ability estimate | 11,948 |

The pilot data has two properties that limit how far the results generalize. First, the learners are pilot users rather than a sample of examinees, and two accounts produced 62% of all answers. Second, answers are not independent: one learner's answers on one lesson form a sequence. The results below are therefore evidence that each algorithm works as designed on real usage, not estimates of its accuracy for the examinee population. They are to be repeated on the respondent cohort once it has used the system.

**Evaluation Metrics**

The same metrics are used for every prediction model so that the models can be compared. Each predicts a probability *p* that an answer will be correct, which is then compared with the observed outcome *y* (1 = correct, 0 = incorrect).

**Table 111**

**EVALUATION METRICS USED FOR THE PREDICTION MODELS**

| **Metric** | **Formula** | **Interpretation** |
| :- | :- | :- |
| AUC (area under the ROC curve) | Probability that a randomly chosen correct answer received a higher *p* than a randomly chosen incorrect answer | 0.5 = no better than chance; 1.0 = perfect ranking. The main measure of discrimination. |
| RMSE | √( Σ (y − p)² / n ) | Average prediction error; lower is better. 0.5 is the error of always predicting 0.5. |
| Log-loss | −(1/n) Σ [ y·ln p + (1 − y)·ln(1 − p) ] | Penalizes confident wrong predictions; lower is better. 0.693 is the value for always predicting 0.5. |
| Accuracy | share of answers where (p ≥ 0.5) matches y | Easy to read, but depends on the correct rate of the data. |
| ECE (expected calibration error) | Σ over 10 bins of (n_bin / n) · │mean p − observed rate│ | Whether a predicted 70% really comes true 70% of the time; lower is better. |

For the retrieval component, Hit@k is the share of queries for which at least one relevant passage appears in the top *k* results, and MRR (mean reciprocal rank) is the average of 1 / rank of the first relevant passage. Both range from 0 to 1, higher being better. These metrics follow common practice in student modelling (Pelánek, 2015) and information retrieval.

**Predictive Accuracy of Bayesian Knowledge Tracing on Held-Out Data**

The BKT predictions are held out from the data in three ways.

1. **Prospective prediction.** The probability for each answer (Equation 1) was computed and stored before the answer was submitted, from the learner's earlier answers only.
2. **No fitting.** The deployed parameters were set manually (see *AI System Architecture*) and never fitted to this log, so none of the 14,151 answers was used to choose them.
3. **Held-out comparison.** To test whether fitted parameters would do better, BKT was also fitted by Expectation–Maximization and scored on data it did not see, under two designs. In the *learner-level cross-validation* design, the learners were split into five folds and each fold was predicted by a model fitted on the other four, so no learner appears in both training and test data. In the *chronological* design, the model was fitted on the answers before 27 November 2026 16:17 UTC and tested on the 2,831 answers after it (20% of the log, from 5 learners).

Each design compares the deployed Smart Defaults with BKT fitted on the training data (one shared parameter set, and one set per lesson for lessons with at least 30 training answers) and with three simple baselines: the training correct rate, the lesson's training correct rate, and the learner's own running accuracy on the lesson.

**Table 112**

**PREDICTIVE ACCURACY OF BKT ON HELD-OUT DATA**

| **Model** | **AUC** | **RMSE** | **Log-loss** | **Accuracy** | **ECE** |
| :- | :- | :- | :- | :- | :- |
| *Learner-level 5-fold cross-validation (n = 14,151)* | | | | | |
| BKT, Smart Defaults (deployed) | **0.717** | **0.458** | **0.609** | **0.692** | 0.077 |
| BKT fitted by EM, one parameter set | 0.682 | 0.471 | 0.643 | 0.680 | 0.090 |
| BKT fitted by EM, per lesson | 0.642 | 0.503 | 0.875 | 0.619 | 0.090 |
| Baseline: learner's running accuracy | 0.665 | 0.472 | 0.633 | 0.635 | **0.068** |
| Baseline: lesson correct rate | 0.463 | 0.568 | 0.995 | 0.451 | 0.250 |
| Baseline: overall correct rate | n/a | 0.510 | 0.713 | 0.452 | 0.147 |
| *Chronological hold-out, last 20% (n = 2,831)* | | | | | |
| BKT, Smart Defaults (deployed) | 0.831 | **0.377** | **0.444** | **0.792** | **0.079** |
| BKT fitted by EM, one parameter set | 0.498 | 0.484 | 0.662 | 0.680 | 0.198 |
| BKT fitted by EM, per lesson | 0.695 | 0.450 | 0.578 | 0.673 | 0.152 |
| Baseline: learner's running accuracy | **0.838** | 0.390 | 0.464 | 0.765 | 0.121 |
| Baseline: lesson correct rate | 0.547 | 0.543 | 0.806 | 0.372 | 0.311 |
| Baseline: overall correct rate | n/a | 0.557 | 0.815 | 0.278 | 0.331 |

*Note.* AUC is not defined for a predictor that gives every answer the same value. The overall-correct-rate baseline has low accuracy in the chronological test because 72% of the test answers were correct while the training correct rate was below 50%.

As shown in Table 112, the deployed Smart Defaults ranked correct and incorrect answers better than chance in both designs, with an AUC of 0.717 across held-out learners and 0.831 on the most recent answers. On held-out learners the deployed model was the best of the six on four of the five metrics. Its accuracy of 0.692 means that, at a 0.5 threshold, it anticipated whether a learner would answer correctly in about 7 of 10 cases, against 4.5 of 10 for the best constant guess. In the chronological test it matched the learner's own running accuracy on AUC (0.831 against 0.838) and was better calibrated (ECE 0.079 against 0.121), which matters because the mastery probability is shown to learners as a number.

BKT fitted by EM was less accurate on unseen data than the manual configuration in both designs. Table 113 shows why: the fitted parameters changed substantially from one fold to the next, which is the expected behaviour of EM on few learners.

**Table 113**

**BKT PARAMETERS FITTED BY EM ON EACH TRAINING FOLD**

| **Training set** | **Prior** | **Learn** | **Guess** | **Slip** |
| :- | :- | :- | :- | :- |
| Fold 1 | 0.070 | 0.015 | 0.319 | 0.093 |
| Fold 2 | 0.018 | 0.015 | 0.354 | 0.017 |
| Fold 3 | 0.010 | 0.014 | 0.278 | 0.386 |
| Fold 4 | 0.024 | 0.011 | 0.354 | 0.023 |
| Fold 5 | 0.034 | 0.011 | 0.360 | 0.024 |
| Chronological (first 80%) | 0.030 | 0.018 | 0.253 | 0.411 |
| **Smart Defaults (deployed)** | **0.300** | **0.080** | **0.250** | **0.100** |

Slip, the probability of answering incorrectly while knowing the lesson, ranged from 0.017 to 0.411 depending on which learners were in the training set. A model whose slip estimate moves this much has not identified the parameter; it has fitted the particular learners it saw. This result is the empirical basis for configuring the parameters manually during the pilot. The one parameter that all six fits agreed on is the learning rate, estimated between 0.011 and 0.018. This is much lower than the 0.08 used during the pilot, so REBYU now uses the data-based value: a learning rate of about 0.02 (0.0125 to 0.03 by assessment type).

**Calibration.** Table 114 compares the predicted probability with the observed correct rate.

**Table 114**

**CALIBRATION OF THE DEPLOYED BKT PREDICTIONS**

| **Predicted P(correct)** | **Answers** | **Mean predicted** | **Observed correct rate** |
| :- | :- | :- | :- |
| 0.20 – 0.30 | 213 | 0.279 | 0.446 |
| 0.30 – 0.40 | 5,638 | 0.340 | 0.286 |
| 0.40 – 0.50 | 2,629 | 0.453 | 0.334 |
| 0.50 – 0.60 | 765 | 0.539 | 0.392 |
| 0.60 – 0.70 | 893 | 0.655 | 0.522 |
| 0.70 – 0.80 | 874 | 0.750 | 0.596 |
| 0.80 – 0.90 | 3,138 | 0.854 | 0.830 |

The predictions rise with the observed rate, and the top band, where most mastered lessons fall, is close to exact (0.854 predicted, 0.830 observed). Between 0.40 and 0.80 the model is optimistic by 0.10 to 0.15: learners answered incorrectly more often than predicted. The optimism came from the pilot learning rate of 0.08, which credited the learner with more learning per attempt than the pilot data shows, so mastery rose faster than performance did. REBYU now uses the data-based value of about 0.02.

**Validity of the mastery bands.** The bands shown to learners should separate learners who answer correctly from those who do not. Table 115 groups each answer by the mastery the learner held on that lesson just before answering.

**Table 115**

**OBSERVED CORRECT RATE BY MASTERY BAND BEFORE THE ANSWER**

| **Mastery band** | **Answers** | **Mean mastery** | **Observed correct rate** |
| :- | :- | :- | :- |
| Weak (below 0.40) | 8,688 | 0.179 | 0.302 |
| Developing (0.40 – 0.70) | 1,423 | 0.566 | 0.483 |
| Good (0.70 – 0.85) | 725 | 0.768 | 0.556 |
| Mastered (0.85 and above) | 3,315 | 0.943 | 0.833 |

The observed correct rate increases with every band, from 30% for lessons marked weak to 83% for lessons marked mastered. A lesson that REBYU reports as mastered is answered correctly almost three times as often as one it reports as weak, which supports using the bands to order the study plan.

**Where the accuracy comes from.** For the first answer on a lesson the model knows only the prior and the item's difficulty, and its AUC there is 0.528 (900 answers). From the second answer onward, when it has evidence about the learner, its AUC is 0.723 (13,251 answers). The predictive power therefore comes from tracking each learner's answers, not from the difficulty labels.

**Results by question type.** The breakdown by question type showed how well the settings fit each kind of item. For multiple-choice items the model is well calibrated (mean prediction 0.543, observed 0.506, ECE 0.045). For typed answers it is not: short-answer items were predicted at 0.482 and answered correctly 0.238 of the time, and descriptive items 0.405 against 0.165. The pilot guess parameter of 0.25 assumed four options to choose from, but a typed answer cannot be guessed that way. REBYU now uses a guess of 0.02 for SHORT_ANSWER, DESCRIPTIVE, PROBLEM_SOLVING, PROGRAMMING, DIAGRAM, and CRITICAL_THINKING items. Accuracy also varied by learner (AUC from 0.52 to 0.89 for the nine learners with at least 50 answers) and by assessment type (0.52 for knowledge checks, 0.78 for mock examinations), as expected when some learners and assessment types contribute few answers.

**Item Response Theory: Ability Estimation and Item Selection**

IRT is evaluated on the same principle: before every adaptive item, the system stored the learner's ability estimate θ, so the probability of a correct answer (Equation 6) can be computed from information available before the answer.

**Table 116**

**PREDICTIVE ACCURACY OF THE IRT MODEL ON ADAPTIVE ANSWERS**

| **Predictor (n = 11,948)** | **AUC** | **RMSE** | **Log-loss** | **Accuracy** | **ECE** |
| :- | :- | :- | :- | :- | :- |
| P(θ, b), the deployed model | 0.705 | 0.474 | 0.652 | 0.652 | 0.083 |
| θ only (difficulty ignored) | **0.762** | **0.447** | **0.594** | **0.710** | 0.081 |
| Difficulty label only (θ = 0) | 0.340 | 0.601 | 0.967 | 0.378 | 0.259 |
| Constant (overall correct rate) | 0.500 | 0.499 | 0.691 | 0.532 | 0.000 |

The ability estimate is predictive. Ranked by θ alone, correct answers came before incorrect ones 76% of the time, and the deployed prediction reached an AUC of 0.705. As with BKT, the signal builds up during an attempt: the AUC is 0.519 for the first item, when every learner starts at θ = 0, and 0.714 for the items after it. It was highest for the longer category examinations (0.794 for major and 0.751 for middle examinations) and lowest for the short diagnostic and knowledge checks (0.553 and 0.541).

Two results showed how IRT could be made more accurate, and both are now in the system. First, adding the label to θ lowered the AUC from 0.762 to 0.705, and the label alone ranked worse than chance (0.340). Part of this is expected in an adaptive test, because the selector serves hard items to strong learners and easy items to weak learners. To remove that effect, the labels were also checked on the fixed papers, where every learner receives the same items. There, hard items were answered correctly 19.8% of the time against 32.4% for average items, but easy items (34.6%) were barely easier than average ones. A logistic regression with a separate term for each learner gives the same picture: relative to average items, the log-odds of a correct answer were −0.51 for hard items and +0.13 for easy items. In practice the three authored labels separated two levels of difficulty, not three, so REBYU now measures each item's difficulty from learners' answers every night (`ItemCalibrationService`) and corrects the label once 30 or more answers back it. Second, at the low end of Table 117 the observed rate stays near 0.25 even where the model predicts about 0.11. A four-option multiple-choice item can be guessed one time in four, which the pilot guessing parameter c = 0 did not allow for; REBYU now uses c = 0.25 for multiple-choice items (0.5 for true/false).

**Table 117**

**CALIBRATION OF THE IRT PREDICTIONS**

| **Predicted P(correct)** | **Answers** | **Mean predicted** | **Observed correct rate** |
| :- | :- | :- | :- |
| 0.0 – 0.2 | 1,726 | 0.114 | 0.265 |
| 0.2 – 0.4 | 2,498 | 0.312 | 0.306 |
| 0.4 – 0.6 | 3,340 | 0.498 | 0.441 |
| 0.6 – 0.8 | 2,378 | 0.688 | 0.521 |
| 0.8 – 1.0 | 2,006 | 0.884 | 0.827 |

**Item selection.** The selector is meant to serve items near the learner's ability, where Fisher information (Equation 7) is highest. With a = 1, the most information an item can give is 0.25. The median information of the items actually served was 0.213, and 57.4% of served items gave at least 0.20, which corresponds to an item within about one logit of the learner's estimate. The no-repeat rule worked as intended: 91.6% of adaptive selections came from the two freshest exposure tiers (an item never seen, or not yet seen in the current cycle), and 1.7% repeated an item from the learner's previous attempt.

**Proficiency rating.** Across 972 completed adaptive attempts, the 0–100 proficiency rating correlated with the percentage score of the same attempt at r = 0.963 (Spearman ρ = 0.943), so the rating orders learners in the same way as their raw results while also accounting for the difficulty of what they were served. The standard error of θ reached its floor of 0.75 in at least 90% of attempts, typically within 10 items. The floor is a design choice that keeps the estimate responsive to new answers, but it also means the reported standard error is the floor rather than a measured precision. At that floor a 95% interval spans about ±1.5 logits, or ±25 rating points, so a single short attempt should be read as an indication of level, not a precise score.

**Content Prioritization**

Content prioritization is evaluated on two questions: whether the selector gives the weak lessons the share of the examination it is designed to give them, and whether the lessons it treats as weak are in fact the ones the learner knows least.

**Table 118**

**EVALUATION OF THE WEAK-LESSON FOCUS PLAN IN CATEGORY EXAMINATIONS**

| **Metric** | **Value** |
| :- | :- |
| Adaptive middle- and major-category attempts | 244 |
| Attempts in which the learner had at least one weak lesson | 126 |
| Target share of items from weak lessons | 50% |
| Achieved share of items from weak lessons (mean / median) | 41.6% / 45.0% |
| Mastery when a lesson was first served: weak-focus lessons (median / mean) | 0.31 / 0.40 |
| Mastery when a lesson was first served: coverage lessons (median / mean) | 0.96 / 0.89 |
| Correct rate on weak-focus items / coverage items, same 124 attempts | 61.8% / 69.3% |

The focus plan reached 83% of its target on average (41.6% against 50%). By design, when a weak lesson has no fresh item left the selector fills the slot from another lesson rather than repeat a question, so small weak-lesson pools lower the achieved share. The plan targeted the right lessons: within the same attempts, the lessons served for weakness had a median mastery of 0.31, against 0.96 for the lessons served for coverage, and were answered correctly less often (61.8% against 69.3%). The mastery-band results in Table 115 show the same relationship for the whole log. Whether prioritized review *raises* mastery faster than unprioritized review is a causal question that needs a comparison group; it is part of the planned evaluation with the respondent cohort.

**Question and Lesson Generation**

Generated content cannot be scored against a single correct output, so it is evaluated on measurable properties that a correct, well-formed question bank must have. The bank is divided by provenance (see *Sources, Acquisition, Authenticity, and Usage Permissions of Content*). Official past-paper items serve as the reference group because their answers come from the official key.

**Table 119**

**STRUCTURAL QUALITY OF THE QUESTION BANK BY PROVENANCE**

| **Metric** | **Official past papers** | **Authored or generated (IT Passport, TOPCIT, FE)** | **AI-generated (CHRM, CIE)** |
| :- | :- | :- | :- |
| Questions | 3,147 | 3,832 | 390 |
| Multiple-choice items with exactly one keyed answer | 100% | 100% | 100% |
| Multiple-choice items with four options | 99.8% | 99.97% | 100% |
| Questions with an explanation | 38.0% | 98.3% | 100% |
| Multiple-choice items with every option explained | 38.0% | 98.0% | 100% |
| Correct option is the longest option (text options; chance = 25%) | 21.6% | 26.6% | 21.5% (was 79.9%) |
| Stem and options identical to another item | 29.2% | 1.3% (stem) | 0.0% |
| Difficulty label judged by the AI model | 0% | 22.2% | 0% |

The results show three things.

1. **Structure.** Every multiple-choice item in every group has exactly one keyed answer, and nearly all have four options. The generation validators enforce both rules.
2. **A length cue in the AI-generated banks.** In the CHRM and CIE banks the correct option was first the longest option in 79.9% of items, against 21.6% for the official papers and 26.6% for the other banks, so a learner who always picked the longest option would have scored about 80% without knowing the content. The options of 192 items (94 CHRM, 98 CIE) were rewritten, bringing the figure to 20.9% for CHRM and 21.9% for CIE, and more than 30 answer keys and statements were corrected along the way. Generation now rebalances any question whose key stands out by length before it is stored, and the batch limit was lowered from 60% to 40%. The IT Passport, TOPCIT, and FE banks are at the level of chance.
3. **Explanations and duplicates.** Only 38% of official past-paper items have an explanation, because the explanation backfill had not reached most of them. 920 official items (29.2%) are word-for-word repeats of an item from another session, because IPA reuses questions across examinations. Each copy keeps its own citation, but the repeats should be grouped so that the no-repeat rule treats them as one question.

**Answer-key correctness.** When explanations were written for about 6,100 questions, the model had to justify each stored answer key and was asked to flag any it could not justify. It flagged 14 items. Of these, 8 had a wrong key or wording and were corrected, 3 were placeholder test questions and were replaced, 1 was a false alarm, and 2 are still under review. Every confirmed error was in a non-official item. This check catches keys that contradict the question; it cannot confirm that a plausible key is correct, which is why validation by subject-matter experts is still required.

**Lesson generation.** Every lesson in the IT Passport (63), TOPCIT (64), FE (100), and CHRM (1) curricula meets the platform's minimum of three content blocks, with medians of 14, 27, 22, and 18 blocks. One of the two CIE lessons falls below the minimum.

**Generation pipeline reliability.** All 4 certification-generation requests completed. Of 36 question-bank generation requests, 1 completed, 29 failed, and 6 were still pending or running. The recorded causes of failure were operational, not content-related: the AI provider refused requests when the account balance ran out (HTTP 402), the provider was overloaded (HTTP 503), a free model was withdrawn (HTTP 404), or the request exceeded every configured model's input limit. The question banks in use were therefore filled mainly by the researcher-authored scripts and the certification pipeline. The failure rate is a cost and configuration issue to be addressed before generation is offered to institutions.

**Retrieval for the AI Coach (RAG)**

Retrieval is evaluated by asking whether the knowledge base returns passages from the right lesson. For each certification, 40 bank questions that are not official past papers were sampled. Each question's stem was used as the query, and a retrieved passage counted as relevant when it came from the question's own lesson. Retrieval ran with the production settings: 80 candidates from the vector search, re-ranked by the cross-encoder, of which the top 24 are passed to the model.

**Table 120**

**RETRIEVAL QUALITY OF THE KNOWLEDGE BASE**

| **Certification (lessons with questions)** | **Hit@1** | **Hit@5** | **Hit@24** | **MRR@24** |
| :- | :- | :- | :- | :- |
| IT Passport (34) | 0.675 | 0.725 | 0.825 | 0.712 |
| TOPCIT (64) | 0.725 | 0.900 | 0.975 | 0.802 |
| FE Exam (100) | 0.950 | 1.000 | 1.000 | 0.969 |

*Values are after re-ranking, 40 queries per certification. Before re-ranking, MRR@24 was 0.683 (IT Passport), 0.780 (TOPCIT), and 0.853 (FE). CHRM and CIE have only one and two lessons, so finding the right lesson is trivial there and they are left out.*

The passages from the right lesson reached the AI Coach's context (Hit@24) for 82.5% of IT Passport queries, 97.5% of TOPCIT queries, and all FE queries. The cross-encoder re-ranking raised MRR in every certification, most for FE, where the right lesson moved to first place for 95% of queries against 77.5% with the vector search alone. IT Passport is the weakest. Its knowledge base is dominated by 6,546 past-paper chunks against 1,172 lesson chunks, so a question's stem often retrieves similar past-paper questions before the lesson that teaches the topic. Those past-paper passages are relevant to the question but are not counted as hits by this measure, so the figure is a lower bound on useful retrieval. The re-ranker also lowered IT Passport's Hit@24 slightly (0.850 to 0.825) by moving past-paper passages ahead of lesson passages.

**Other Algorithms**

The remaining algorithms are deterministic or depend on outcomes that do not exist yet, so they are evaluated by verification rather than by prediction accuracy.

**Table 121**

**EVALUATION STATUS OF THE REMAINING ALGORITHMS**

| **Algorithm** | **Metric** | **Result or status** |
| :- | :- | :- |
| Programming answer checking | Share of reference solutions whose actual output equals the stored expected output | 84 of 84 (100%) on Judge0; every starter program compiles and does not already print the answer |
| Past-paper answer keying | Share of imported keys taken from the official answer-key PDF | 3,147 of 3,147 (100%); no key is inferred by a model |
| Readiness (confidence) score | Agreement between the score and the learner's actual certification result | Not yet measurable; requires learners who have since taken the real examination |
| AI Coach answers | Share of answers supported by the retrieved passages, rated by reviewers | Not yet measured; planned with a panel of subject-matter experts |
| Descriptive and diagram grading | Agreement between the AI grade and a human grader (Cohen's κ) | Not yet measured; planned with a panel of subject-matter experts |

**Summary of the AI Evaluation**

**Table 122**

**SUMMARY OF THE AI EVALUATION**

| **Algorithm** | **Main metric** | **Result** | **Interpretation** |
| :- | :- | :- | :- |
| BKT mastery tracking | AUC on held-out learners / most recent answers | 0.717 / 0.831 | Predictive; manual parameters beat fitted ones on unseen learners |
| BKT mastery bands | Correct rate, weak → mastered | 30% → 83% | Bands separate learners as intended |
| IRT ability estimate | AUC of θ on the next answer | 0.762 | Predictive; difficulty now measured from answers |
| IRT item selection | Median item information (max 0.25) | 0.213 | Items are served near the learner's level |
| Content prioritization | Share of items from weak lessons (target 50%) | 41.6% | Targets the right lessons; limited by fresh items in weak lessons |
| Question generation | Correct option is longest (chance 25%) | 26.6% authored; 21.5% CHRM/CIE (was 79.9%) | All banks balanced; CHRM and CIE options rewritten |
| Retrieval (RAG) | Hit@24 / MRR@24 | 0.83–1.00 / 0.71–0.97 | Correct lesson usually reaches the AI Coach's context |

The evaluation shows that the two statistical models make useful predictions from the first weeks of use, without any fitting, and that the parameters were correctly left manual: fitting them to the pilot data made them worse on new learners. It also identified five improvements, and all five are now in the system, ready for the respondent cohort:

1. the BKT learning rate is now about 0.02, the value the data supports;
2. the BKT guess parameter is now 0.02 for typed-answer items and 0.10 for multiple-answer items;
3. multiple-choice items now have a guessing floor c = 0.25 in the IRT model, and multiple-answer items c = 0.10;
4. each item's difficulty is now measured from response data, and its label corrected once enough answers exist;
5. the option-length cue in the CHRM and CIE banks was removed (21.5%, against 25% by chance).

All the evaluations above are to be repeated on the respondent cohort, where the larger number of learners will also allow the parameters to be estimated from data.
