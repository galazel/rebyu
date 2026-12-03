"""Filling in the image and video URLs a generated lesson asks for.

The lesson agent used to hold `search_educational_image` and
`search_youtube_videos` and was expected to call them, then paste the returned
URL into the block it was writing. It could not do it. Every attempt produced
blocks that were correct right up to the media key, then inlined the call as
the value::

    {"type": "image", "data": {"imageKey": "<function=search_educational_image{...

which the provider rejects outright. The pattern is the same one that took the
eighteen lesson-builder tools out of that agent: a tool whose *result* has to
appear inside the structured answer invites the model to write the call where
the result belongs.

So the model no longer searches. It states what the picture should be --
`imageQuery` / `videoQuery`, which it can write as ordinary JSON -- and the
search happens here afterwards, where it is deterministic, cached per lesson,
and cannot fail the generation.

Images are looked for in order, and the first that fits is used:

  1. Serper image search -- the best-ranked candidate that is about the request
     (shares at least half its key terms), is big enough, and actually loads.
  2. Bing, then DuckDuckGo, image search with the same checks -- keyless, so
     images keep coming when Serper has no key or no credit left. Stock-photo
     libraries (watermarked previews) are never used.
  3. Wikipedia and Wikimedia Commons (see `wikimedia_images`).
  4. A figure drawn from the lesson's own words and stored (see
     `lesson_figures`), so a lesson that asked for a picture always gets one.
"""

from __future__ import annotations

import logging
import re
from concurrent.futures import ThreadPoolExecutor, as_completed
from typing import Any
from urllib.parse import urlparse

import httpx

from app.domain.lesson_figures import draw_and_store_figure
from app.domain.wikimedia_images import find_image as find_wikimedia_image
from app.tools.certification.web_search import (
    bing_image_search, duckduckgo_image_search, serper_image_search, youtube_search,
)

logger = logging.getLogger(__name__)

_IMAGE_CANDIDATES = 5

_DIAGRAM_HINTS = {"diagram", "chart", "graph", "architecture", "illustration", "infographic", "schematic"}

_LOW_SIGNAL_DOMAINS = {
    "pinterest.com", "pinimg.com", "tumblr.com", "imgur.com",
    "facebook.com", "instagram.com", "twitter.com", "x.com", "reddit.com",
}

# Stock-photo libraries serve watermarked previews: never used, whatever their rank.
_WATERMARKED_DOMAINS = (
    "ftcdn.net", "stock.adobe.com", "shutterstock.com", "alamy.com", "dreamstime.com",
    "istockphoto.com", "gettyimages.com", "depositphotos.com", "123rf.com", "canstockphoto.com",
    "bigstockphoto.com", "stockfresh.com", "pond5.com", "agefotostock.com", "vectorstock.com",
    "colourbox.com", "megapixl.com", "featurepics.com", "stocksy.com", "photodune.net", "vecteezy.com",
)

_STOPWORDS = {"the", "a", "an", "of", "for", "and", "or", "to", "in", "on", "with", "vs"}

_IMAGE_CHECK_HEADERS = {
    "User-Agent": ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                   "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"),
    "Accept": "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
}
_MIN_IMAGE_BYTES = 3000


def _keywords(text: str) -> set[str]:
    return {w for w in re.findall(r"[a-z0-9]+", text.lower()) if len(w) > 2 and w not in _STOPWORDS}


def _domain(url: str) -> str:
    try:
        return urlparse(url).netloc.removeprefix("www.")
    except Exception:
        return ""


def _search_terms(query: str) -> str:
    """Appends a diagram hint only when the query doesn't already carry one.

    The old code always appended " diagram architecture chart", which for a
    query the model already wrote as e.g. "requirement management diagram"
    produced "requirement management diagram diagram architecture chart" --
    a duplicated, unfocused query that pulled in generic architecture-diagram
    results with nothing to do with the actual lesson topic.
    """
    if _DIAGRAM_HINTS & _keywords(query):
        return query
    return f"{query} diagram"


def _ranked_candidates(query: str, candidates: list[dict]) -> list[dict]:
    """Candidates best first by title overlap with the query, known low-signal
    sources last -- an unranked image still beats no image."""
    query_words = _keywords(query)
    preferred = [image for image in candidates if _domain(image.get("link", "")) not in _LOW_SIGNAL_DOMAINS]
    preferred.sort(key=lambda image: len(query_words & _keywords(image.get("title", ""))), reverse=True)
    return preferred + [image for image in candidates if image not in preferred]


