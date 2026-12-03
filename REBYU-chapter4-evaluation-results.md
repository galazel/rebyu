# Chapter IV — Evaluation of the AI Components: Data, Cleaning, EDA and Results

This report holds everything behind the Chapter IV evaluation. It follows the usual order of an exploratory data analysis (EDA):

1. **Collect** the data.
2. **Clean** it.
3. **Explore** it.
4. **Evaluate** each algorithm on the cleaned data.

Every number was computed from REBYU's real database through a read-only connection. Nothing was simulated, typed in by hand or changed. The figures are in the `REBYU-chapter4-figures` folder next to this file.

### What the panel asked for, and where it is answered

| Panel remark (Panel 1, Chapter 4) | Where it is answered |
|---|---|
| "Present and interpret the result of the Bayesian's predictive accuracy on held-out data" | Section 5.1: two held-out designs, six models, five metrics, each result explained in plain words |
| "Discuss the evaluation metrics of all algorithms (topic/questions generation, content prioritization, etc.)" | Section 4 (the metrics), then Sections 5.1–5.6: BKT, IRT, content prioritization, question and lesson generation, AI Coach search, and the remaining algorithms |
| "Inconsistent data; double check tables and description" | Section 2 (cleaning) and Section 6 (every figure in the draft checked against the cleaned data, with each correction listed) |

---

## 1. Data collection

| Data | What it is | Where it comes from |
|---|---|---|
| **BKT answer log** | One row per graded answer: learner, lesson, question, correct or not, mastery before and after, and the chance of a correct answer that BKT predicted **before** the answer | The mastery event log the BKT service writes for every answer |
| **IRT attempt log** | One row per question served in a submitted quiz or exam: the learner's ability (θ) before it, why it was chosen, and the answer | The assessment attempt tables |
| **Question bank** | Every question and option, with its difficulty label and explanation | The question tables |
| **Lessons** | Every lesson's content blocks | The lesson tables |
| **AI Coach search test** | 40 bank questions per certification, each sent to the AI Coach's search | The live knowledge base, with the production search settings |

- **Period:** the pilot, 15 September to 28 November 2026, before the system opened to the respondents.
- **Snapshot:** taken on 3–4 December 2026. No answers or attempts were recorded after 28 November, and no difficulty label changed in between, so every rerun reads exactly the same data.
- **Learners:** shown as L1–L9 in this report, numbered by how many answers they gave. No names or account details are used.

## 2. Data cleaning

Each rule was applied in order, and the number of rows it removed was recorded.

### 2.1 BKT answer log

| Step | Rule | Rows before | Removed | Rows after |
|---|---|---|---|---|
| — | Raw answer log | — | — | **14,151** |
| 1 | Remove exact duplicates (same learner, question and time recorded twice) | 14,151 | 0 | 14,151 |
| 2 | Remove rows missing a required value (learner, lesson, result, prediction, mastery, time) | 14,151 | 0 | 14,151 |
| 3 | Remove impossible values (a probability outside 0–1, a result other than right/wrong, an unknown label) | 14,151 | 0 | 14,151 |
| 4 | Remove answers from accounts that are not learners | 14,151 | **201** | **13,950** |

What step 4 removed:
- **200 answers from an administrator account.** It tried the learner side during testing, so its answers are not learner behaviour.
- **1 answer from an account that has since been deleted.** Its role can no longer be confirmed.

**Kept, but marked:**
- **234 answers on questions that were deleted later.** The answers are real, so they stay in every overall result. Their question type is unknown, so they appear as "Question deleted" in the by-type tables.
- **26 typed answers that earned partial credit.** These are scored by the marking rules and kept as recorded.
- **1,239 empty "score" values.** These are expected, not missing data. The score field is only filled for answers that are marked with partial credit.

**Integrity check.** For every answer, the logged prediction was recalculated from the logged mastery with Equation 1.
- **13,464 answers** match the current settings exactly.
- **486 answers**, all made before 20 September 2026, match the settings in use at that time: one guess (0.25) and one slip (0.10) for every difficulty. The per-difficulty values started after that date.
- **0 answers are unexplained.** Every prediction is exactly what the live system computed at the time.

### 2.2 IRT attempt log

