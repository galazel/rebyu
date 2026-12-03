"""compile_references / finalize_references: where a certification's content comes from.

Panel remark 2C asks the system to document the source, acquisition method,
authenticity and usage permission of three things: the certification's
review materials, its examination questions, and the reference documents in
its question bank and RAG knowledge base. This step compiles all three into
one reference list and stores it on the certification, where the
certification page shows it.

It runs twice in a generation run:

* `compile_references`, right after the uploaded documents are indexed, so
  the reference documents are listed as soon as they are in use;
* `finalize_references`, at the end, once the lessons and questions exist.

Each run lists the whole certification, not only what the run added, so a
"generate more" append keeps the earlier sources. A certification built
without any document is recorded too: the page then says its content came
from the administrator's instructions and the model's general knowledge,
rather than showing an empty list.
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import re
from collections import Counter, defaultdict
from datetime import date, datetime, timezone
from typing import Any, Iterable
from urllib.parse import urlparse

from app.db.session import SessionLocal
from app.repositories import java_backend as repo

from .state import CertificationState

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------- documents

def _title(filename: str) -> str:
    base = os.path.splitext(filename or "document")[0]
    return " ".join(base.replace("_", " ").split()) or "Untitled document"


def _iso(value: Any) -> str | None:
    if isinstance(value, (date, datetime)):
        return value.isoformat()
    return str(value) if value else None


def _year(value: Any) -> str:
    return str(value.year) if isinstance(value, (date, datetime)) else "n.d."


def citation(entry: dict[str, Any], when: Any = None) -> str:
    """An APA-style reference line: Publisher. (Year). Title. URL"""
    author = entry.get("publisher") or (
        "REBYU team" if entry.get("source_type") == "AUTHORED" else "Publisher not recorded"
    )
    line = f"{author.rstrip('.')}. ({_year(when)}). {entry['title']}."
    if entry.get("source_url"):
        line += f" {entry['source_url']}"
    return line


def reference_entry(doc: dict[str, Any]) -> dict[str, Any]:
    """One stored reference document as a reference-list entry."""
    entry = {
        "knowledge_document_id": doc.get("knowledge_document_id"),
        "title": _title(doc.get("original_filename") or ""),
        "filename": doc.get("original_filename"),
        "used_for": "Lessons, questions and exams" if doc.get("use_case") == "LESSON" else "Question bank",
        "source_type": doc.get("source_type"),
        "publisher": doc.get("publisher"),
        "source_url": doc.get("source_url"),
        "acquisition_method": doc.get("acquisition_method"),
        "obtained_on": _iso(doc.get("obtained_on")),
        "authenticity": doc.get("authenticity"),
        "usage_permission": doc.get("usage_permission"),
        "permission_note": doc.get("permission_note"),
        "sha256": doc.get("sha256"),
        "uploaded_at": _iso(doc.get("uploaded_at")),
        "provenance_recorded": bool(doc.get("usage_permission")),
    }
    entry["citation"] = citation(entry, doc.get("obtained_on") or doc.get("uploaded_at"))
    return entry


# ---------------------------------------------------------------- review materials

_FIGURE_PREFIX = "ai-documents/visuals/"
_DRAWN_PREFIXES = ("lesson-figures/", "/lesson-media/")  # pipeline-drawn, team-drawn

# The four facts remark 2C asks for, per kind of material.
_MEDIA_KINDS = {
    "document_figure": {
        "label": "Figures taken from the reference documents",
        "source": "The uploaded reference documents listed below",
        "acquisition": "Cut from the document's pages when it was uploaded",
        "authenticity": "An exact image of the original page",
        "permission": "Same as the document it was taken from",
    },
    "drawn": {
        "label": "Figures drawn by REBYU",
        "source": "Drawn by the REBYU team, or by the generation pipeline from the lesson's own text",
        "acquisition": "Drawn for REBYU",
        "authenticity": "Reviewed with the lesson",
        "permission": "Own work",
    },
    "wikimedia": {
        "label": "Images from Wikimedia Commons",
        "source": "Wikimedia Commons / Wikipedia",
        "acquisition": "Fetched from Wikimedia, which REBYU identifies itself to",
        "authenticity": "Stored only after the address returned a real image",
        "permission": "Free licence (CC BY, CC BY-SA or public domain); credit the author",
    },
    "web": {
        "label": "Images found by web search",
        "source": "The website named on each image",
        "acquisition": "Web image search (Serper, Bing or DuckDuckGo)",
        "authenticity": "Stored only after the address returned a real image",
        "permission": "Not verified; replace or clear before commercial use",
    },
    "video": {
        "label": "Embedded videos",
        "source": "The YouTube channel named on each video",
        "acquisition": "Embedded from YouTube, not copied",
        "authenticity": "Played from the channel's own upload",
        "permission": "YouTube's embedding terms",
    },
    "uploaded": {
        "label": "Images uploaded by an administrator",
        "source": "Uploaded in the lesson editor",
        "acquisition": "Uploaded by hand",
        "authenticity": "Not recorded",
        "permission": "Not recorded",
    },
}

_LESSON_TEXT = {
    "AI_GENERATED": {
        "label": "Written by the generation pipeline",
        "source": "The reference documents listed below (retrieved passages), or the "
                  "administrator's instructions when none were uploaded",
        "acquisition": "Generated by the AI model, then reviewed by an administrator",
        "authenticity": "Each lesson passed the pipeline's validation and an administrator's review",
        "permission": "Derived from the cleared reference documents",
    },
    "AUTHORED": {
        "label": "Written by a person in the lesson editor",
        "source": "The REBYU team or the institution",
        "acquisition": "Written by hand",
        "authenticity": "Written by the author",
        "permission": "Own work",
    },
    None: {
        "label": "Origin not recorded",
        "source": "Created before lesson origins were recorded",
        "acquisition": "Not recorded",
        "authenticity": "Not recorded",
        "permission": "Not recorded",
    },
}


def _blocks(structure: Any) -> list[dict]:
    """Every block of a lesson. Lessons store sections whose `content` holds the
    blocks (and blocks may nest further), so the whole tree is walked."""
    if isinstance(structure, str):
        try:
            structure = json.loads(structure)
        except ValueError:
            return []
    found: list[dict] = []
    stack = [structure]
    while stack:
        node = stack.pop()
        if isinstance(node, list):
            stack.extend(reversed(node))
        elif isinstance(node, dict):
            if isinstance(node.get("data"), dict):
                found.append(node)
            stack.extend(value for value in node.values() if isinstance(value, (list, dict)))
    return found


def _media_of(block: dict) -> Iterable[tuple[str, str, str]]:
    """(key, source address, source name) for each picture or video the block shows."""
    data = block["data"]
    for key_field, url_field, name_field in (
        ("imageKey", "imageSourceUrl", "imageSourceName"),
        ("videoKey", "videoSourceUrl", "videoSourceName"),
    ):
        key = data.get(key_field)
        if isinstance(key, str) and key.strip():
            yield key.strip(), str(data.get(url_field) or ""), str(data.get(name_field) or "")
    for item in data.get("images") or []:
        if isinstance(item, dict) and isinstance(item.get("imageKey"), str) and item["imageKey"].strip():
            yield item["imageKey"].strip(), str(item.get("imageSourceUrl") or ""), str(item.get("imageSourceName") or "")


def classify_media(key: str, source_url: str, source_name: str) -> str:
    host = (urlparse(source_url or key).netloc or "").lower()
    if "youtube.com" in host or "youtu.be" in host:
        return "video"
    if key.startswith(_FIGURE_PREFIX):
        return "document_figure"
    if key.startswith(_DRAWN_PREFIXES):
        return "drawn"
    if source_name == "Wikimedia Commons" or "wikimedia.org" in host or "wikipedia.org" in host:
        return "wikimedia"
    if source_url or key.startswith("http"):
        return "web"
    return "uploaded"


def review_materials(lessons: list[dict[str, Any]]) -> dict[str, Any]:
    text_counts = Counter(lesson.get("content_source") or None for lesson in lessons)
    media_counts: Counter = Counter()
    credits: dict[str, dict[tuple[str, str], dict]] = defaultdict(dict)

    for lesson in lessons:
        for block in _blocks(lesson.get("lesson_component_structure")):
            for key, url, name in _media_of(block):
                kind = classify_media(key, url, name)
                media_counts[kind] += 1
                if kind in ("wikimedia", "web", "video", "document_figure"):
                    label = name or (urlparse(url).netloc.removeprefix("www.") if url else "")
                    item = credits[kind].setdefault((label, url), {
                        "name": label or "Unnamed source", "url": url or None, "count": 0, "lessons": [],
                    })
                    item["count"] += 1
                    if lesson.get("name") and lesson["name"] not in item["lessons"] and len(item["lessons"]) < 5:
                        item["lessons"].append(lesson["name"])

    lesson_text = [
        {"origin": origin or "NOT_RECORDED", "count": count, **_LESSON_TEXT.get(origin, _LESSON_TEXT[None])}
        for origin, count in text_counts.most_common()
    ]
    media = [
        {"origin": kind, "count": count, **_MEDIA_KINDS[kind],
         "sources": sorted(credits.get(kind, {}).values(), key=lambda c: -c["count"])[:100]}
        for kind, count in media_counts.most_common()
    ]
    return {"lessons_total": len(lessons), "lesson_text": lesson_text, "media": media}


# ---------------------------------------------------------------- examination questions

# ITPEC/IPA's required citation, which every imported past-paper stem carries.
_CITATION = re.compile(r"Source:\s*\((\d{4}[A-Z]?), (IP|FE)(?:, (Subject-[AB]))?, Q\d+\)")

_QUESTION_KINDS = {
    "OFFICIAL_PAST_PAPER": {
        "label": "Official past examination questions",
        "source": "Published past papers of the issuing exam body (ITPEC / IPA), cited on every question",
        "acquisition": "Imported from the official PDF with REBYU's past-paper importer",
        "authenticity": "Text read from the official paper; the answer is taken from the official answer key",
        "permission": "The publisher's terms, which require the source line each question carries",
    },
    "AI_GENERATED": {
        "label": "Questions generated by the AI pipeline",
        "source": "The reference documents listed below",
        "acquisition": "Generated by the AI model from retrieved passages",
        "authenticity": "Checked by the pipeline's answer audit and duplicate check, then reviewed by an administrator",
        "permission": "Derived from the cleared reference documents",
    },
    "AUTHORED": {
        "label": "Questions written by a person",
        "source": "The REBYU team or the institution",
        "acquisition": "Written in the question builder",
        "authenticity": "Written by the author",
        "permission": "Own work",
    },
    "IMPORTED_DOCUMENT": {
        "label": "Questions imported from an uploaded paper",
        "source": "The paper named on each question",
        "acquisition": "Imported from an uploaded PDF",
        "authenticity": "Answers confirmed by the administrator during import",
        "permission": "Same as the paper it was imported from",
    },
    "NOT_RECORDED": {
        "label": "Origin not recorded",
        "source": "Created before question origins were recorded",
        "acquisition": "Not recorded",
        "authenticity": "Not recorded",
        "permission": "Not recorded",
    },
}

_SEASONS = {"S": "Spring", "A": "Autumn", "O": "October", "N": "November"}


def _session_label(year: str, exam: str, subject: str | None) -> str:
    season = _SEASONS.get(year[-1], "") if year[-1].isalpha() else ""
    number = year[:4]
    name = "IT Passport" if exam == "IP" else "Fundamental IT Engineer"
    return " ".join(part for part in (f"ITPEC {name}", number, season, subject or "") if part)


def question_origin(question: dict[str, Any]) -> tuple[str, str | None]:
    source = question.get("source")
    text = question.get("question_text") or ""
    match = _CITATION.search(question.get("source_reference") or "") or _CITATION.search(text)
    if match and source in (None, "OFFICIAL_PAST_PAPER", "IMPORTED_DOCUMENT"):
        return "OFFICIAL_PAST_PAPER", _session_label(*match.groups())
    return (source if source in _QUESTION_KINDS else "NOT_RECORDED"), None


def examination_questions(questions: list[dict[str, Any]]) -> dict[str, Any]:
    counts: Counter = Counter()
    sessions: Counter = Counter()
    for question in questions:
        origin, session = question_origin(question)
        counts[origin] += 1
        if session:
            sessions[session] += 1
    groups = []
    for origin, count in counts.most_common():
        group = {"origin": origin, "count": count, **_QUESTION_KINDS[origin]}
        if origin == "OFFICIAL_PAST_PAPER":
            group["sessions"] = [{"session": s, "count": c} for s, c in sorted(sessions.items())]
        groups.append(group)
    return {"total": len(questions), "groups": groups}


# ---------------------------------------------------------------- the list

def open_items(documents: list[dict], materials: dict, questions: dict) -> list[str]:
    """What still has to be documented or cleared, in plain words."""
    items = []
    missing = [d["title"] for d in documents if not d["provenance_recorded"]]
    if missing:
        items.append(f"Record where {len(missing)} reference document(s) came from and whether REBYU may "
                     f"use them: {', '.join(missing[:5])}{'...' if len(missing) > 5 else ''}.")
    blocked = [d["title"] for d in documents if d.get("usage_permission") == "NOT_CLEARED"]
    if blocked:
        items.append(f"{len(blocked)} document(s) are not cleared and are excluded from generation: "
                     f"{', '.join(blocked[:5])}.")
    unverified = [d["title"] for d in documents if d.get("authenticity") == "UNVERIFIED"]
    if unverified:
        items.append(f"{len(unverified)} document(s) have not been checked against an official copy.")
    for media in materials["media"]:
        if media["origin"] == "web":
            items.append(f"{media['count']} lesson image(s) came from web search without a verified "
                         "licence; replace them or record their permission.")
        if media["origin"] == "wikimedia":
            items.append(f"{media['count']} Wikimedia image(s) need their author and licence credited.")
    for group in questions["groups"]:
        if group["origin"] == "NOT_RECORDED":
            items.append(f"{group['count']} question(s) have no recorded origin.")
    for text in materials["lesson_text"]:
        if text["origin"] == "NOT_RECORDED":
            items.append(f"{text['count']} lesson(s) have no recorded origin.")
    return items


def build_references(
    documents: list[dict[str, Any]],
    lessons: list[dict[str, Any]],
    questions: list[dict[str, Any]],
    *,
    stage: str,
) -> dict[str, Any]:
    entries = [reference_entry(doc) for doc in documents]
    materials = review_materials(lessons)
    exam = examination_questions(questions)
    return {
        "compiled_at": datetime.now(timezone.utc).isoformat(),
        "compiled_by": stage,
        "generated_from": "documents" if entries else "instructions",
        "note": None if entries else (
            "No reference documents were uploaded for this certification. Its generated content "
            "came from the administrator's instructions and the AI model's general knowledge, and "
            "should be checked against an official source."
        ),
        "reference_documents": entries,
        "review_materials": materials,
        "examination_questions": exam,
        "open_items": open_items(entries, materials, exam),
    }


def compile_for_certification(certification_id: int, stage: str = "manual") -> dict[str, Any] | None:
    """Compiles and stores the reference list; returns it (None if it could not be stored)."""
    with SessionLocal() as session:
        payload = build_references(
            repo.list_reference_documents(session, certification_id),
            repo.list_lessons_for_references(session, certification_id),
            repo.list_questions_for_references(session, certification_id),
            stage=stage,
        )
        saved = repo.save_certification_references(session, certification_id, json.dumps(payload, default=str))
        session.commit()
    if not saved:
        logger.warning("certifications.references_json is missing; reference list not stored")
        return None
    return payload


async def compile_references_node(state: CertificationState):
    """Lists where the certification's content comes from and stores it on the certification.

    Never fails the run: a missing reference list is logged and the
    certification is still built.
    """
    certification_id = state.get("certification_id")
    if certification_id:
        try:
            payload = await asyncio.to_thread(compile_for_certification, int(certification_id), "pipeline")
            if payload:
                logger.info("References for certification %s: %d document(s), %d lesson(s), %d question(s)",
                            certification_id, len(payload["reference_documents"]),
                            payload["review_materials"]["lessons_total"],
                            payload["examination_questions"]["total"])
        except Exception:
            logger.exception("Could not compile the reference list for certification %s", certification_id)
    return {"status": state.get("status")}
