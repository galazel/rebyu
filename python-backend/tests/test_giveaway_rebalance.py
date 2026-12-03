"""Generated questions whose correct option is the longest get their options evened out.

The CHRM and CIE banks came back with the key as the longest option in 79.9% of
questions: the length rule only logged, so nothing made the model change it.
"""

from __future__ import annotations

from app.ai import invocation
from app.schemas.certification.question_schema import QuestionBatch, QuestionDraft, length_giveaway

STEM = "Which control best limits the damage of a stolen administrator password?"
EXPLAINS = [
    "Explains why this option is or is not right.",
    "Explains why this option is or is not right.",
    "Explains why this option is or is not right.",
    "Explains why this option is or is not right.",
]


def _mcq(choices: list[str], correct: int = 1, stem: str = STEM) -> QuestionDraft:
    return QuestionDraft(
        question_type="MCQ",
        question=stem,
        choices=choices,
        correct_choice_index=correct,
        explanation="States what the item tests and why the key is right.",
        choice_explanations=EXPLAINS,
    )


GIVEAWAY = ["Antivirus", "Multi-factor authentication on every administrator sign-in", "Backups", "Firewall"]
BALANCED = [
    "Antivirus scanning on every administrator workstation",
    "Multi-factor authentication on every administrator sign-in",
    "Nightly backups of every administrator home directory",
    "A perimeter firewall in front of the administrator subnet",
]


def _fake(monkeypatch, replies):
    calls = []

    async def fake(_factory, prompt, **kwargs):
        calls.append(prompt)
        return QuestionBatch(scope="s", questions=replies[len(calls) - 1])

    monkeypatch.setattr(invocation, "invoke_agent", fake)
    return calls


def test_the_fixture_is_a_giveaway_and_the_fix_is_not():
    assert length_giveaway(GIVEAWAY, {1})
    assert length_giveaway(BALANCED, {1}) is None


async def test_a_giveaway_is_rebalanced(monkeypatch):
    calls = _fake(monkeypatch, [[_mcq(BALANCED)]])
    out = await invocation.rebalance_giveaway_options("s", "c", [_mcq(GIVEAWAY)])
    assert len(calls) == 1
    assert out[0].choices == BALANCED
    assert out[0].correct_choice_index == 1


async def test_balanced_questions_cost_no_call(monkeypatch):
    calls = _fake(monkeypatch, [])
    out = await invocation.rebalance_giveaway_options("s", "c", [_mcq(BALANCED)])
    assert calls == [] and out[0].choices == BALANCED


async def test_a_repair_that_moves_the_key_is_refused(monkeypatch):
    _fake(monkeypatch, [[_mcq(BALANCED, correct=2)], [_mcq(BALANCED, correct=2)]])
    out = await invocation.rebalance_giveaway_options("s", "c", [_mcq(GIVEAWAY)])
    assert out[0].choices == GIVEAWAY   # kept as written, not lost


async def test_a_repair_that_changes_the_stem_is_refused(monkeypatch):
    other = _mcq(BALANCED, stem="What is the primary purpose of a database index structure?")
    _fake(monkeypatch, [[other], [other]])
    out = await invocation.rebalance_giveaway_options("s", "c", [_mcq(GIVEAWAY)])
    assert out[0].question == STEM and out[0].choices == GIVEAWAY


async def test_a_second_round_gets_a_second_chance(monkeypatch):
    still_long = ["Antivirus", "Multi-factor authentication on every administrator sign-in", "Backups now", "Firewall"]
    calls = _fake(monkeypatch, [[_mcq(still_long)], [_mcq(BALANCED)]])
    out = await invocation.rebalance_giveaway_options("s", "c", [_mcq(GIVEAWAY)])
    assert len(calls) == 2 and out[0].choices == BALANCED


async def test_a_failed_call_keeps_the_originals(monkeypatch):
    async def boom(*_a, **_k):
        raise RuntimeError("provider down")

    monkeypatch.setattr(invocation, "invoke_agent", boom)
    out = await invocation.rebalance_giveaway_options("s", "c", [_mcq(GIVEAWAY)])
    assert out[0].choices == GIVEAWAY