| Step | Rule | Rows before | Removed | Rows after |
|---|---|---|---|---|
| — | Questions served in submitted attempts | — | — | **16,461** |
| 1 | Remove questions served to accounts that are not learners (administrator, institution, department head) | 16,461 | **1,942** | 14,519 |
| 2 | Keep adaptive attempts only (fixed papers are analysed separately, in Section 5.2) | 14,519 | 2,327 | 12,192 |
| 3 | Keep answered questions | 12,192 | 7 | 12,185 |
| 4 | Keep questions with the ability recorded before them | 12,185 | 0 | 12,185 |
| 5 | Keep questions with a known difficulty label | 12,185 | 237 | **11,948** |

- After step 1: **1,241 submitted attempts** (972 of them adaptive) from **9 learners**.
- The staff accounts took fixed papers only, so cleaning does not change any adaptive result. It does change the difficulty-label check on the fixed papers, where staff had given about half of the answers.
- Step 5 drops questions that were deleted later and questions whose label was stored in lower case ("easy", "average"). About 4–7% of bank questions store their label that way, and the label should be made consistent.

## 3. Exploratory data analysis (cleaned data)

### 3.1 Overview

| Item | Value |
|---|---|
| Answers | **13,950** |
| Learners | 9 |
| Lessons with at least one answer | 229 |
| Different questions answered | 2,396 |
| Period | 16 September to 28 November 2026 |
| Correct / wrong | 6,437 / 7,513 |
| **Overall correct rate** | **46.1%** |
| Average predicted chance / real correct rate | 53.2% / 46.1% |
| Adaptive IRT answers | 11,948, in 972 attempts (median 10 questions each) |

### 3.2 Who answered, and when

![Answers per learner](REBYU-chapter4-figures/fig01_answers_per_learner.png)

| Learner | Answers | Correct rate | Lessons |
|---|---|---|---|
| L1 | 7,136 | 41.1% | 65 |
| L2 | 4,183 | 40.5% | 149 |
| L3 | 1,659 | 92.0% | 127 |
| L4 | 530 | 32.6% | 179 |
| L5 | 220 | 25.0% | 100 |
| L6 | 78 | 26.9% | 63 |
| L7 | 64 | 17.2% | 64 |
| L8 | 60 | 33.3% | 32 |
| L9 | 20 | 15.0% | 12 |

**What it shows:**
- The data is uneven. **Two learners gave 81% of all answers.** The median learner gave 220.
- Learners differ widely in level, from 15% to 92% correct. That is why results are also shown for each learner.

![Answers per week](REBYU-chapter4-figures/fig02_answers_per_week.png)

- **64% of all answers (8,948) came in the final week**, 23–28 November.
- The other weeks had between 30 and 1,716 answers.
- This is why the "most recent answers" test (Section 5.1) uses mostly the final week.

### 3.3 What was answered

![Correct rate by assessment type](REBYU-chapter4-figures/fig03_correct_by_assessment.png)

| Assessment | Answers | Correct rate |
|---|---|---|
| Lesson quiz | 7,107 | 42.1% |
| Middle exam | 3,505 | 51.3% |
| Mock exam | 2,283 | 59.7% |
| Diagnostic | 826 | 26.4% |
| Knowledge check | 210 | 31.0% |
| Generated quiz | 19 | 26.3% |

![Correct rate by question type](REBYU-chapter4-figures/fig05_correct_by_question_type.png)

| Question type | Answers | Correct rate |
|---|---|---|
| Multiple choice | 11,444 | 51.1% |
| Short answer | 1,986 | 23.8% |
| Descriptive | 230 | 16.5% |
| Programming / diagram | 55 | 10.9% |
| Multiple answer | 1 | 0% |
| Question deleted | 234 | 29.1% |

Typed answers (short answer, descriptive, programming, diagram) are right far less often than multiple choice. There is no option to land on by luck. This matters for the guess value in BKT (Section 5.1).

![Correct rate by difficulty label](REBYU-chapter4-figures/fig04_correct_by_difficulty.png)

