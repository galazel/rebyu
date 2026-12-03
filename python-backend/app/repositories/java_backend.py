"""Read/write helpers over the Java-owned tables in app.db.java_tables.

Used by the Phase 6 RabbitMQ consumers, which run outside any request scope
and therefore manage their own short-lived sessions rather than depending on
FastAPI's get_db().
"""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import func, insert, inspect, select, text, update
from sqlalchemy.orm import Session

from app.db.java_tables import (
    assessment_attempts,
    certification_exam_formats,
    certification_exam_sections,
    certifications,
    choices,
    diagram_question_configs,
    exam_questions,
    exam_types,
    exams,
    generation_requests,
    knowledge_documents,
    learners,
    lessons,
    major_categories,
    middle_categories,
    middle_reflections,
    notifications,
    programming_question_configs,
    questions,
    text_question_configs,
)


logger = logging.getLogger(__name__)


def get_generation_request(session: Session, generation_request_id: int) -> dict[str, Any] | None:
    row = session.execute(
        select(generation_requests).where(
            generation_requests.c.generation_request_id == generation_request_id
        )
    ).mappings().first()
    return dict(row) if row else None


def mark_generation_request_processing(session: Session, generation_request_id: int) -> None:
    session.execute(
        update(generation_requests)
        .where(generation_requests.c.generation_request_id == generation_request_id)
        .values(status="PROCESSING", updated_at=datetime.now(timezone.utc))
    )
    session.commit()


def mark_generation_request_done(session: Session, generation_request_id: int) -> None:
    now = datetime.now(timezone.utc)
    session.execute(
        update(generation_requests)
        .where(generation_requests.c.generation_request_id == generation_request_id)
        .values(status="DONE", updated_at=now, completed_at=now)
    )
    session.commit()


def mark_generation_request_failed(session: Session, generation_request_id: int, error_message: str) -> None:
    session.execute(
        update(generation_requests)
        .where(generation_requests.c.generation_request_id == generation_request_id)
        .values(status="FAILED", error_message=error_message, updated_at=datetime.now(timezone.utc))
    )
    session.commit()


def delete_empty_certification(session: Session, certification_id: int) -> bool:
    """Removes a certification that a rejected run left behind.

    The certification row is created in Java *before* the run starts, because
    the run needs something to attach its output to. When the document auditor
    then refuses the documents, nothing is ever attached, and what remains is a
    Draft card with no curriculum -- and, worse, a row that holds the title
    against the unique index, so retrying with the same name fails with a
    duplicate-key error rather than working.

    Guarded rather than trusted: the delete only proceeds when the
    certification genuinely has no major categories. Anything with structure is
    a run that got further than validation, and deleting it would destroy work
    an admin may want to keep. Returns whether the row was removed.

    Dependents go first. The schema comes from Hibernate, whose foreign keys
    carry no ON DELETE CASCADE, so a bare delete of the parent raises instead
    of cascading.
    """
    has_structure = session.execute(
        text(
            "SELECT 1 FROM major_categories WHERE certification_id = :cid LIMIT 1"
        ),
        {"cid": certification_id},
    ).first()

    if has_structure is not None:
        logger.warning(
            "Refusing to remove certification %s: it has major categories.",
            certification_id,
        )
        return False

    session.execute(
        text(
            "DELETE FROM knowledge_document_images WHERE knowledge_document_id IN "
            "(SELECT knowledge_document_id FROM knowledge_documents WHERE certification_id = :cid)"
        ),
        {"cid": certification_id},
    )
    session.execute(
        text("DELETE FROM knowledge_documents WHERE certification_id = :cid"),
        {"cid": certification_id},
    )
    session.execute(
        text("DELETE FROM generation_requests WHERE certification_id = :cid"),
        {"cid": certification_id},
    )
    session.execute(
        text("DELETE FROM certifications WHERE certification_id = :cid"),
        {"cid": certification_id},
    )
    session.commit()

    logger.info("Removed empty certification %s after a rejected run", certification_id)
    return True