def _image_loads(url: str) -> bool:
    """True only when the URL returns real image bytes.

    Serper returns whatever ranks, and many of those hosts block hotlinking --
    answering 403, or 200 with an HTML page. Storing such a URL is how lessons
    ended up with empty image boxes, so a candidate is kept only after this.
    """
    if not url:
        return False
    try:
        with httpx.Client(timeout=15.0, follow_redirects=True, headers=_IMAGE_CHECK_HEADERS) as client:
            response = client.get(url)
    except httpx.HTTPError:
        return False
    content_type = response.headers.get("content-type", "").split(";")[0].strip()
    return response.status_code == 200 and content_type.startswith("image/") and len(response.content) > _MIN_IMAGE_BYTES


def _stem(word: str) -> str:
    for suffix in ("ments", "ment", "ings", "ing", "ies", "es", "s"):
        if len(word) - len(suffix) >= 4 and word.endswith(suffix):
            return word[: -len(suffix)]
    return word


def _topic_terms(text: str) -> set[str]:
    """The distinctive word stems of a query or a result (no picture words, no filler)."""
    return {_stem(w) for w in _keywords(text) if w not in _MATCH_STOPWORDS}


_MIN_SIDE = 250


def _is_related(query: str, image: dict) -> bool:
    """A web image is used only when it is about the lesson's request: its title, page
    address and source share at least half of the query's distinctive terms (and at
    least one). Search engines always return *something*; a wrong picture is worse than
    the drawn figure that replaces it."""
    wanted = _topic_terms(query)
    if not wanted:
        return True
    found = _topic_terms(" ".join(str(image.get(k) or "") for k in ("title", "link", "imageUrl", "source"))
                         .replace("-", " ").replace("_", " ").replace("/", " "))
    return len(wanted & found) >= max(1, -(-len(wanted) // 2))


def _watermarked(image: dict) -> bool:
    hosts = {_domain(image.get("imageUrl", "")), _domain(image.get("link", ""))}
    return any(host == d or host.endswith("." + d) for host in hosts for d in _WATERMARKED_DOMAINS)


def _big_enough(image: dict) -> bool:
    width, height = image.get("imageWidth"), image.get("imageHeight")
    try:
        return not (width and height) or min(int(width), int(height)) >= _MIN_SIDE
    except (TypeError, ValueError):
        return True


def _first_usable(query: str, candidates: list[dict], provider: str) -> dict | None:
    """The best-ranked candidate that is about the request, big enough, and loads."""
    for image in _ranked_candidates(query, candidates or []):
        url = image.get("imageUrl", "")
        if not url or not _is_related(query, image) or not _big_enough(image) or _watermarked(image):
            continue
        if _image_loads(url):
            source_url = image.get("link", "")
            logger.info("Lesson image for %r from %s: %s", query, provider, url)
            return {"url": url, "sourceUrl": source_url, "sourceName": image.get("source") or _domain(source_url)}
    return None


def _search_serper_image(query: str) -> dict | None:
    """The best Serper image that is related and actually loads, or None."""
    try:
        candidates = serper_image_search(_search_terms(query), num=_IMAGE_CANDIDATES)
    except Exception as error:
        logger.warning("Serper image search for %r failed: %s", query, error)
        return None
    return _first_usable(query, candidates, "Serper")


def _search_bing_image(query: str) -> dict | None:
    """Keyless fallback for when Serper has no key or no credit: same checks."""
    try:
        candidates = bing_image_search(_search_terms(query), num=_IMAGE_CANDIDATES * 3)
    except Exception as error:
        logger.warning("Bing image search for %r failed: %s", query, error)
        return None
    return _first_usable(query, candidates, "Bing")


def _search_duckduckgo_image(query: str) -> dict | None:
    """Keyless fallback for when Serper has no key or no credit: same checks."""
    try:
        candidates = duckduckgo_image_search(_search_terms(query), num=_IMAGE_CANDIDATES * 2)
    except Exception as error:
        logger.warning("DuckDuckGo image search for %r failed: %s", query, error)
        return None
    return _first_usable(query, candidates, "DuckDuckGo")

MEDIA_REQUESTS = {
    "imageQuery": ("imageKey", "imageSourceUrl", "imageSourceName"),
    "videoQuery": ("videoKey", "videoSourceUrl", "videoSourceName"),
}

_EMPTY_RESULT = {"url": "", "sourceUrl": "", "sourceName": ""}

_CONTEXT_FIELDS = ("title", "description", "smallHeader", "supportingTitle", "supportingDescription")


_DOCUMENT_MATCH_SHARE = 0.5

_MATCH_STOPWORDS = frozenset({
    "a", "an", "the", "of", "for", "and", "or", "to", "in", "on", "with",
    "diagram", "chart", "figure", "illustration", "image", "picture",
    "example", "overview", "process",
})


def _match_document_visual(query: str, visuals: list[dict] | None) -> dict | None:
    """The uploaded document's own figure for this request, if it has one.

    Tried BEFORE the web, and that order is the whole point. An admin uploads
    the official exam guide so the course is built from it; illustrating that
    course with the best-ranking stock photo of the day, while the guide's own
    diagram of the very same process sits captured in S3, is the wrong
    picture from the wrong source -- and on a licensed syllabus, sometimes
    the wrong thing legally too.

    Matched on the words around the figure in the document, which is why
    `capture_document_visuals` records them.
    """
    if not visuals:
        return None

    wanted = {word for word in _keywords(query) if word not in _MATCH_STOPWORDS}
    if not wanted:
        return None

    best = None
    for visual in visuals:
        key = visual.get("s3_key")
        if not key:
            continue
        context = visual.get("context") or ""
        if not context:
            continue
        hits = len(wanted & _keywords(context))
        share = hits / len(wanted)
        if share >= _DOCUMENT_MATCH_SHARE and (best is None or share > best[0]):
            best = (share, visual)

    if best is None:
        return None

    _, visual = best
    logger.info("Using the uploaded document's own figure for %r (from %s p%s)",
                query, visual.get("source_file"), visual.get("page"))
    return {
        "url": visual["s3_key"],
        "sourceUrl": "",
        "sourceName": visual.get("source_file") or "Uploaded document",
    }


def _search_image(query: str, context: dict | None = None) -> dict:
    """The uploaded documents first, then Serper, Bing, DuckDuckGo, Wikimedia, then drawn."""
    from_document = _match_document_visual(query, (context or {}).get("_documentVisuals"))
    if from_document:
        return from_document

    found = (_search_serper_image(query) or _search_bing_image(query)
             or _search_duckduckgo_image(query) or find_wikimedia_image(query))
    if found:
        return {"url": found["url"], "sourceUrl": found["sourceUrl"], "sourceName": found["sourceName"]}

    key = draw_and_store_figure(query, context)
    return {"url": key or "", "sourceUrl": "", "sourceName": ""}


def _search_video(query: str, context: dict | None = None) -> dict:
    items = youtube_search(query, max_results=1)
    if not items:
        return dict(_EMPTY_RESULT)

    video_id = items[0]["id"]["videoId"]
    url = f"https://www.youtube.com/watch?v={video_id}"
    channel = items[0].get("snippet", {}).get("channelTitle", "")
    return {"url": url, "sourceUrl": url, "sourceName": channel or "YouTube"}


_SEARCHERS = {"imageQuery": _search_image, "videoQuery": _search_video}


_MEDIA_WORKERS = 5


def _resolve_one(request_key: str, query: str, context: dict | None = None) -> dict:
    """One media lookup, never raising.

    A failed search is a lesson without a picture, which an admin can fill in.
    A raised exception would be a lesson lost after it was already paid for.
    """
    try:
        return _SEARCHERS[request_key](query, context)
    except Exception as error:
        logger.warning("Media search for %r failed: %s", query, error)
        return dict(_EMPTY_RESULT)


_ITEM_FIELDS = ("gridItems", "items", "cards")
_ITEM_NAME_KEYS = ("title", "frontTitle", "label", "text")
_ITEM_DETAIL_KEYS = ("description", "content", "backTitle")


def _items_of(data: dict) -> list[dict]:
    items = []
    for field in _ITEM_FIELDS:
        for entry in data.get(field) or []:
            if not isinstance(entry, dict):
                continue
            name = next((entry[k] for k in _ITEM_NAME_KEYS if isinstance(entry.get(k), str) and entry[k].strip()), "")
            detail = next((entry[k] for k in _ITEM_DETAIL_KEYS if isinstance(entry.get(k), str) and entry[k].strip()), "")
            if name:
                items.append({"title": name, "description": detail})
    return items


def _block_context(sections: list[Any], index: int) -> dict:
    """The words a drawn figure for block `index` can use.

    Its own title, description and items first; for a bare image block, the
    paragraph or list just before it, which is what the picture illustrates.
    """
    data = sections[index].get("data") or {}
    context: dict = {field: data[field] for field in _CONTEXT_FIELDS
                     if isinstance(data.get(field), str) and data[field].strip()}
    items = _items_of(data)
    if items:
        context["items"] = items

    for previous in reversed(sections[:index]):
        previous_data = previous.get("data") if isinstance(previous, dict) else None
        if not isinstance(previous_data, dict):
            continue
        if previous.get("type") == "description" and isinstance(previous_data.get("text"), str):
            context.setdefault("nearbyText", previous_data["text"])
            break
        if previous.get("type") in ("unordered-list", "ordered-list"):
            texts = [entry.get("text") for entry in previous_data.get("items") or []
                     if isinstance(entry, dict) and isinstance(entry.get("text"), str) and entry["text"].strip()]
            if texts:
                context.setdefault("nearbyList", texts)
                break
    return context


def _collect_requests(sections: list[dict]) -> dict[tuple[str, str], dict]:
    """Every distinct (kind, query) the lesson asks for, with the first block's context.

    Deduplicating up front is what makes the searches parallelisable: the
    serial version deduplicated as it walked, which meant it could not know
    what to dispatch until it had already dispatched most of it.
    """
    wanted: dict[tuple[str, str], dict] = {}
    for index, block in enumerate(sections):
        if not isinstance(block, dict) or not isinstance(block.get("data"), dict):
            continue
        for request_key in MEDIA_REQUESTS:
            query = block["data"].get(request_key)
            if isinstance(query, str) and query.strip() and (request_key, query) not in wanted:
                wanted[(request_key, query)] = _block_context(sections, index)
    return wanted


def resolve_media(sections: list[dict], document_visuals: list[dict] | None = None) -> list[dict]:
    """Replaces each block's media *request* with a real URL, plus who it
    came from.

    Never raises and never invents a URL: an image nobody could find or draw,
    or a video search that failed, leaves the key blank, which renders as a
    block without media and is exactly what an admin can fill in later. Losing
    an illustration must not lose the lesson.

    Searches run concurrently and are deduplicated first, so a diagram
    requested by three blocks costs one search rather than three, and a lesson
    wanting six pictures waits for the slowest rather than the sum.
    """
    wanted = _collect_requests(sections)
    resolved: dict[tuple[str, str], dict] = {}

    if document_visuals:
        for context in wanted.values():
            if isinstance(context, dict):
                context["_documentVisuals"] = document_visuals

    if wanted:
        with ThreadPoolExecutor(max_workers=min(_MEDIA_WORKERS, len(wanted))) as pool:
            futures = {
                pool.submit(_resolve_one, request_key, query, context): (request_key, query)
                for (request_key, query), context in wanted.items()
            }
            for future in as_completed(futures):
                try:
                    resolved[futures[future]] = future.result()
                except Exception as error:
                    logger.warning("Media lookup pool failed for %r: %s",
                                   futures[future], error)
                    resolved[futures[future]] = dict(_EMPTY_RESULT)

    out = []

    for block in sections:
        if not isinstance(block, dict) or not isinstance(block.get("data"), dict):
            out.append(block)
            continue

        data = dict(block["data"])
        for request_key, (url_key, source_url_key, source_name_key) in MEDIA_REQUESTS.items():
            query = data.pop(request_key, None)
            if not isinstance(query, str) or not query.strip():
                continue

            result = resolved.get((request_key, query)) or dict(_EMPTY_RESULT)
            data[url_key] = result["url"] or data.get(url_key, "")
            if result["url"] and result["sourceUrl"]:
                data[source_url_key] = result["sourceUrl"]
                data[source_name_key] = result["sourceName"]
            elif result["url"] and result["sourceName"]:
                # A figure cut from an uploaded reference document has no web address,
                # but which document it came from is still its reference.
                data[source_name_key] = result["sourceName"]
            data.setdefault("file", None)

        out.append({**block, "data": data})

    return out
