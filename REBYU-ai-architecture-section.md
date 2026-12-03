### **AI System Architecture**

REBYU uses a centralized five-layer architecture designed to support learner-centered adaptive review, topic-mastery tracking, and real-time AI-assisted preparation for proficiency certification. The process begins with the Data Sources Layer, which acts as the system's ingestion boundary. It captures learner performance and engagement data from pre-assessments, quizzes, middle-category examinations, challenges, and mock trials. Each interaction records essential information, including learner ID, topic ID, question attributes, submitted answer, correctness result, awarded score, and response timestamp.

Next, the Data Processing and Storage Layer cleans, validates, and organizes the collected data for analysis. It removes duplicate records, resolves missing or inconsistent values, validates assessment data, and groups performance results by learner and lesson topic. The processed records are stored in a centralized learner-performance database containing diagnostic scores, topic-mastery records, and identified weak areas.

The AI Layer provides the platform's adaptive intelligence through three cooperating components: Topic Weakness and Mastery Analysis, driven by Bayesian Knowledge Tracing (BKT); ability estimation and item selection, driven by Item Response Theory (IRT); and AI Coach Support. The two statistical models answer different questions and are therefore kept separate. BKT asks *does this learner know this particular lesson?* and produces a probability between 0 and 1 that is stored permanently per learner and per lesson. IRT asks *how able is this learner overall, relative to the difficulty of the items actually served?* and produces a latent ability estimate, theta, that lives for the duration of one assessment attempt and determines which question is served next. The subsections below present the parameters, equations, and algorithms of each model as implemented in the system.

#### **Bayesian Knowledge Tracing (BKT)**

BKT models learning as a two-state Hidden Markov Model following Corbett and Anderson (1995). The hidden state is binary — the learner either knows the lesson or does not — and the system never observes it directly. What it observes is the answer, which may be correct by luck or incorrect by carelessness. BKT therefore maintains a belief, denoted *p*, that the learner is in the "known" state, and revises that belief after every answer.

**Model parameters.** Four probabilities govern the model, with a fifth, *forget*, retained for completeness.

| Parameter | Symbol | Default | Meaning |
| :---- | :---- | :---- | :---- |
| Prior | P(L₀) | 0.30 | assumed probability of knowing the lesson before any evidence |
| Guess | g | 0.25 | probability of answering correctly **without** knowing |
| Slip | s | 0.10 | probability of answering incorrectly **while** knowing |
| Learn | t | 0.02 | probability of acquiring the lesson by attempting the item |
| Forget | f | 0.03 | probability of losing the lesson between attempts |

The guess and slip parameters are the reason BKT is used instead of a running percentage. Without them, the update would reduce to "correct raises the score, incorrect lowers it." With them, the evidential weight of an answer depends on how surprising that answer is.

Because a parameter fit requires many learners per skill before its estimates are meaningful, REBYU runs on *Smart Defaults*: hand-set values drawn from the published literature ranges, varied only by information known in advance. Guess and slip vary with the item's difficulty label, and learn varies with the assessment type. Typed answers (short-answer, descriptive, problem-solving, programming, diagram, and critical-thinking questions) use a guess of 0.02, because a typed answer cannot be found by luck the way one of four options can.

| Difficulty | Guess (g) | Slip (s) |
| :---- | :---- | :---- |
| Easy | 0.30 | 0.08 |
| Average | 0.25 | 0.10 |
| Hard | 0.20 | 0.15 |

| Assessment type | Learn (t) |
| :---- | :---- |
| Diagnostic | 0.0125 |
| Lesson quiz | 0.02 |
| Middle-category examination | 0.025 |
| Major examination | 0.03 |
| Mock examination | 0.025 |
| Knowledge check | 0.015 |
| Generated quiz | 0.0125 |

**How the parameters were obtained: manually configured, not trained or pretrained.** The BKT parameters in REBYU were **manually configured** by the researchers. They were not *pretrained*: no parameter set was imported from an external model or a public dataset such as ASSISTments. They were not *independently trained* on REBYU's own data either. The pilot data was used in one place only: every model trained on it agreed on a learning rate between 0.011 and 0.018, so the learning rate was set to about 0.02 to match (Chapter IV). No fitting step runs anywhere in the deployed system. The value used for every answer is resolved by `resolve_parameters` in `python-backend/app/services/parameter_service.py`, which reads the Smart Defaults and records `model_variant = "smart_defaults"` with the event. Every event also stores the exact parameters it was updated with (`bkt_mastery_events.parameters_used`), so the configuration in force for any past answer can be audited.