def get_lesson(session: Session, lesson_id: int) -> dict[str, Any] | None:
    row = session.execute(
        select(lessons.c.lesson_id, lessons.c.name, lessons.c.lesson_component_structure).where(
            lessons.c.lesson_id == lesson_id
        )
    ).mappings().first()
    return dict(row) if row else None


def get_certification(session: Session, certification_id: int) -> dict[str, Any] | None:
    row = session.execute(
        select(certifications).where(certifications.c.certification_id == certification_id)
    ).mappings().first()
    return dict(row) if row else None


_COLUMN_CACHE: dict[tuple[str, str], bool] = {}


def has_column(session: Session, table: str, column: str) -> bool:
    """Whether a Java-owned column exists yet.

    The Java backend owns the schema and adds a column when it boots with the
    new entity field. Until then, naming the column would fail the statement,
    so callers skip it. Checked once per process per column.
    """
    key = (table, column)
    if key not in _COLUMN_CACHE:
        names = {c["name"] for c in inspect(session.connection()).get_columns(table)}
        _COLUMN_CACHE[key] = column in names
        if not _COLUMN_CACHE[key]:
            logger.warning("%s.%s is missing; it is skipped until the Java backend has been redeployed",
                           table, column)
    return _COLUMN_CACHE[key]


def list_knowledge_documents(
    session: Session, certification_id: int, use_case: str
) -> list[dict[str, Any]]:
    """The documents a generation run reads.

    A document marked NOT_CLEARED (REBYU has no permission to use it) stays on
    record but is never read: everything generated is drawn from these.
    """
    query = select(knowledge_documents).where(
        knowledge_documents.c.certification_id == certification_id,
        knowledge_documents.c.use_case == use_case,
        knowledge_documents.c.status == "READY",
    )
    if has_column(session, "knowledge_documents", "usage_permission"):
        query = query.where(text("usage_permission IS DISTINCT FROM 'NOT_CLEARED'"))
    rows = session.execute(query).mappings().all()
    return [dict(row) for row in rows]


def list_reference_documents(session: Session, certification_id: int) -> list[dict[str, Any]]:
    """Every stored document of a certification with whatever provenance it has.

    `SELECT *` on purpose: provenance columns may not exist yet on an older
    database, and the caller reads them with `.get`.
    """
    rows = session.execute(
        text(
            "SELECT * FROM knowledge_documents WHERE certification_id = :cid AND status = 'READY' "
            "ORDER BY uploaded_at, knowledge_document_id"
        ),
        {"cid": certification_id},
    ).mappings().all()
    return [dict(row) for row in rows]


def list_lessons_for_references(session: Session, certification_id: int) -> list[dict[str, Any]]:
    """The certification's own lessons (not institution modules) with their blocks and,
    once the column exists, where their text came from."""
    origin = "l.content_source" if has_column(session, "lessons", "content_source") else "NULL"
    rows = session.execute(
        text(
            f"SELECT l.lesson_id, l.name, l.lesson_component_structure, {origin} AS content_source "
            "FROM lessons l "
            "JOIN middle_categories mc ON mc.middle_category_id = l.middle_category_id "
            "JOIN major_categories mj ON mj.major_category_id = mc.major_category_id "
            "WHERE mj.certification_id = :cid AND mj.owner_department_id IS NULL "
            "ORDER BY l.lesson_id"
        ),
        {"cid": certification_id},
    ).mappings().all()
    return [dict(row) for row in rows]


