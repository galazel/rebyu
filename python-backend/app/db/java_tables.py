"""SQLAlchemy Core reflections of tables owned by the Java (Spring Boot)
backend, for the Phase 6 RabbitMQ consumers to read/write directly.

These are deliberately Core `Table` objects on their own `MetaData` --not
mapped classes on `app.db.base.Base`-- so Alembic never tries to manage or
autogenerate migrations against tables Java's Hibernate `ddl-auto=update`
already owns. Column sets are intentionally partial: only what the Phase 6
consumers actually read or write, mirrored from the corresponding Java
`@Entity` classes. Schema is pinned to `public` explicitly (rather than
relying on this service's `search_path`) since these tables never exist in
the `bkt` schema and consumers may run write statements where ambiguity
would be a real bug, not just a lookup convenience.
"""

from __future__ import annotations

from sqlalchemy import (
    BigInteger,
    Boolean,
    Column,
    DateTime,
    Integer,
    MetaData,
    Numeric,
    SmallInteger,
    String,
    Table,
    Text,
)
from sqlalchemy.dialects.postgresql import JSONB

java_metadata = MetaData(schema="public")

certifications = Table(
    "certifications",
    java_metadata,
    Column("certification_id", BigInteger, primary_key=True),
    Column("title", String(150)),
    Column("description", Text),
    Column("department", String),
    Column("status", SmallInteger),
    Column("date_created", DateTime),
    Column("date_updated", DateTime),
    Column("exam_structure", JSONB),
)

certification_exam_formats = Table(
    "certification_exam_formats",
    java_metadata,
    Column("certification_id", BigInteger, primary_key=True),
    Column("total_items", Integer),
    Column("duration_minutes", Integer),
    Column("passing_score", Numeric(5, 2)),
    Column("question_types", String(200)),
    Column("coverage", Text),
    Column("notes", Text),
    Column("source", String(1000)),
    Column("origin", String(20)),
    Column("updated_at", DateTime),
)

certification_exam_sections = Table(
    "certification_exam_sections",
    java_metadata,
    Column("exam_section_id", BigInteger, primary_key=True),
    Column("certification_id", BigInteger, nullable=False),
    Column("display_order", Integer, nullable=False),
    Column("name", String(200), nullable=False),
    Column("total_items", Integer),
    Column("duration_minutes", Integer),
    Column("question_types", String(200)),
    Column("notes", Text),
)

generation_requests = Table(
    "generation_requests",
    java_metadata,
    Column("generation_request_id", BigInteger, primary_key=True),
    Column("certification_id", BigInteger, nullable=False),
    Column("request_type", String(20), nullable=False),
    Column("params_json", Text),
    Column("status", String(20), nullable=False),
    Column("error_message", Text),
    Column("triggered_by_user_id", BigInteger),
    Column("created_at", DateTime, nullable=False),
    Column("updated_at", DateTime),
    Column("completed_at", DateTime),
)

knowledge_documents = Table(
    "knowledge_documents",
    java_metadata,
    Column("knowledge_document_id", BigInteger, primary_key=True),
    Column("filename", String, nullable=False),
    Column("original_filename", String, nullable=False),
    Column("content_type", String, nullable=False),
    Column("file_size", BigInteger),
    Column("s3_key", String),
    Column("status", String, nullable=False),
    Column("certification_id", BigInteger),
    Column("use_case", String, nullable=False),
)

major_categories = Table(
    "major_categories",
    java_metadata,
    Column("major_category_id", BigInteger, primary_key=True),
    Column("certification_id", BigInteger, nullable=False),
    Column("title", String(150), nullable=False),
    Column("owner_group_id", BigInteger),
)

middle_categories = Table(
    "middle_categories",
    java_metadata,
    Column("middle_category_id", BigInteger, primary_key=True),
    Column("major_category_id", BigInteger, nullable=False),
    Column("title", String(150), nullable=False),
)

middle_reflections = Table(
    "middle_reflections",
    java_metadata,
    Column("reflection_id", BigInteger, primary_key=True, autoincrement=True),
    Column("middle_category_id", BigInteger, nullable=False, unique=True),
    Column("title", String(255), nullable=False),
    Column("scenario", Text, nullable=False),
    Column("prompt", Text, nullable=False),
    Column("parts", JSONB, nullable=False),
    Column("rubric", JSONB, nullable=False),
    Column("pass_percent", Integer, nullable=False),
    Column("created_at", DateTime, nullable=False),
    Column("updated_at", DateTime, nullable=False),
)

lessons = Table(
    "lessons",
    java_metadata,
    Column("lesson_id", BigInteger, primary_key=True),
    Column("middle_category_id", BigInteger, nullable=False),
    Column("name", String(150), nullable=False),
    Column("lesson_component_structure", JSONB, nullable=False),
    Column("content_source", String(30)),
)