*Initial model parameters and their basis.*

| Parameter | Value | Basis |
| :---- | :---- | :---- |
| Prior P(L₀) | 0.30 | Within the range of initial-knowledge values reported for standard BKT (Corbett & Anderson, 1995). Set below 0.5 so that a lesson is treated as unknown until evidence says otherwise. |
| Guess g | 0.25 (0.30 easy, 0.20 hard); 0.02 for typed answers | 0.25 is the chance of guessing one of four MCQ options. It is kept at or below 0.30, the bound above which a BKT model is considered degenerate (Baker, Corbett & Aleven, 2008). Typed answers cannot be guessed from options, so they use 0.02. |
| Slip s | 0.10 (0.08 easy, 0.15 hard) | Kept at or below 0.10 for ordinary items, the same degeneracy bound, and raised for hard items where careless errors are more likely. |
| Learn t | 0.02 (0.0125–0.03 by assessment type) | Lower for the diagnostic, where no teaching precedes the item, and higher for middle- and major-category examinations, which follow lesson study. The overall level of about 0.02 matches the learning rate that every model trained on the pilot data agreed on (0.011 to 0.018). |
| Forget f | 0.03 | Small, so a mastered lesson decays slowly between attempts. The in-session copy in the Java engine uses f = 0 because one attempt lasts minutes. |

These values are configuration, not code. They are defined as `fallback_*` and `smart_*` settings in `python-backend/app/core/config.py` and can be overridden through `python-backend/.env`. The Java engine mirrors them in `backend-java/.../adaptive/config/AdaptiveProperties.java`.

*Why the parameters were not trained.* EM estimation of BKT parameters needs many learners per lesson before its estimates are stable. With the pilot population available during development (11 learner accounts, a median of one answer per learner per lesson), a fit explains the few learners it saw rather than the population. Chapter IV tests this directly: parameters fitted by EM on held-out folds varied widely between folds (slip from 0.02 to 0.39), and they predicted unseen learners *less* accurately than the manual configuration (AUC 0.68 for one fitted parameter set shared by all lessons, 0.64 for parameters fitted per lesson, and 0.72 for the Smart Defaults).

*Training procedure, defined but not adopted.* The procedure below is how REBYU's parameters are to be estimated once a real learner cohort exists. It was run offline for the Chapter IV evaluation, and its results were not adopted.

1. **Data.** Export the graded-answer log (`bkt.bkt_mastery_events`): learner, lesson, outcome, and time order.
2. **Split.** Partition by learner, not by answer, so no learner contributes to both training and test (five-fold `GroupKFold`). Also hold out the most recent 20% of answers in time.
3. **Fit.** Estimate prior, learn, guess, and slip by Expectation–Maximization (Baum–Welch) on the training folds. Use five random restarts and keep guess and slip below 0.5 so the "known" and "unknown" states stay identifiable. Fit one shared parameter set and, for lessons with at least 30 training answers, one set per lesson.
4. **Evaluate.** Score AUC, RMSE, log-loss, accuracy, and expected calibration error on the held-out answers, against the Smart Defaults and simple baselines.
5. **Adopt only if better.** Replace a default only when the fitted set is more accurate on held-out learners *and* stable across folds. Neither condition held in the pilot data.

The one parameter the pilot fits agreed on was the learning rate: every fold estimated t between 0.011 and 0.018, well below the earlier value of 0.08. REBYU now uses this data-based value: the learning rate is about 0.02, from 0.0125 to 0.03 by assessment type.

**Equation 1 — predicted probability of a correct answer.** Before the answer is seen, the model states its expectation. This value is logged with every event so that the defaults can be scored against the accumulating response log.

> P(correct) = p · (1 − s) + (1 − p) · g

**Equation 2 — posterior belief after a correct answer.** Bayes' theorem is applied to the observed outcome. The numerator is the probability of answering correctly *while knowing*; the denominator is the total probability of answering correctly by any route.

> p′ = [ p · (1 − s) ] / [ p · (1 − s) + (1 − p) · g ]

**Equation 3 — posterior belief after an incorrect answer.** The same reasoning applied to the complementary outcome: of all the ways the learner could have answered incorrectly, what share involved knowing the lesson anyway?

> p′ = [ p · s ] / [ p · s + (1 − p) · (1 − g) ]

**Equation 4 — partial credit.** Diagram, programming, and descriptive items are rarely scored 0 or 1. Following Wang and Heffernan (2013), REBYU blends the two posteriors by the share of the item actually earned, *u*, so a half-marked diagram carries half the evidential weight of a fully correct answer rather than being rounded to one or the other.