def list_questions_for_references(session: Session, certification_id: int) -> list[dict[str, Any]]:
    """The certification's own top-level questions with whatever provenance they carry."""
    has_source = has_column(session, "questions", "source")
    source = "q.source" if has_source else "NULL"
    reference = "q.source_reference" if has_source else "NULL"
    rows = session.execute(
        text(
            f"SELECT q.question_id, q.question_text, {source} AS source, {reference} AS source_reference "
            "FROM questions q "
            "JOIN lessons l ON l.lesson_id = q.lesson_id "
            "JOIN middle_categories mc ON mc.middle_category_id = l.middle_category_id "
            "JOIN major_categories mj ON mj.major_category_id = mc.major_category_id "
            "WHERE mj.certification_id = :cid AND mj.owner_department_id IS NULL "
            "AND q.parent_question_id IS NULL AND q.owner_department_id IS NULL"
        ),
        {"cid": certification_id},
    ).mappings().all()
    return [dict(row) for row in rows]


def save_certification_references(session: Session, certification_id: int, payload_json: str) -> bool:
    """Writes the compiled reference list onto the certification; False when the
    column does not exist yet."""
    if not has_column(session, "certifications", "references_json"):
        return False
    session.execute(
        text("UPDATE certifications SET references_json = CAST(:payload AS jsonb) WHERE certification_id = :cid"),
        {"payload": payload_json, "cid": certification_id},
    )
    return True


def insert_major_category(session: Session, certification_id: int, title: str) -> int:
    result = session.execute(
        insert(major_categories).values(certification_id=certification_id, title=title)
    )
    return result.inserted_primary_key[0]


def insert_middle_category(session: Session, major_category_id: int, title: str) -> int:
    result = session.execute(
        insert(middle_categories).values(major_category_id=major_category_id, title=title)
    )
    return result.inserted_primary_key[0]


def insert_lesson(
    session: Session, middle_category_id: int, name: str, lesson_component_structure: Any = None
) -> int:
    """`lesson_component_structure` is a jsonb column, so this takes a
    JSON-able object (list/dict), not a serialized string."""
    result = session.execute(
        insert(lessons).values(
            middle_category_id=middle_category_id,
            name=name,
            lesson_component_structure=lesson_component_structure if lesson_component_structure is not None else [],
        )
    )
    return result.inserted_primary_key[0]


def get_assessment_attempt_with_recipient(session: Session, assessment_attempt_id: int) -> dict[str, Any] | None:
    """Fetches an attempt joined to its exam and the learner's user_id, the
    path notifications use to reach the learner who owns this attempt."""
    row = session.execute(
        select(
            assessment_attempts.c.assessment_attempt_id,
            assessment_attempts.c.exam_id,
            assessment_attempts.c.learner_id,
            assessment_attempts.c.attempt_number,
            assessment_attempts.c.status,
            assessment_attempts.c.percentage,
            assessment_attempts.c.passed,
            exams.c.title.label("exam_title"),
            exam_types.c.exam_type_text.label("exam_type"),
            learners.c.user_id,
        )
        .select_from(
            assessment_attempts.join(exams, exams.c.exam_id == assessment_attempts.c.exam_id).join(
                learners, learners.c.learner_id == assessment_attempts.c.learner_id
            ).outerjoin(exam_types, exam_types.c.exam_type_id == exams.c.exam_type_id)
        )
        .where(assessment_attempts.c.assessment_attempt_id == assessment_attempt_id)
    ).mappings().first()
    return dict(row) if row else None


def insert_notification(session: Session, user_id: int, title: str, body: str, href: str | None = None) -> None:
    session.execute(
        insert(notifications).values(
            user_id=user_id,
            title=title,
            body=body,
            href=href,
            created_at=datetime.now(timezone.utc),
        )
    )
    session.commit()



def list_certification_lessons(session: Session, certification_id: int) -> list[dict[str, Any]]:
    """All lessons under a certification, for resolving a question's
    `lesson_ref` name to a real lesson_id."""
    rows = session.execute(
        select(lessons.c.lesson_id, lessons.c.name, lessons.c.middle_category_id)
        .select_from(
            lessons.join(
                middle_categories,
                middle_categories.c.middle_category_id == lessons.c.middle_category_id,
            ).join(
                major_categories,
                major_categories.c.major_category_id == middle_categories.c.major_category_id,
            )
        )
        .where(major_categories.c.certification_id == certification_id)
    ).mappings().all()
    return [dict(row) for row in rows]