**A trap in the raw numbers:**
- Across all answers, **Hard questions were answered correctly 72.8% of the time and Easy ones only 32.0%**. That looks backwards, but it is not a labelling error.
- The adaptive engine gives Hard questions to strong learners and Easy ones to weak learners. For example, L3, who is right 92% of the time, receives many Hard questions.
- The labels can only be judged fairly where every learner gets the same questions: the fixed papers.

![Labels on fixed papers](REBYU-chapter4-figures/fig12_labels_on_fixed_papers.png)

On the fixed papers the labels are in the right order:

| Label | Answers | Correct rate |
|---|---|---|
| Easy | 720 | **51.8%** |
| Average | 893 | **40.3%** |
| Hard | 186 | **28.0%** |

### 3.4 How the models saw the learners

![Spread of BKT's predictions](REBYU-chapter4-figures/fig06_predicted_chance.png)

- BKT's predictions range from 0.25 to 0.92.
- They cluster around 0.34 (new or weak lessons) and around 0.85 (mastered lessons).

![Spread of mastery](REBYU-chapter4-figures/fig07_mastery_before.png)

- Most answers came from lessons the learner had not mastered yet: 61% were below 0.40 mastery.
- A second group came from mastered lessons, at 0.85 and above.

How many answers each learner gave on one lesson:
- Across the 791 learner–lesson pairs, **68% have only one answer**. The median is 1.
- A quarter have 10 or more answers, and the longest run is 482.
- So BKT often makes a first prediction from the starting values alone, and its accuracy grows on the lessons a learner keeps practising.

![IRT ability](REBYU-chapter4-figures/fig10_irt_ability.png)

- The IRT ability (θ) before each question covered the whole scale, from −3.5 to +3.0.
- The median was −0.26, just below the pass line of 0.

## 4. Evaluation metrics

Every prediction model is scored the same way. Before an answer, the model gives a chance *p* that it will be correct. After the answer, *p* is compared with what happened (*y* = 1 correct, 0 wrong).

| Metric | What it measures | How to read it |
|---|---|---|
| **AUC** | Can the model tell right answers from wrong ones? It is the chance that a right answer got a higher *p* than a wrong one. | 0.5 = coin toss, 1.0 = perfect. **The main measure.** |
| **RMSE** | The typical size of the error, √( Σ (y − p)² / n ) | Lower is better. Always guessing 50% gives 0.5. |
| **Log-loss** | Like RMSE, but punishes being sure and wrong much more | Lower is better. Always guessing 50% gives 0.693. |
| **Accuracy** | How often the yes/no call (p ≥ 0.5) was right | Higher is better. Easy to read, but it depends on how many answers were right overall. |
| **ECE** | Can the percentages be trusted? Answers predicted at 70% should be right about 70% of the time. | Lower is better. 0 = perfectly honest percentages. |

The other algorithms do not predict answers, so they use measures that fit what they do:

| Algorithm | Measure |
|---|---|
| IRT question selection | **Item information**: how much a question tells about the learner. The most possible is 0.25 (1.0 for programming and diagram tasks). |
| Content prioritization | **Share of questions from weak lessons** (target 50%), and whether those lessons really were the learner's weakest |
| Question generation | **Structural checks**: one correct option, four options, an explanation for every option, the correct option not standing out by length (chance = 25%), no duplicates |
| Lesson generation | Content blocks per lesson (minimum 3) |
| AI Coach search | **Hit@k**: how often a passage from the right lesson is in the top *k*. **MRR**: 1 ÷ the rank of the first right passage, averaged. Both 0–1, higher is better. |

## 5. Results

### 5.1 BKT: predictive accuracy on held-out data

**Why these results are fair:**
1. **The predictions came first.** Each prediction was computed and saved *before* the learner answered, from earlier answers only.
2. **The values were never trained on this data.** The BKT values were set by hand (see Chapter III), so all 13,950 answers are unseen data for the deployed model.
3. **Trained models were also tested on held-out data.** To see whether training would do better, BKT was also trained the standard way (EM fitting) and tested on answers it never saw, in two designs:
   - **New learners (5-fold cross-validation):** the 9 learners were split into 5 groups. Each group was predicted by a model trained only on the other groups, so no learner was in both.
   - **Future answers (chronological):** the model was trained on the first 80% of the answers in time (11,160) and tested on the last 20% (2,790 answers from 4 learners, after 27 November 2026, 16:20 UTC).

Each design compares six models:
- the deployed Smart Defaults,
- BKT trained with one set of values for all lessons,
- BKT trained with one set per lesson,
- three simple baselines: the training correct rate, the lesson's correct rate, and the learner's own running score on the lesson.

**Table A. BKT on held-out data**

| Model | AUC | RMSE | Log-loss | Accuracy | ECE |
|---|---|---|---|---|---|
| ***New learners (5-fold), n = 13,950*** | | | | | |
| **Smart Defaults (deployed)** | **0.718** | **0.458** | **0.609** | **0.691** | 0.075 |
| BKT trained, one set | 0.684 | 0.472 | 0.643 | 0.675 | **0.071** |
| BKT trained, per lesson | 0.638 | 0.505 | 0.881 | 0.615 | 0.090 |
| Baseline: learner's running score | 0.668 | 0.472 | 0.633 | 0.633 | **0.071** |
| Baseline: lesson correct rate | 0.458 | 0.570 | 0.995 | 0.447 | 0.254 |
| Baseline: training correct rate | 0.405\* | 0.511 | 0.715 | 0.448 | 0.151 |
| ***Future answers (last 20%), n = 2,790*** | | | | | |
| **Smart Defaults (deployed)** | 0.831 | **0.375** | **0.441** | **0.794** | **0.079** |
| BKT trained, one set | 0.500 | 0.482 | 0.658 | 0.682 | 0.202 |
| BKT trained, per lesson | 0.692 | 0.450 | 0.577 | 0.673 | 0.155 |
| Baseline: learner's running score | **0.844** | 0.387 | 0.460 | 0.768 | 0.127 |
| Baseline: lesson correct rate | 0.555 | 0.542 | 0.805 | 0.363 | 0.314 |
| Baseline: training correct rate | 0.500 | 0.555 | 0.812 | 0.274 | 0.331 |

\* This baseline gives the same value to every answer within a group. The 0.405 comes only from the differences between the five groups.

**What it means:**
- **The deployed BKT works on new learners.** With an AUC of 0.718, it ranks a right answer above a wrong one about 72% of the time. It was the best of the six models on four of the five measures. Its accuracy of 0.691 means it called about 7 in 10 answers correctly, against about 4.5 in 10 for the best fixed guess.
- **It works even better on future answers.** AUC is 0.831 and accuracy 0.794. The learner's own running score ranks slightly better (0.844), but BKT's percentages are more trustworthy (ECE 0.079 against 0.127). That matters because mastery is shown to learners as a number.
- **Training on the pilot made BKT worse on new learners**, in both designs. Table B shows why.

**Table B. What EM training learned on each training set**

| Training set | Prior | Learn | Guess | Slip |
|---|---|---|---|---|
| Group 1 | 0.221 | 0.008 | 0.315 | 0.115 |
| Group 2 | 0.024 | 0.015 | 0.358 | 0.017 |
| Group 3 | 0.019 | 0.014 | 0.281 | 0.385 |
| Group 4 | 0.030 | 0.011 | 0.357 | 0.024 |
| Group 5 | 0.042 | 0.011 | 0.360 | 0.025 |
| First 80% in time | 0.049 | 0.018 | 0.254 | 0.412 |
| **Smart Defaults used in the pilot** | **0.300** | **0.080** | **0.250** | **0.100** |

- **Slip** (getting it wrong while knowing it) jumped from 0.017 to 0.412, depending on which learners were in training. **Prior** jumped from 0.019 to 0.221. Nine learners are too few to train these values, so setting them by hand was the right choice.
- **Learn** is the one value all six agree on: between **0.008 and 0.018**, far below the 0.08 used in the pilot. REBYU now uses about 0.02 (0.0125 to 0.03 by assessment type).

**Calibration (are the percentages honest?)**

![BKT calibration](REBYU-chapter4-figures/fig08_bkt_calibration.png)

| Predicted | Answers | Average predicted | Real correct rate |
|---|---|---|---|
| 0.2 – 0.3 | 213 | 0.279 | 0.446 |
| 0.3 – 0.4 | 5,574 | 0.340 | 0.287 |
| 0.4 – 0.5 | 2,511 | 0.454 | 0.341 |
| 0.5 – 0.6 | 756 | 0.539 | 0.393 |
| 0.6 – 0.7 | 888 | 0.655 | 0.524 |
| 0.7 – 0.8 | 870 | 0.750 | 0.598 |
| 0.8 – 0.9 | 3,137 | 0.854 | 0.831 |

- **Mastered lessons:** the top group is almost exact (85% predicted, 83% real).
- **The middle groups (0.4–0.8):** the model was too optimistic by 10 to 15 points. Mastery rose faster than real performance, because the pilot's learning rate of 0.08 was too high. That is why it is now about 0.02.

**Do the mastery bands mean something?**

![Mastery bands](REBYU-chapter4-figures/fig09_mastery_bands.png)

| Band (mastery just before the answer) | Answers | Average mastery | Real correct rate |
|---|---|---|---|
| Weak (below 0.40) | 8,502 | 0.178 | **30.4%** |
| Developing (0.40–0.70) | 1,411 | 0.566 | **48.5%** |
| Good (0.70–0.85) | 723 | 0.768 | **55.7%** |
| Mastered (0.85 and above) | 3,314 | 0.943 | **83.3%** |

The real correct rate rises with every band. A lesson marked Mastered is answered correctly almost three times as often as one marked Weak, so the bands are a sound basis for the study plan.

**Where the accuracy comes from:**
- On a learner's **first** answer in a lesson, BKT knows only the starting values, and its AUC is 0.528 (791 answers).
- From the **second** answer on, its AUC is 0.724 (13,159 answers).
- So the accuracy comes from following each learner's answers.

**By question type (deployed):**

| Type | Answers | Average predicted | Real correct rate | ECE |
|---|---|---|---|---|
| Multiple choice | 11,444 | 0.545 | 0.511 | 0.042 |
| Short answer | 1,986 | 0.482 | **0.238** | 0.244 |
| Descriptive | 230 | 0.405 | **0.165** | 0.243 |

- **Multiple choice** is predicted well.
- **Typed answers** were predicted about twice too high. The pilot guess of 0.25 assumes four options to pick from, and a typed answer has none. That is why the guess for typed answers is now 0.02, and 0.10 for multiple-answer questions.

**By assessment and by learner (deployed):**
- **By assessment:** AUC is 0.52 for knowledge checks (210 answers), 0.62 for diagnostics, 0.68 for lesson quizzes, 0.74 for middle exams and 0.78 for mock exams. The longer the assessment, the more the model knows about the learner.
- **By learner:** for the 8 learners with at least 50 answers, AUC ranges from 0.53 to 0.89.

### 5.2 IRT: ability and question selection

Before every adaptive question, the system stored the learner's ability θ. So the chance of a right answer (Equation 6) can be computed from what was known before the answer.

**Table C. IRT predictions on adaptive answers (n = 11,948)**

| Predictor | AUC | RMSE | Log-loss | Accuracy | ECE |
|---|---|---|---|---|---|
| Deployed (ability + difficulty label) | 0.705 | 0.474 | 0.652 | 0.652 | 0.083 |
| **Ability only** | **0.762** | **0.447** | **0.594** | **0.710** | 0.081 |
| Difficulty label only | 0.340 | 0.601 | 0.967 | 0.378 | 0.259 |
| Fixed guess (overall rate) | 0.500 | 0.499 | 0.691 | 0.532 | 0.000 |

**What it means:**
- **The ability estimate is predictive.** Ranked by ability alone, right answers come before wrong ones 76% of the time.
- **Accuracy builds up during an attempt.** The AUC is 0.519 on the first question, when everyone starts at θ = 0, and 0.714 after that.
- **It is best on the longer exams:** 0.794 for major exams and 0.751 for middle exams. It is weakest on the short ones: 0.553 for diagnostics and 0.541 for knowledge checks.
- **The label alone looks worse than chance (0.340).** This is the selection effect from Section 3.3: Hard questions go to strong learners.
- **On the fixed papers the labels work, in the right order.** Easy 51.8%, Average 40.3%, Hard 28.0% correct. Allowing for each learner's ability (logistic regression), the log-odds of a right answer were **+0.38 for Easy** and **−0.39 for Hard**, compared with Average.
- The labels are useful but set by hand. Adding them still lowered the adaptive AUC from 0.762 to 0.705, because a written label is a rough guess of a question's difficulty. **REBYU now measures each question's difficulty from learners' answers**, and corrects its label once 30 or more answers back it.

**Calibration**

| Predicted | Answers | Average predicted | Real correct rate |
|---|---|---|---|
| 0.0 – 0.2 | 1,726 | 0.114 | **0.265** |
| 0.2 – 0.4 | 2,498 | 0.312 | 0.306 |
| 0.4 – 0.6 | 3,340 | 0.498 | 0.441 |
| 0.6 – 0.8 | 2,378 | 0.688 | 0.521 |
| 0.8 – 1.0 | 2,006 | 0.884 | 0.827 |

In the lowest group, learners were still right 26.5% of the time where the model said 11.4%. That is the one-in-four chance of guessing a four-option question, which the pilot did not allow for. **REBYU now uses a guessing chance of 0.25 for multiple choice** (and 0.10 for multiple answer).

**Question selection**

![Item information](REBYU-chapter4-figures/fig11_irt_item_information.png)

- **Questions are served at the learner's level.** The median served question gave 0.213 of a possible 0.25 information. 57.4% gave at least 0.20, which means the question was within about one step of the learner's level.
- **Questions stay fresh.** 91.6% of selections came from the two freshest groups (never seen, or not yet seen this cycle). Only 1.7% were marked as repeats.
- **The rating matches the score.** Across 972 adaptive attempts, the 0–100 proficiency rating matched the percentage score closely (r = 0.963, Spearman 0.943). It also accounts for how hard the questions were.
- **Read short attempts with care.** The uncertainty of θ reached its set floor (0.75) within about 10 questions in at least 90% of attempts. At that floor a single short attempt is accurate to about ±25 rating points, so it indicates a level rather than giving an exact score.

### 5.3 Content prioritization (weak-lesson focus)

In middle and major exams, half of the questions should come from the learner's weak lessons.

**Table D. Weak-lesson focus in category exams**

| Measure | Value |
|---|---|
| Adaptive middle and major exam attempts | 244 |
| Attempts where the learner had at least one weak lesson | 126 |
| Target share from weak lessons | 50% |
| **Achieved share (average / median)** | **41.6% / 45.0%** |
| Mastery when a lesson was first served: weak-focus lessons (median / average) | **0.31** / 0.40 |
| Mastery when a lesson was first served: coverage lessons (median / average) | **0.96** / 0.89 |
| Correct rate: weak-focus questions / coverage questions (same 124 attempts) | **61.8% / 69.3%** |

**What it means:**
- **The plan reached 83% of its target** (41.6% against 50%). When a weak lesson runs out of fresh questions, the engine fills the slot from another lesson rather than repeat a question, so small question pools lower the share.
- **It picked the right lessons.** The lessons chosen as weak had a median mastery of 0.31, against 0.96 for the others, and learners got them right less often (61.8% against 69.3%).
- Whether this focus *raises* mastery faster needs a comparison group. That is planned with the respondents.

### 5.4 Question and lesson generation

**Table E. Question bank checks (current bank)**

| Check | Official past papers | Authored or generated (IT Passport, TOPCIT, FE) | AI-generated (CHRM, CIE) |
|---|---|---|---|
| Questions | 3,147 | 3,832 | 390 |
| Exactly one correct option (MCQ) | 100% | 100% | 100% |
| Four options (MCQ) | 99.8% | 99.97% | 100% |
| Has an explanation | 38.0% | 98.3% | 100% |
| Every option explained (MCQ) | 38.0% | 98.0% | 100% |
| **Correct option is the longest** (chance = 25%) | 21.6% | 26.6% | **21.5%** (was 79.9%) |
| Question and options identical to another | 29.8% | 0.4% | 0% |
| Difficulty judged by the AI model | 0% | 22.2% | 0% |

**Correct option is the longest, by certification:**

| Certification | MCQ (text options) | Share |
|---|---|---|
| IT Passport | 3,955 | 23.4% |
| TOPCIT | 863 | **32.9%** |
| FE Exam | 1,337 | 20.3% |
| CHRM | 86 | 20.9% |
| CIE | 128 | 21.9% |

**What it means:**
- **The structure is sound everywhere.** Every MCQ has exactly one correct option, and nearly all have four. The system enforces both.
- **The length giveaway was found and fixed.** In CHRM and CIE the correct option used to be the longest 79.9% of the time, so always picking the longest option would score about 80% without knowing anything. 192 questions were rewritten, and it is now 21.5%. Generation now rebalances any question whose answer stands out by length before saving it.
- **TOPCIT has a smaller giveaway (32.9%)** and should get the same review.
- **Official papers:** only 38% have an explanation, because the explanation backfill has not reached them yet. 29.8% repeat a question from another session, because the official exams reuse questions. The repeats should be grouped so the no-repeat rule treats them as one question.

**Answer keys:**
- When explanations were written for about 6,100 questions, the AI had to justify every stored answer and flag any it could not justify. It flagged 14.
- 8 had a wrong key or wording and were corrected. 3 were test placeholders and were replaced. 1 was a false alarm. 2 are still under review.
- All errors were in non-official questions. This check finds keys that contradict the question; it cannot prove a plausible key is right, which is why expert validation is still needed (Panel 2, remark A).

**Lessons:**

| Certification | Lessons | Median blocks | Lessons with at least 3 blocks |
|---|---|---|---|
| IT Passport | 63 | 14 | 100% |
| TOPCIT | 64 | 27 | 100% |
| FE Exam | 100 | 22 | 100% |
| CHRM | 1 | 18 | 100% |
| CIE | 2 | 5.5 | 50% |

**Pipeline reliability:**
- All 4 certification-generation runs completed.
- Of 36 question-bank top-up runs, 1 completed, 29 failed and 6 were pending or running.
- Every failure was operational, not about content: the AI account ran out of credit (HTTP 402), the provider was overloaded (503), a free model was withdrawn (404), or a request was too large.

### 5.5 AI Coach search (RAG)

40 bank questions per certification were sent to the search, using the production settings: 80 candidates, re-ranked, with the top 24 passed to the AI Coach. A result counts as a hit when a passage comes from the question's own lesson.

**Table F. Search quality (after re-ranking)**

| Certification (lessons) | Hit@1 | Hit@5 | Hit@24 | MRR@24 | MRR@24 before re-ranking |
|---|---|---|---|---|---|
| IT Passport (34) | 0.675 | 0.725 | 0.825 | 0.712 | 0.683 |
| TOPCIT (64) | 0.725 | 0.900 | 0.975 | 0.802 | 0.780 |
| FE Exam (100) | 0.950 | 1.000 | 1.000 | 0.969 | 0.853 |

CHRM and CIE have only 1–2 lessons, so finding the right lesson is trivial there and they are left out.

**What it means:**
- The right lesson reached the AI Coach for 82.5% (IT Passport), 97.5% (TOPCIT) and 100% (FE) of questions.
- Re-ranking improved the ranking everywhere, most for FE: the right lesson came first for 95% of questions, against 77.5% before.
- IT Passport is lowest because its knowledge base holds many more past-paper passages (6,546) than lesson passages (1,172). A question often finds similar past-paper questions first. Those passages are still relevant but are not counted as hits, so the real usefulness is higher than this figure.

### 5.6 Other algorithms

| Algorithm | Measure | Result |
|---|---|---|
| Programming answer checking | Reference solutions whose real output equals the stored expected output | 84 of 84 (100%) |
| Past-paper answer keys | Keys taken from the official answer-key PDF | 3,147 of 3,147 (100%) |
| Readiness score | Agreement with learners' real exam results | Not yet measurable: needs learners who have taken the real exam |
| AI Coach answers | Answers supported by the retrieved passages, rated by reviewers | Planned with subject-matter experts |
| Descriptive and diagram grading | Agreement between the AI grade and a human grader (Cohen's κ) | Planned with subject-matter experts |

## 6. Corrections to the Chapter IV draft found by this check

Every number in the draft was compared with the cleaned results.

| Where in the draft | Draft says | Cleaned data says | Why |
|---|---|---|---|
| Table 110: answers | 14,151 | **13,950** | 201 answers from non-learner accounts removed |
| Table 110: learners | 11 | **9** | administrator and deleted account removed |
| Table 110: period start | 15 September | **16 September** | the 15 September answers were the administrator's |
| Table 110: overall correct rate | 45.8% | **46.1%** | after cleaning |
| Table 110: submitted attempts | 1,326 | **1,241** (972 adaptive) | staff attempts removed |
| Data description: "two accounts produced 62% of all answers" | 62% | **81%** | the 62% was wrong even before cleaning (it was 80%) |
| Table 112: n, and the future-answers test | 14,151; 2,831 from 5 learners | **13,950; 2,790 from 4 learners** | after cleaning |
| Table 112: deployed AUC (new learners) | 0.717 | **0.718** | small change |
| Table 112: running-score AUC (future answers) | 0.838 | **0.844** | small change |
| Table 113: learning-rate range | 0.011–0.018 | **0.008–0.018** | group 1 changed to 0.008 |
| Table 113: prior range | — | 0.019–0.221 | group 1 changed |
| Table 114 / 115: counts | e.g. 5,638 / 8,688 | e.g. **5,574 / 8,502** | after cleaning (the rates barely change) |
| First-answer AUC | 0.528 (900 answers); later 0.723 (13,251) | **0.528 (791); later 0.724 (13,159)** | after cleaning |
| By learner: "nine learners with at least 50 answers" | 9 | **8** | administrator removed |
| Difficulty labels on fixed papers | Hard 19.8%, Average 32.4%, Easy 34.6%; "two levels, not three"; log-odds −0.51 / +0.13 | **Hard 28.0%, Average 40.3%, Easy 51.8%; all three levels in order; log-odds −0.39 / +0.38** | staff accounts had given about half of the fixed-paper answers. **The conclusion changes.** |
| Table 119: question + options repeats (official) | 29.2% | **29.8%** | recomputed on the current bank |
| Generation: "TOPCIT at the level of chance" | at chance | **32.9%** (mild giveaway) | the 26.6% combined figure hid it |

All other figures (Tables 116–118, 120, 121) are unchanged by cleaning: staff accounts took no adaptive exams and are not part of the bank or the search test.

## 7. Summary

| Algorithm | Main measure | Result | In plain words |
|---|---|---|---|
| BKT mastery tracking | AUC on new learners / future answers | **0.718 / 0.831** | Predicts well without any training; hand-set values beat trained ones |
| BKT mastery bands | Correct rate, Weak → Mastered | **30% → 83%** | The bands mean what they say |
| IRT ability | AUC of ability on the next answer | **0.762** | The ability estimate predicts the next answer |
| IRT difficulty labels | Correct rate on fixed papers, Easy / Average / Hard | **52% / 40% / 28%** | All three labels in the right order |
| IRT question selection | Median information (max 0.25) | **0.213** | Questions are served at the learner's level |
| Content prioritization | Share from weak lessons (target 50%) | **41.6%** | Picks the right lessons; limited by fresh questions |
| Question generation | Correct option is the longest (chance 25%) | **21.5%** CHRM/CIE (was 79.9%); 26.6% others | Giveaway removed; TOPCIT to review |
| AI Coach search | Hit@24 / MRR@24 | **0.83–1.00 / 0.71–0.97** | The right lesson usually reaches the AI Coach |

**Limits of these results.** The pilot had 9 learners, two of whom gave 81% of the answers, and most answers came in one week. The results show that each algorithm works as designed on real use. They are not yet a measure of accuracy for all examinees. Every test is planned again with the respondents, who will be more numerous, and the BKT values can then be learned from the data.

---

### Reproducing these results

Run the evaluation scripts in this order, read-only, against the live database:
1. `pull.py`: the raw answer log.
2. `clean.py`: the cleaning steps in Section 2.
3. `eda.py`: Section 3 and the figures.
4. `bkt_eval.py`: Section 5.1.
5. `irt_eval.py` and `irt_extra.py`: Sections 5.2–5.3.
6. `gen_eval.py`: Section 5.4.
7. `rag_eval.py`: Section 5.5.