> p′ = u · p′(correct) + (1 − u) · p′(incorrect),  where u ∈ [0, 1]

**Equation 5 — the learning transition.** Attempting an item is itself an opportunity to learn, so the revised belief is advanced one step through the Markov transition before being stored.

> P(Lₙ₊₁) = p′ · (1 − f) + (1 − p′) · t

**Mastery bands.** The stored probability is reported to learners and staff through four bands: *mastered* at 0.85 and above, *good* at 0.70 and above, *developing* at 0.40 and above, and *weak* below 0.40.

**Algorithm 1 — the per-answer BKT update.**

```
Input : learner L, lesson K, correctness r, score u, item difficulty d,
        assessment type a
Output: updated mastery probability for (L, K)

1  params ← SmartDefaults(difficulty = d, assessmentType = a)
2  row    ← SELECT mastery FROM learner_lesson_mastery
             WHERE learner = L AND lesson = K FOR UPDATE
3  p      ← row exists ? row.mastery : params.prior
4  p      ← clamp(p, 1e−12, 1 − 1e−12)
5  predicted ← p·(1 − s) + (1 − p)·g                      // Equation 1
6  p_right   ← p·(1 − s) / ( p·(1 − s) + (1 − p)·g )       // Equation 2
7  p_wrong   ← p·s       / ( p·s + (1 − p)·(1 − g) )       // Equation 3
8  weight    ← (u given) ? clamp(u, 0, 1) : (r ? 1 : 0)
9  posterior ← weight·p_right + (1 − weight)·p_wrong       // Equation 4
10 mastery   ← clamp( posterior·(1 − f) + (1 − posterior)·t, 0, 1 )   // Equation 5
11 UPDATE the row to mastery; append a history record and the mastery event
12 recompute the lesson band and the learner's category priorities
```

Line 2 is significant for correctness rather than for the mathematics: the row is read with a write lock, so two answers arriving at the same instant cannot overwrite one another's update.

**Worked example.** Taking an average-difficulty lesson-quiz item with the deployed values p = 0.30, g = 0.25, s = 0.10, t = 0.02, and f = 0.03.

| Outcome | Posterior (Equations 2–4) | Mastery after (Equation 5) | Movement |
| :---- | :---- | :---- | :---- |
| Correct | 0.27 / 0.445 = 0.607 | 0.607 × 0.97 + 0.393 × 0.02 = **0.597** | 0.30 → 0.60 |
| Incorrect | 0.03 / 0.555 = 0.054 | 0.054 × 0.97 + 0.946 × 0.02 = **0.071** | 0.30 → 0.07 |
| Half marks (u = 0.5) | 0.5 × 0.607 + 0.5 × 0.054 = 0.330 | 0.330 × 0.97 + 0.670 × 0.02 = **0.334** | 0.30 → 0.33 |

The incorrect answer moves the estimate further than the correct one. This asymmetry is intended and follows directly from the parameters: with a 25 % guess rate a single correct answer is weak evidence of knowledge, whereas with only a 10 % slip rate an incorrect answer is strong evidence of its absence.

#### **Item Response Theory (IRT)**

IRT places learner ability and item difficulty on a single common scale, so that a score can be interpreted in the light of how hard the served items actually were. REBYU implements the three-parameter logistic (3PL) model with a Bayesian ability update, which allows theta to be revised after every single answer rather than estimated only at the end of a paper.

**Item parameters.** Every question carries three parameters, clamped to the ranges below when the item is loaded.

| Parameter | Meaning | Range | Default |
| :---- | :---- | :---- | :---- |
| a (discrimination) | how sharply the item separates stronger from weaker learners | 0.2 – 4.0 | 1.0 |
| b (difficulty) | the item's position on the same scale as theta | −4.0 – 4.0 | −1.5 easy, 0.0 average, +1.5 hard, then measured from learners' answers |
| c (guessing floor) | the lower asymptote, the chance of a correct answer at very low ability | 0.0 – 0.5 | 0.25 MCQ, 0.5 true/false, 0 typed |

Critical-thinking items are assigned a higher discrimination, since they separate ability more sharply than recall items of the same nominal difficulty. The guessing floor c depends on the question type: 0.25 for multiple-choice questions (one chance in four), 0.5 for true-or-false questions, and 0 for typed answers and multiple-answer questions, which cannot be guessed in one try.