def list_certification_major_categories(
    session: Session, certification_id: int
) -> list[dict[str, Any]]:
    """All major categories under a certification, for resolving a generated
    major quiz's category *name* back to the FK the publish checklist reads."""
    rows = session.execute(
        select(
            major_categories.c.major_category_id,
            major_categories.c.title.label("name"),
        ).where(major_categories.c.certification_id == certification_id)
    ).mappings().all()
    return [dict(row) for row in rows]


def list_certification_middle_categories(
    session: Session, certification_id: int
) -> list[dict[str, Any]]:
    """All middle categories under a certification, with their parent major."""
    rows = session.execute(
        select(
            middle_categories.c.middle_category_id,
            middle_categories.c.title.label("name"),
            middle_categories.c.major_category_id,
        )
        .select_from(
            middle_categories.join(
                major_categories,
                major_categories.c.major_category_id == middle_categories.c.major_category_id,
            )
        )
        .where(major_categories.c.certification_id == certification_id)
    ).mappings().all()
    return [dict(row) for row in rows]


def list_certification_exams(session: Session, certification_id: int) -> list[dict[str, Any]]:
    """Every exam already stored under a certification.

    Read before persisting generated assessments, so writing a run's output
    twice -- a partial save after a failure, then the full save when the retry
    finishes -- adds the missing exams rather than a second copy of the ones
    already there.
    """
    rows = session.execute(
        select(exams.c.exam_id, exams.c.title, exams.c.target_scope)
        .where(exams.c.certification_id == certification_id)
    ).mappings().all()
    return [dict(row) for row in rows]


def list_certification_questions(session: Session, certification_id: int) -> list[dict[str, Any]]:
    """Id and text of every top-level question hanging off this
    certification's lessons.

    A question's identity is what it says (the bank has no exam row to key
    on), and a generated copy of one already stored is linked to the stored
    row rather than written again -- which is why the id comes along.
    """
    rows = session.execute(
        select(questions.c.question_id, questions.c.question_text)
        .select_from(
            questions.join(lessons, lessons.c.lesson_id == questions.c.lesson_id)
            .join(
                middle_categories,
                middle_categories.c.middle_category_id == lessons.c.middle_category_id,
            )
            .join(
                major_categories,
                major_categories.c.major_category_id == middle_categories.c.major_category_id,
            )
        )
        .where(major_categories.c.certification_id == certification_id)
        .where(questions.c.parent_question_id.is_(None))
    ).all()
    return [{"question_id": qid, "question_text": text or ""} for qid, text in rows]


def get_exam_type_id(session: Session, exam_type_text: str) -> int | None:
    return session.execute(
        select(exam_types.c.exam_type_id).where(exam_types.c.exam_type_text == exam_type_text)
    ).scalar_one_or_none()


_HAS_EXPLANATION_COLUMN: bool | None = None


def _questions_have_explanation(session: Session) -> bool:
    """Whether `questions.explanation` exists yet.

    The Java backend owns the schema and adds the column when it boots with the
    `Question.explanation` field. Until it has, writing the column would fail
    every insert -- so a run on an older database keeps working and simply
    stores no question-level explanation. Checked once per process.
    """
    global _HAS_EXPLANATION_COLUMN
    if _HAS_EXPLANATION_COLUMN is None:
        columns = {column["name"] for column in inspect(session.connection()).get_columns("questions")}
        _HAS_EXPLANATION_COLUMN = "explanation" in columns
        if not _HAS_EXPLANATION_COLUMN:
            logger.warning("questions.explanation is missing; question explanations are not stored "
                           "until the Java backend has been redeployed")
    return _HAS_EXPLANATION_COLUMN


