import asyncio

from langgraph.graph import StateGraph, START, END
from app.utils.helpers import get_checkpointer

from .nodes import (
    MAJOR_PHASE,
    MIDDLE_PHASE,
    LESSON_PHASE,
    capture_document_visuals_node,
    document_ingestion_node,
    validate_documents_node,
    route_after_validation,
    curriculum_planning_agent_node,
    await_curriculum_review_node,
    route_after_review,
    apply_major_edit,
    apply_middle_edit,
    apply_lesson_edit,
    major_generate_node,
    major_validate_node,
    middle_generate_node,
    middle_validate_node,
    lesson_content_node,
    lesson_quiz_generate_node,
    lesson_validate_node,
    route_after_middle_advance,
    route_after_major_advance,
    generate_diagnostic_exam_node,
    await_diagnostic_exam_review_node,
    generate_mock_exam_node,
    await_mock_exam_review_node,
    generate_question_bank_node,
    await_question_bank_review_node,
)
from app.graphs.instrumentation import instrument
from .format_check import check_question_formats_node
from .references import compile_references_node
from .question_audit import (
    audit_questions_node,
    await_duplicate_review_node,
    find_duplicates_node,
    replace_duplicates_node,
    route_after_duplicate_check,
    route_after_replacing,
)
from .review_loop import register_phase
from .state import CertificationState

CERTIFICATION_ASSESSMENTS_GATE = "certification_assessments_gate"


def _certification_assessments_gate(state: CertificationState) -> dict:
    """A junction, not a step. Writes nothing; the router below decides."""
    return {}


def route_certification_assessments(state: CertificationState) -> str:
    """Skip the certification-wide exams when this run is an addition.

    `existing_curriculum` is set only for an append (see the handler that seeds
    it), so a normal build is unaffected and takes the "full" path exactly as
    before.
    """
    return "append" if (state.get("existing_curriculum") or "").strip() else "full"


def _has_questions(state, key: str) -> bool:
    """Whether this exam was already drafted (even if it came back empty --
    an empty exam is the review's call, not a reason to write it twice)."""
    return isinstance(state.get(key), dict)


def _after_bank(state) -> str:
    """After the bank's review: regenerate it, or go on to the diagnostic.

    The diagnostic was normally drafted alongside the bank, so this goes
    straight to its review. A run checkpointed before the three were drafted
    together has no diagnostic yet and generates it here instead.

    An append goes on too: its diagnostic and mock are rebuilt over the whole
    certification -- what existed and what was just added -- and replace the
    old ones when stored (see `persist_generated_assessments`)."""
    if route_after_review(state) == "regenerate":
        return "regenerate"
    return "diagnostic_review" if _has_questions(state, "diagnostic_exam") else "diagnostic"


def _after_diagnostic(state) -> str:
    """Same as `_after_bank`, one exam on: review the drafted mock, or write it."""
    if route_after_review(state) == "regenerate":
        return "regenerate"
    return "mock_review" if _has_questions(state, "mock_exam") else "mock"


def _drafted(node):
    """Runs one of the three final assessments as a parallel draft.

    The question bank, diagnostic exam and mock exam do not depend on each
    other, so they are written at the same time and the duplicate audit runs
    once over all three afterwards (it already keeps an exam's copy of a
    question over the bank's). Each writes its own state key; `status` is the
    one key all three set, and parallel writes to an un-reduced key are an
    error in LangGraph, so the drafts leave it out.
    """

    async def draft(state):
        result = await node(state)
        if isinstance(result, dict):
            result = {key: value for key, value in result.items() if key != "status"}
        return result

    draft.__name__ = f"draft_{node.__name__}"
    return draft


def _start_final_assessments(state: CertificationState) -> dict:
    """A junction that fans out to the three drafts. Writes nothing."""
    return {"status": "FINAL_ASSESSMENTS_STARTED"}