**Difficulty measured from learners' answers.** Every night, and whenever an administrator asks, REBYU measures how hard each question really is from the answers learners have given (`ItemCalibrationService`). For every question with at least 5 scored answers, it finds the difficulty b that best explains which learners answered it correctly, given each learner's ability score at the time, starting from the value of the question's label. The measured b is stored in `questions.irt_difficulty` and used in place of the label's value. Once a question has 30 or more answers, its easy, average, or hard label is also corrected when the measured b falls in another band (below −0.75 easy, above +0.75 hard).

**Ability scale.** Theta is bounded to [−3.0, +3.0] and every learner begins an attempt at the baseline 0.0. The posterior standard deviation, sigma, begins at the prior value 1.7 and is floored at 0.75 so that the model never becomes so confident that it stops responding to new evidence.

**Equation 6 — the item characteristic curve.** The probability that a learner of ability theta answers an item correctly is a logistic curve rising from the guessing floor *c* to 1.

> P(θ) = c + (1 − c) · 1 / ( 1 + e^(−a(θ − b)) )

Only the difference θ − b affects the result: ability is meaningful only relative to difficulty. At θ − b = −1.5 the probability is about 0.18; at θ − b = 0 it is exactly 0.50; at θ − b = +1.5 it is about 0.82.

**Equation 7 — Fisher information.** Information quantifies how much one item tells the system about a learner at a given ability, and is the criterion by which the next question is chosen.

> I(θ) = a² · (q / p) · [ (p − c) / (1 − c) ]²,  where p = P(θ) and q = 1 − p

Information peaks where p = 0.5. An item the learner would answer correctly about half the time is maximally informative, because its outcome is genuinely uncertain; an item they would certainly pass, or certainly fail, yields almost nothing. This single property is what makes the assessment adaptive.

**Equations 8 to 11 — the Bayesian ability update.** After each answer, the observed score *u* (0 to 1, so partial credit is carried through) is compared with the model's expectation *p*, and theta is moved by an amount scaled by the system's current uncertainty.

> (8) gradient = a · (u − p) · (p − c) / [ p · (1 − c) ]  — with c = 0 this reduces to a(u − p)
>
> (9) gain = σ² / ( 1 + σ² · I(θ) )
>
> (10) θ′ = clamp( θ + gain · gradient, −3.0, +3.0 )
>
> (11) σ′ = max( 0.75, √( 1 / ( 1/σ² + I(θ) ) ) )

Three ideas carry the update. The term (u − p) is *surprise*: the learner scored *u* where the model expected *p*. The *gain* is the step size: large while uncertainty is high, shrinking as sigma falls, so the estimate converges instead of oscillating. And sigma, the uncertainty itself, only ever decreases, which is why the first few answers of an attempt move theta much further than the last few.

**Equation 12 — standard error over a completed attempt.** Once an attempt is finished, the precision of its final estimate is computed from the information contributed by every item served.

> SE(θ) = max( 0.75, 1 / √( 1/1.7² + Σᵢ I(θ, itemᵢ) ) )

**Equation 13 — the proficiency rating.** Theta is a statistical quantity on an unfamiliar scale, so it is linearly rescaled to a 0–100 rating for presentation.

> rating = [ (θ − θ_min) / (θ_max − θ_min) ] × 100 = [ (θ + 3) / 6 ] × 100

| θ | Rating | Band |
| :---- | :---- | :---- |
| −3.0 | 0 | Novice |
| −1.5 | 25 | Developing |
| **0.0** | **50** | **Proficient** (the pass line) |
| +1.5 | 75 | Advanced |
| +3.0 | 100 | Advanced |

Ratings of 75 and above are reported as *Advanced*, 50 and above as *Proficient*, 25 and above as *Developing*, and below 25 as *Novice*. A forfeited attempt returns 0 regardless of the theta it held while running, and a deliberately non-adaptive paper — the diagnostic and the mock examinations, which serve fixed item sets — carries a percentage score only and no proficiency rating.

**Algorithm 2 — adaptive item selection.** Equation 7 decides which item is most informative, but a usable examination must also cover the syllabus, concentrate on weak lessons, avoid repeating questions, and preserve a realistic mix of question types. The selector therefore applies the information criterion inside a sequence of filters.