def insert_question(
    session: Session,
    *,
    lesson_id: int,
    question_type: str,
    difficulty: str,
    question_text: str,
    parent_question_id: int | None = None,
    explanation: str | None = None,
    source: str = "AI_GENERATED",
    source_reference: str | None = None,
) -> int:
    """Writes one question row.

    `parent_question_id` makes this a sub-question of a critical-thinking
    item. The grader reads them back with
    `findByParentQuestion_QuestionIdOrderByQuestionIdAsc` and marks the set in
    one holistic call, so insertion order is the order the learner sees.
    """
    values = dict(
        lesson_id=lesson_id,
        question_type=question_type,
        difficulty_level=difficulty,
        question_text=question_text,
        parent_question_id=parent_question_id,
        created_at=datetime.now(timezone.utc),
    )
    if (explanation or "").strip() and _questions_have_explanation(session):
        values["explanation"] = explanation.strip()
    if source and has_column(session, "questions", "source"):
        values["source"] = source
        if source_reference:
            values["source_reference"] = source_reference[:500]
    result = session.execute(insert(questions).values(**values))
    return result.inserted_primary_key[0]


def insert_choice(
    session: Session, question_id: int, text: str, is_correct: bool, explanation: str | None = None
) -> None:
    session.execute(
        insert(choices).values(
            question_id=question_id,
            choice_text=text,
            is_correct=is_correct,
            explanation=explanation,
        )
    )


def insert_text_config(
    session: Session,
    question_id: int,
    correct_answer: str,
    checking_method: str,
    accepted_variations: str | None = None,
) -> None:
    session.execute(
        insert(text_question_configs).values(
            question_id=question_id,
            correct_answer=correct_answer,
            checking_method=checking_method,
            accepted_variations=accepted_variations,
        )
    )


def insert_programming_config(
    session: Session, question_id: int, starter_code: str | None, expected_output: str | None,
    language: str | None = None,
) -> None:
    values: dict[str, Any] = {
        "question_id": question_id,
        "starter_code": starter_code,
        "expected_output": expected_output,
    }
    if language:
        values["language"] = language
    session.execute(insert(programming_question_configs).values(**values))


def insert_diagram_config(
    session: Session,
    question_id: int,
    diagram_type: str,
    instructions: str | None,
    reference_diagram_xml: str | None = None,
) -> None:
    """Stores a diagram question's configuration, model answer included.

    `reference_diagram_xml` is what Java's grader compares a learner's drawing
    against. It used to be written empty here, with the generator never asked
    for a model answer -- so `diagramGradingRequest` found nothing to compare,
    produced no verdict, and every diagram item closed out at zero with "could
    not be marked automatically", whatever the learner drew. The generator is
    now required to supply it (see `question_schema.QuestionDraft`).

    Still defaults to empty rather than raising: a question authored before
    that rule, or one arriving from another path, should persist and be
    human-graded rather than fail the whole batch. The column is NOT NULL in
    Java's schema, so empty -- not None -- is the fallback.

    `reference_diagram_json` stays {}: nothing reads it. The learner's canvas
    emits mxGraph XML and the grader consumes mxGraph XML, so a second
    representation would be a copy to keep in step for no reader.
    """
    session.execute(
        insert(diagram_question_configs).values(
            question_id=question_id,
            diagram_type=diagram_type,
            instructions=instructions,
            reference_diagram_xml=(reference_diagram_xml or "").strip(),
            reference_diagram_json={},
        )
    )