users = Table(
    "users",
    java_metadata,
    Column("user_id", BigInteger, primary_key=True),
    Column("email", String(254), nullable=False),
)

learners = Table(
    "learners",
    java_metadata,
    Column("learner_id", BigInteger, primary_key=True),
    Column("user_id", BigInteger, nullable=False),
    Column("username", String(50), nullable=False),
    Column("first_name", String(50), nullable=False),
    Column("last_name", String(50), nullable=False),
)

exam_types = Table(
    "exam_types",
    java_metadata,
    Column("exam_type_id", BigInteger, primary_key=True),
    Column("exam_type_text", String(50), nullable=False),
)

exams = Table(
    "exams",
    java_metadata,
    Column("exam_id", BigInteger, primary_key=True),
    Column("certification_id", BigInteger, nullable=False),
    Column("exam_type_id", BigInteger, nullable=False),
    Column("title", String(150), nullable=False),
    Column("is_generated", Boolean, nullable=False),
    Column("duration_minutes", Integer),
    Column("total_questions", Integer, nullable=False),
    Column("passing_score", Numeric(5, 2), nullable=False),
    Column("status", String(20)),
    Column("description", Text),
    Column("instructions", Text),
    Column("lesson_id", BigInteger),
    Column("middle_category_id", BigInteger),
    Column("major_category_id", BigInteger),
    Column("target_scope", String(20)),
    Column("updated_at", DateTime),
)

questions = Table(
    "questions",
    java_metadata,
    Column("question_id", BigInteger, primary_key=True),
    Column("question_type", String(30), nullable=False),
    Column("difficulty_level", String(10), nullable=False),
    Column("question_text", Text, nullable=False),
    Column("lesson_id", BigInteger, nullable=False),
    Column("parent_question_id", BigInteger),
    Column("created_at", DateTime),
    Column("explanation", Text),
    # Provenance; written only once the Java backend has added the columns.
    Column("source", String(30)),
    Column("source_reference", String(500)),
)

choices = Table(
    "choices",
    java_metadata,
    Column("choice_id", BigInteger, primary_key=True),
    Column("question_id", BigInteger, nullable=False),
    Column("choice_text", Text, nullable=False),
    Column("is_correct", Boolean, nullable=False),
    Column("explanation", Text),
)

text_question_configs = Table(
    "text_question_configs",
    java_metadata,
    Column("text_question_config_id", BigInteger, primary_key=True),
    Column("question_id", BigInteger, nullable=False),
    Column("correct_answer", Text, nullable=False),
    Column("checking_method", String(30), nullable=False),
    Column("accepted_variations", Text),
)

programming_question_configs = Table(
    "programming_question_configs",
    java_metadata,
    Column("programming_question_config_id", BigInteger, primary_key=True),
    Column("question_id", BigInteger, nullable=False),
    Column("starter_code", Text),
    Column("language", Text),
    # What a correct program prints; it replaced the per-question test cases.
    Column("expected_output", Text),
)

diagram_question_configs = Table(
    "diagram_question_configs",
    java_metadata,
    Column("diagram_question_config_id", BigInteger, primary_key=True),
    Column("question_id", BigInteger, nullable=False),
    Column("diagram_type", String(30), nullable=False),
    Column("instructions", Text),
    Column("reference_diagram_xml", Text, nullable=False),
    Column("reference_diagram_json", JSONB, nullable=False),
)

exam_questions = Table(
    "exam_questions",
    java_metadata,
    Column("exam_question_id", BigInteger, primary_key=True),
    Column("exam_id", BigInteger, nullable=False),
    Column("question_id", BigInteger, nullable=False),
    Column("display_order", Integer, nullable=False),
    # Added by Java migration V10.  The generation service writes a score for
    # each generated exam question, so this mirror must include the column.
    Column("points", Numeric(5, 2)),
)

assessment_attempts = Table(
    "assessment_attempts",
    java_metadata,
    Column("assessment_attempt_id", BigInteger, primary_key=True),
    Column("exam_id", BigInteger, nullable=False),
    Column("learner_id", BigInteger, nullable=False),
    Column("attempt_number", Integer, nullable=False),
    Column("status", String(20), nullable=False),
    Column("percentage", Numeric(5, 2)),
    Column("passed", Boolean),
    Column("item_count", Integer),
    Column("answered_count", Integer),
    Column("correct_count", Integer),
)

notifications = Table(
    "notifications",
    java_metadata,
    Column("notification_id", BigInteger, primary_key=True),
    Column("user_id", BigInteger, nullable=False),
    Column("title", String(180), nullable=False),
    Column("body", Text, nullable=False),
    Column("href", String(240)),
    Column("created_at", DateTime(timezone=True), nullable=False),
    Column("read_at", DateTime(timezone=True)),
)