```
Input : session state (θ, served items, per-lesson p(known), pool counts),
        candidate pool, settings (explorationWeight, topK, softStart)
Output: the next question, or none

1  discard candidates already served in this attempt, and any whose stem
   duplicates or closely resembles a stem already served
2  keep only candidates whose |b − θ| is within 0.75 of the closest
   available item, so the served item sits at the learner's level
3  group the survivors into four exposure tiers — UNSEEN, NEW_THIS_CYCLE,
   SEEN_THIS_CYCLE, REPEAT — and retain only the best tier present, so a
   question is reused only when nothing fresher exists
4  focus plan: lessons whose p(known) < 0.50 are weak; allocate 50 % of the
   paper across them in proportion to (1 − p(known)), and the remaining 50 %
   across the other lessons in proportion to pool size
5  choose the lesson maximising
        coverageDeficit + explorationWeight · p(known)·(1 − p(known)) + noise
   where coverageDeficit = max(0, targetShare − servedShare)
6  within that lesson and tier, rank candidates by
        I(θ, item) × typeWeight(item),
   typeWeight = max(0.15, 1 + 3·(targetShare_type − servedShare_type))
7  on the first item of a soft-start attempt, restrict to |b − μ₀| ≤ 1.0
8  return a uniformly random pick from the top-K of the ranking
```

Step 4 is the mechanism behind the platform's weak-topic focus: half of every adaptive paper is drawn from the lessons the learner's BKT estimates mark as weak, weighted so that the weakest lesson receives the largest share. Step 5 adds an exploration term, p(1 − p), which is largest where the mastery estimate is most uncertain, so the paper also investigates lessons the system knows least about. Step 6 keeps the question-type mix close to the mix of the real certification paper. Step 8 randomises within the top-K rather than always serving the single most informative item, which prevents two learners of equal ability from receiving identical papers.

**Worked example.** Starting from θ = 0 with σ = 1.7, a = 1.0, and c = 0 (a typed-answer item).

| Item and outcome | p | I(θ) | θ after |
| :---- | :---- | :---- | :---- |
| Average (b = 0), correct | 0.500 | 0.250 | **+0.839** |
| Hard (b = +1.5), correct | 0.182 | 0.149 | **+1.651** |
| Easy (b = −1.5), incorrect | 0.818 | 0.149 | **−1.651** |

A surprising answer moves theta roughly twice as far as an expected one. Over a run of five consecutive correct average-difficulty answers, theta advances to +0.839, +1.213, +1.446, +1.614, and +1.744, with sigma falling from 1.7 to 1.295, 1.113, 1.008, 0.938, and 0.885 and the reported rating rising from 50 to 64, 70, 74, 77, and 79. The successive steps are +0.84, +0.37, +0.23, +0.17, and +0.13: as uncertainty falls, the gain of Equation 9 falls with it, and the estimate converges rather than running away.

#### **AI Coach Support**

The AI Coach Support component uses retrieval-augmented generation grounded in verified course materials to provide focused, context-aware hints and guidance while minimizing unsupported responses. The learner's current BKT mastery estimates are supplied to the coach as read-only context, so its explanations can be aimed at the topics the model has identified as weak, but the coach does not itself write to the mastery model.

#### **Integration of the two models**

Both models are driven by the same event — a single submitted answer — but they run on different paths, because they are needed at different moments.

```
learner submits an answer
        │
        ├──► IRT  (Java, synchronous, inside the submit transaction)
        │         Equations 6–11 update θ and σ for this attempt
        │         Algorithm 2 selects the next question
        │         Equations 12–13 produce the proficiency rating at the end
        │
        └──► BKT  (transactional outbox → Python service, asynchronous)
                  Algorithm 1 updates mastery for the lesson behind the item
                  feeds study-plan order, weak-topic lists, category
                  priorities, and the readiness score
```

The IRT update is synchronous because the next question cannot be chosen until theta has moved. The BKT update travels through a transactional outbox: the mastery event is written to the database in the same transaction as the answer itself and delivered to the Python service afterwards by a dispatcher. A slow or unavailable AI service therefore never delays a learner's submission, and no mastery update can be lost, because an undelivered event remains in the outbox until it succeeds. For item selection within a live attempt, where a round trip to the Python service would be too slow, the Java engine maintains its own in-session copy of the binary BKT update using the same parameter defaults, and the authoritative, partial-credit, persisted estimate is the one maintained by the Python service.

The Analytics and Decision Layer converts these outputs into personalized learning interventions. It identifies low-mastery topics, increases their representation in upcoming quizzes and mock examinations through the focus plan of Algorithm 2, and combines accuracy, consistency, mastery, and engagement data to generate a readiness or confidence score. This enables the platform to recommend the areas that require the learner's immediate attention.

Finally, the Presentation Layer delivers these insights through learner-facing dashboards. It presents progress charts, topic-mastery indicators, weak-area summaries, confidence scores, proficiency ratings, and personalized study roadmaps, helping learners clearly understand their current readiness and next steps toward certification.