def insert_exam(
    session: Session,
    *,
    certification_id: int,
    exam_type_id: int,
    title: str,
    total_questions: int,
    target_scope: str | None = None,
    lesson_id: int | None = None,
    middle_category_id: int | None = None,
    major_category_id: int | None = None,
    passing_score: float = 70.0,
    duration_minutes: int | None = None,
) -> int:
    result = session.execute(
        insert(exams).values(
            certification_id=certification_id,
            exam_type_id=exam_type_id,
            title=title,
            is_generated=False,
            status="DRAFT",
            total_questions=total_questions,
            passing_score=passing_score,
            duration_minutes=duration_minutes,
            target_scope=target_scope,
            lesson_id=lesson_id,
            middle_category_id=middle_category_id,
            major_category_id=major_category_id,
            updated_at=datetime.now(timezone.utc),
        )
    )
    return result.inserted_primary_key[0]


def insert_exam_question(
    session: Session, exam_id: int, question_id: int, display_order: int, points: float = 1.0
) -> None:
    session.execute(
        insert(exam_questions).values(
            exam_id=exam_id,
            question_id=question_id,
            display_order=display_order,
            points=points,
        )
    )


def update_certification_exam_structure(
    session: Session, certification_id: int, exam_structure: Any
) -> None:
    """Records the real exam's shape on the certification row.

    The curriculum planner researches this ({total_items, question_types,
    notes}) and the mock exam generator consumes it, but it used to live only
    in the LangGraph checkpoint -- so it was discarded when the run finished,
    leaving nothing to show an admin and nothing to regenerate a mock exam
    from without re-planning the whole curriculum.
    """
    session.execute(
        update(certifications)
        .where(certifications.c.certification_id == certification_id)
        .values(exam_structure=exam_structure)
    )
    if isinstance(exam_structure, dict):
        save_certification_exam_format(session, certification_id, exam_structure)


def _positive(value, cast=int):
    try:
        number = cast(value or 0)
    except (TypeError, ValueError):
        return None
    return number if number > 0 else None


def _types(value) -> str | None:
    if isinstance(value, (list, tuple)):
        value = ", ".join(str(t) for t in value if t)
    return (value or None) and str(value)[:200]


def save_certification_exam_format(
    session: Session, certification_id: int, structure: dict
) -> None:
    """Stores the real exam's format in `certification_exam_formats` and its
    parts in `certification_exam_sections`.

    The JSON on `certifications.exam_structure` is kept as well, but nothing can
    query or show a blob; these are the readable copy. A MANUAL row -- an
    admin's edit -- is only replaced by another MANUAL write. Sections are replaced
    only when the structure carries some, so a later write that knows the
    totals but not the parts does not erase parts recorded earlier.
    """
    values = {
        "total_items": _positive(structure.get("total_items")),
        "duration_minutes": _positive(structure.get("duration_minutes")),
        "passing_score": _positive(structure.get("passing_score"), float),
        "question_types": _types(structure.get("question_types")),
        "coverage": structure.get("coverage") or None,
        "notes": structure.get("notes") or None,
        "source": (structure.get("source") or None) and str(structure["source"])[:1000],
        "origin": structure.get("origin") or "PLANNER",
        "updated_at": datetime.now(timezone.utc).replace(tzinfo=None),
    }
    exists = session.execute(
        select(certification_exam_formats.c.origin)
        .where(certification_exam_formats.c.certification_id == certification_id)
    ).first()
    if exists and exists[0] == "MANUAL" and values["origin"] != "MANUAL":
        # An admin set this by hand in the assessments page; research does not override it.
        logger.info("Keeping the manually set exam format of certification %s", certification_id)
        return
    if exists:
        session.execute(
            update(certification_exam_formats)
            .where(certification_exam_formats.c.certification_id == certification_id)
            .values(**values)
        )
    else:
        session.execute(
            insert(certification_exam_formats).values(certification_id=certification_id, **values)
        )

    sections = [s for s in (structure.get("sections") or []) if isinstance(s, dict) and s.get("name")]
    if not sections:
        return
    session.execute(
        certification_exam_sections.delete()
        .where(certification_exam_sections.c.certification_id == certification_id)
    )
    for order, section in enumerate(sections, start=1):
        session.execute(
            insert(certification_exam_sections).values(
                certification_id=certification_id,
                display_order=order,
                name=str(section["name"])[:200],
                total_items=_positive(section.get("total_items")),
                duration_minutes=_positive(section.get("duration_minutes")),
                question_types=_types(section.get("question_types")),
                notes=section.get("notes") or None,
            )
        )