def build_certification_graph(checkpointer):
    """Assembles and compiles the graph against the given checkpointer.

    Shape:

        check question formats -> ingest -> compile references -> plan curriculum -> [review]
        FOR EACH major:
            FOR EACH middle under it:
                FOR EACH lesson under it: content -> quiz -> validate -> [review]
                middle quiz (from those lessons) -> validate -> [review]
            major quiz (from every lesson under it) -> validate -> [review]
        bank + diagnostic + mock (drafted together) -> bank [review] -> diagnostic [review]
            -> mock [review] -> duplicate check -> [duplicate review] -> replace -> (check again) -> finalize references -> END

    Bottom-up and interleaved, because every assessment is generated *from the
    content it tests*. The previous shape ran three flat passes -- all majors,
    then all middles, then all lessons -- so each category quiz was written
    before a single lesson existed and had nothing to draw on but the
    category's one-line description; the exams likewise sampled the outline
    rather than the teaching. The nesting is produced by `LESSON_PHASE`'s
    `in_scope` boundary test and the two advance routers, not by nested
    subgraphs -- see `nodes.route_after_middle_advance`.

    Categories generate only a quiz: per Q2 they are organizational, and all
    instructional content belongs to lessons.

    Previously each phase fanned out with Send() and took a *single* review
    covering every item, so an admin could not approve one category and
    reject another. The loops below walk one item at a time; "Approve
    Remaining" (see review_loop) lets a reviewer drain the rest of a phase
    once they have seen enough.

    Kept synchronous and dependency-injected: it does no I/O itself, so tests
    can compile against an InMemorySaver with no database.
    """
    workflow = StateGraph(CertificationState)

    workflow.add_node("validate_documents", instrument(validate_documents_node, "validate_documents"))
    workflow.add_node(
        "capture_document_visuals", instrument(capture_document_visuals_node, "capture_document_visuals")
    )
    workflow.add_node("ingest_documents", instrument(document_ingestion_node, "ingest_documents"))
    workflow.add_node("compile_references", instrument(compile_references_node, "compile_references"))
    workflow.add_node("plan_curriculum", instrument(curriculum_planning_agent_node, "plan_curriculum"))
    workflow.add_node("await_curriculum_review", await_curriculum_review_node)

    # First step: drop ticked question formats the real exam does not use, so no
    # stage writes them (see `format_check`).
    workflow.add_node(
        "check_question_formats", instrument(check_question_formats_node, "check_question_formats")
    )
    workflow.add_edge(START, "check_question_formats")
    workflow.add_edge("check_question_formats", "validate_documents")
    workflow.add_conditional_edges(
        "validate_documents",
        route_after_validation,
        {"continue": "capture_document_visuals", "stop": END},
    )
    workflow.add_edge("capture_document_visuals", "ingest_documents")
    workflow.add_edge("ingest_documents", "compile_references")
    workflow.add_edge("compile_references", "plan_curriculum")
    workflow.add_edge("plan_curriculum", "await_curriculum_review")
    workflow.add_conditional_edges(
        "await_curriculum_review",
        route_after_review,
        {"approve": LESSON_PHASE.gate, "regenerate": "plan_curriculum"},
    )

    register_phase(
        workflow,
        LESSON_PHASE,
        generate_node=None,
        validate_node=lesson_validate_node,
        exit_to=MIDDLE_PHASE.gate,
        apply_edit_fn=apply_lesson_edit,
        generate_chain=[
            ("lesson_content", lesson_content_node),
            ("lesson_quiz_generate", lesson_quiz_generate_node),
        ],
    )
    register_phase(
        workflow,
        MIDDLE_PHASE,
        generate_node=middle_generate_node,
        validate_node=middle_validate_node,
        exit_to=MAJOR_PHASE.gate,
        apply_edit_fn=apply_middle_edit,
        advance_router=route_after_middle_advance,
        advance_targets={"lessons": LESSON_PHASE.gate, "major": MAJOR_PHASE.gate},
    )
    register_phase(
        workflow,
        MAJOR_PHASE,
        generate_node=major_generate_node,
        validate_node=major_validate_node,
        exit_to=CERTIFICATION_ASSESSMENTS_GATE,
        apply_edit_fn=apply_major_edit,
        advance_router=route_after_major_advance,
        advance_targets={"lessons": LESSON_PHASE.gate, "exams": CERTIFICATION_ASSESSMENTS_GATE},
    )

    workflow.add_node(CERTIFICATION_ASSESSMENTS_GATE, _certification_assessments_gate)
    workflow.add_conditional_edges(
        CERTIFICATION_ASSESSMENTS_GATE,
        route_certification_assessments,
        {"full": "start_final_assessments", "append": "start_final_assessments"},
    )

    # The bank, diagnostic and mock exam are drafted at the same time, then
    # audited together. Each draft reports under its usual stage name, so the
    # progress view reads the same. The `generate_*` nodes below stay for
    # regenerating one of them after review, and for runs checkpointed before
    # this layout.
    workflow.add_node("start_final_assessments", _start_final_assessments)
    workflow.add_node(
        "draft_question_bank",
        instrument(_drafted(generate_question_bank_node), "generate_question_bank"),
    )
    workflow.add_node(
        "draft_diagnostic_exam",
        instrument(_drafted(generate_diagnostic_exam_node), "generate_diagnostic_exam"),
    )
    workflow.add_node(
        "draft_mock_exam",
        instrument(_drafted(generate_mock_exam_node), "generate_mock_exam"),
    )
    for draft in ("draft_question_bank", "draft_diagnostic_exam", "draft_mock_exam"):
        workflow.add_edge("start_final_assessments", draft)

    workflow.add_node("generate_diagnostic_exam", instrument(generate_diagnostic_exam_node, "generate_diagnostic_exam"))
    workflow.add_node("await_diagnostic_exam_review", await_diagnostic_exam_review_node)
    workflow.add_node("generate_mock_exam", instrument(generate_mock_exam_node, "generate_mock_exam"))
    workflow.add_node("await_mock_exam_review", await_mock_exam_review_node)
    workflow.add_node("generate_question_bank", instrument(generate_question_bank_node, "generate_question_bank"))
    workflow.add_node("audit_questions", instrument(audit_questions_node, "audit_questions"))
    workflow.add_node("await_question_bank_review", await_question_bank_review_node)

    # The duplicate check comes last, once all three are reviewed: an exam
    # regenerated during its own review is checked too, and the admin decides
    # what happens to each duplicate (see `question_audit`). `audit_questions`
    # stays registered only for runs checkpointed in front of it.
    workflow.add_edge(
        ["draft_question_bank", "draft_diagnostic_exam", "draft_mock_exam"], "await_question_bank_review"
    )
    workflow.add_edge("generate_question_bank", "await_question_bank_review")
    workflow.add_edge("audit_questions", "await_question_bank_review")
    workflow.add_conditional_edges(
        "await_question_bank_review",
        _after_bank,
        {
            "regenerate": "generate_question_bank",
            "diagnostic": "generate_diagnostic_exam",
            "diagnostic_review": "await_diagnostic_exam_review",
            "done": "finalize_references",
        },
    )
    workflow.add_edge("generate_diagnostic_exam", "await_diagnostic_exam_review")
    workflow.add_conditional_edges(
        "await_diagnostic_exam_review",
        _after_diagnostic,
        {
            "mock": "generate_mock_exam",
            "mock_review": "await_mock_exam_review",
            "regenerate": "generate_diagnostic_exam",
        },
    )
    workflow.add_edge("generate_mock_exam", "await_mock_exam_review")
    workflow.add_conditional_edges(
        "await_mock_exam_review",
        route_after_review,
        {"approve": "find_duplicates", "regenerate": "generate_mock_exam"},
    )

    workflow.add_node("find_duplicates", instrument(find_duplicates_node, "find_duplicates"))
    workflow.add_node("await_duplicate_review", await_duplicate_review_node)
    workflow.add_node("replace_duplicates", instrument(replace_duplicates_node, "replace_duplicates"))
    workflow.add_conditional_edges(
        "find_duplicates", route_after_duplicate_check, {"review": "await_duplicate_review", "done": "finalize_references"}
    )
    workflow.add_edge("await_duplicate_review", "replace_duplicates")
    workflow.add_conditional_edges(
        "replace_duplicates", route_after_replacing, {"check": "find_duplicates", "done": "finalize_references"}
    )

    # The reference list again, now that the lessons and questions exist: where
    # each part of the certification came from (see `references`).
    workflow.add_node("finalize_references", instrument(compile_references_node, "finalize_references"))
    workflow.add_edge("finalize_references", END)

    return workflow.compile(checkpointer=checkpointer)


_graph = None
_graph_lock = asyncio.Lock()


async def get_certification_graph():
    """Process-wide singleton, built on first use.

    Previously this module did `certification_graph = build_certification_graph()`
    at import scope, which opened a Postgres connection just to import
    `app.main` -- so the app could not start (and no test could run) without
    a live database.
    """
    global _graph
    if _graph is not None:
        return _graph
    async with _graph_lock:
        if _graph is None:
            _graph = build_certification_graph(await get_checkpointer())
    return _graph