def upsert_middle_reflection(session: Session, middle_category_id: int, reflection: dict[str, Any]) -> None:
    """Stores a topic's generated reflection; an existing one (possibly edited,
    possibly already answered) is kept."""
    exists = session.execute(
        select(middle_reflections.c.reflection_id)
        .where(middle_reflections.c.middle_category_id == middle_category_id)
    ).first()
    if exists:
        return
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    session.execute(
        insert(middle_reflections).values(
            middle_category_id=middle_category_id,
            title=(reflection.get("title") or "Reflection")[:255],
            scenario=reflection.get("scenario") or "",
            prompt=reflection.get("prompt") or "",
            parts=reflection.get("parts") or [],
            rubric=reflection.get("rubric") or [],
            pass_percent=80,
            created_at=now,
            updated_at=now,
        )
    )


def update_lesson_content(session: Session, lesson_id: int, blocks: Any) -> None:
    """Writes a generated lesson's display blocks into the jsonb column the
    lesson editor and learner view render from."""
    values: dict[str, Any] = {"lesson_component_structure": blocks}
    if has_column(session, "lessons", "content_source"):
        values["content_source"] = "AI_GENERATED"
    session.execute(update(lessons).where(lessons.c.lesson_id == lesson_id).values(**values))


def list_certification_questions_for_audit(
    session: Session, certification_id: int
) -> list[dict[str, Any]]:
    """Every stored top-level question of the certification with what the
    duplicate audit needs: its lesson, its type and its correct answer.

    The answer is a choice's text for MCQ, the model answer for a typed item,
    and absent for open (rubric, coded, drawn) items -- for those the stem
    alone has to carry the comparison.
    """
    rows = session.execute(
        select(
            questions.c.question_id,
            questions.c.question_text,
            questions.c.question_type,
            questions.c.lesson_id,
            lessons.c.name.label("lesson_name"),
        )
        .select_from(
            questions.join(lessons, lessons.c.lesson_id == questions.c.lesson_id)
            .join(
                middle_categories,
                middle_categories.c.middle_category_id == lessons.c.middle_category_id,
            )
            .join(
                major_categories,
                major_categories.c.major_category_id == middle_categories.c.major_category_id,
            )
        )
        .where(major_categories.c.certification_id == certification_id)
        .where(questions.c.parent_question_id.is_(None))
    ).all()
    if not rows:
        return []
    ids = [row.question_id for row in rows]
    answers: dict[int, str] = {}
    for qid, choice_text in session.execute(
        select(choices.c.question_id, choices.c.choice_text)
        .where(choices.c.question_id.in_(ids))
        .where(choices.c.is_correct.is_(True))
    ).all():
        answers.setdefault(qid, choice_text or "")
    for qid, answer in session.execute(
        select(text_question_configs.c.question_id, text_question_configs.c.correct_answer)
        .where(text_question_configs.c.question_id.in_(ids))
    ).all():
        answers.setdefault(qid, answer or "")
    return [
        {
            "question_id": row.question_id,
            "question_text": row.question_text or "",
            "question_type": row.question_type,
            "lesson_id": row.lesson_id,
            "lesson_name": row.lesson_name or "",
            "answer": answers.get(row.question_id),
        }
        for row in rows
    ]


def delete_question_if_unused(session: Session, question_id: int) -> bool:
    """Removes a stored question the audit found to be a duplicate, with its
    choices, configs and exam links -- unless a learner has met it.

    A question that appears on any attempt is evidence: results pages,
    mastery and the adaptive engine's no-repeat tiers all refer to it by id,
    so it is left in place and reported instead. Everything runs inside a
    savepoint so a constraint this module does not know about (a table added
    on the Java side) rolls back this one question and not the run's whole
    persist.
    """
    referenced = session.execute(
        text(
            "SELECT 1 FROM assessment_attempt_questions "
            "WHERE source_question_id = :id LIMIT 1"
        ),
        {"id": question_id},
    ).first()
    if referenced:
        return False
    try:
        with session.begin_nested():
            session.execute(
                text("DELETE FROM exam_questions WHERE question_id = :id"), {"id": question_id}
            )
            session.execute(
                text("DELETE FROM choices WHERE question_id = :id"), {"id": question_id}
            )
            session.execute(
                text("DELETE FROM text_question_configs WHERE question_id = :id"),
                {"id": question_id},
            )
            session.execute(
                text("DELETE FROM programming_question_configs WHERE question_id = :id"),
                {"id": question_id},
            )
            session.execute(
                text("DELETE FROM diagram_question_configs WHERE question_id = :id"),
                {"id": question_id},
            )
            session.execute(
                text("DELETE FROM question_rubric_criteria WHERE question_id = :id"),
                {"id": question_id},
            )
            for child in session.execute(
                select(questions.c.question_id).where(questions.c.parent_question_id == question_id)
            ).scalars():
                session.execute(
                    text("DELETE FROM choices WHERE question_id = :id"), {"id": child}
                )
                session.execute(
                    text("DELETE FROM text_question_configs WHERE question_id = :id"),
                    {"id": child},
                )
                session.execute(
                    text("DELETE FROM question_rubric_criteria WHERE question_id = :id"),
                    {"id": child},
                )
                session.execute(
                    text("DELETE FROM questions WHERE question_id = :id"), {"id": child}
                )
            session.execute(
                text("DELETE FROM questions WHERE question_id = :id"), {"id": question_id}
            )
        return True
    except Exception:
        logger.warning(
            "Could not delete duplicate question %s; leaving it stored", question_id, exc_info=True
        )
        return False


def retire_certification_exam(
    session: Session, certification_id: int, scope: str, title: str, new_question_texts: list[str]
) -> str:
    """Makes way for a rebuilt certification-wide exam (the diagnostic or the
    mock of an append run): the current one is archived -- off the learner
    side, its attempts kept -- and retitled so the new one can take its name.

    Returns "same" when the current exam already holds the new questions (this
    run stored it on an earlier, partial save): it is then kept and nothing is
    written again. Otherwise "retired" (or "none" when there was no exam).
    """
    import re as _re

    def key(value):
        return _re.sub(r"[^0-9a-z]+", "", (value or "").split("Source:")[0].lower())[:200]

    current = session.execute(
        select(exams.c.exam_id, exams.c.title)
        .where(exams.c.certification_id == certification_id)
        .where((exams.c.target_scope == scope) | (exams.c.title == title))
        .where((exams.c.status.is_(None)) | (exams.c.status != "ARCHIVED"))
    ).mappings().all()
    if not current:
        return "none"

    wanted = {key(text) for text in new_question_texts if key(text)}
    outcome = "none"
    for row in current:
        stored = {
            key(value)
            for (value,) in session.execute(
                select(questions.c.question_text)
                .select_from(exam_questions.join(questions, questions.c.question_id == exam_questions.c.question_id))
                .where(exam_questions.c.exam_id == row["exam_id"])
            ).all()
        }
        if wanted and stored and len(wanted & stored) >= 0.8 * len(wanted):
            return "same"
        session.execute(
            update(exams)
            .where(exams.c.exam_id == row["exam_id"])
            .values(
                status="ARCHIVED",
                title=f"{row['title']} (replaced)"[:150],
                updated_at=func.now(),
            )
        )
        outcome = "retired"
    return outcome
