#!/usr/bin/env python3
"""Structural checks for lesson notes, section-review packs, and indexes.

This intentionally cannot establish whether educational facts match a textbook;
that remains a manual, page-by-page review task.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parents[1]
CONTENT = ROOT / "content"
ERRORS: list[str] = []


def fail(message: str) -> None:
    ERRORS.append(message)


def read_text(path: Path) -> str:
    try:
        return path.read_text(encoding="utf-8")
    except OSError as exc:
        fail(f"{path.relative_to(ROOT)}: cannot read file: {exc}")
        return ""


def validate_quiz(path: Path, paragraph: int, note_pages: str) -> None:
    rel = path.relative_to(ROOT)
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        fail(f"{rel}: invalid/unreadable JSON: {exc}")
        return

    if not isinstance(data, dict):
        fail(f"{rel}: root must be a JSON object")
        return
    for key in ("id", "title", "subject", "grade", "paragraph", "source", "questionCount", "questions"):
        if key not in data:
            fail(f"{rel}: missing required field {key!r}")
    if data.get("paragraph") != paragraph:
        fail(f"{rel}: paragraph={data.get('paragraph')!r}, expected {paragraph}")
    if not isinstance(data.get("id"), str) or not data.get("id", "").strip():
        fail(f"{rel}: quiz id must be a non-empty string")

    source = data.get("source")
    if not isinstance(source, dict):
        fail(f"{rel}: source must be an object")
        source = {}
    for key in ("textbook", "section", "printedPages"):
        if not isinstance(source.get(key), str) or not source.get(key, "").strip():
            fail(f"{rel}: source.{key} must be a non-empty string")
    quiz_pages = source.get("printedPages")
    if quiz_pages and note_pages and quiz_pages != note_pages:
        fail(f"{rel}: printedPages {quiz_pages!r} does not match note {note_pages!r}")

    questions = data.get("questions")
    if not isinstance(questions, list):
        fail(f"{rel}: questions must be an array")
        return
    if not 6 <= len(questions) <= 12:
        fail(f"{rel}: {len(questions)} questions; expected 6–12")
    if data.get("questionCount") != len(questions):
        fail(f"{rel}: questionCount={data.get('questionCount')!r}, actual={len(questions)}")

    question_ids: set[str] = set()
    for index, question in enumerate(questions, start=1):
        label = f"{rel}: question {index}"
        if not isinstance(question, dict):
            fail(f"{label} must be an object")
            continue
        qid = question.get("id")
        if not isinstance(qid, str) or not qid.strip():
            fail(f"{label} has no non-empty id")
        elif qid in question_ids:
            fail(f"{rel}: duplicate question id {qid!r}")
        else:
            question_ids.add(qid)
        if question.get("type") not in {"single", "multiple", "multi"}:
            fail(f"{label} has unsupported/missing type {question.get('type')!r}")
        if not isinstance(question.get("prompt"), str) or not question.get("prompt", "").strip():
            fail(f"{label} has an empty prompt")
        if not isinstance(question.get("explanation"), str) or not question.get("explanation", "").strip():
            fail(f"{label} has no explanation")
        options = question.get("options")
        if not isinstance(options, list) or len(options) < 2:
            fail(f"{label} must have at least two options")
            continue
        option_ids: list[str] = []
        for option in options:
            if not isinstance(option, dict):
                fail(f"{label} contains a non-object option")
                continue
            oid = option.get("id")
            text = option.get("text")
            if not isinstance(oid, str) or not oid.strip():
                fail(f"{label} contains an option without an id")
            else:
                option_ids.append(oid)
            if not isinstance(text, str) or not text.strip():
                fail(f"{label} contains an empty option")
        if len(option_ids) != len(set(option_ids)):
            fail(f"{label} contains duplicate option ids")
        answers = question.get("correctOptionIds")
        if not isinstance(answers, list) or not answers:
            fail(f"{label} has no correctOptionIds")
        elif len(answers) != len(set(answers)) or not set(answers).issubset(set(option_ids)):
            fail(f"{label} answer key is duplicated or references missing options")
        elif question.get("type") == "single" and len(answers) != 1:
            fail(f"{label} is single-answer but has {len(answers)} correct options")


def validate_grade(grade_dir: Path) -> tuple[int, int]:
    index_path = grade_dir / "README.md"
    index = read_text(index_path)
    notes = sorted(grade_dir.glob("[0-9][0-9]-*.md"))
    quizzes = sorted(grade_dir.glob("[0-9][0-9]-*-quiz.json"))
    note_by_number: dict[int, Path] = {}
    quiz_by_number: dict[int, Path] = {}

    for note in notes:
        if note.name == "README.md":
            continue
        match = re.match(r"^(\d{2})-", note.name)
        if match:
            number = int(match.group(1))
            if number in note_by_number:
                fail(f"{grade_dir.name}: duplicate note number {number:02d}")
            note_by_number[number] = note
    for quiz in quizzes:
        match = re.match(r"^(\d{2})-", quiz.name)
        if match:
            number = int(match.group(1))
            if number in quiz_by_number:
                fail(f"{grade_dir.name}: duplicate quiz number {number:02d}")
            quiz_by_number[number] = quiz

    if not note_by_number:
        fail(f"{grade_dir.name}: no numbered lesson notes found")
    expected = set(range(1, max(note_by_number) + 1))
    if set(note_by_number) != expected:
        fail(f"{grade_dir.name}: note numbers are not continuous from §1")
    if set(note_by_number) != set(quiz_by_number):
        fail(f"{grade_dir.name}: note/quiz mismatch; notes={sorted(note_by_number)}, quizzes={sorted(quiz_by_number)}")

    for number, note in sorted(note_by_number.items()):
        text = read_text(note)
        rel = note.relative_to(ROOT)
        if not re.search(rf"^# .*§\s*{number}(?:\D|$)", text, flags=re.MULTILINE):
            fail(f"{rel}: heading does not identify §{number}")
        source_match = re.search(r"^\*\*Источник:\*\*.*?печатные страницы\s+(\d+[–-]\d+)", text, flags=re.MULTILINE)
        if not source_match:
            fail(f"{rel}: no exact printed-page range in source line")
            page_range = ""
        else:
            page_range = source_match.group(1)
            start_page, end_page = map(int, re.split(r"[–-]", page_range))
            if start_page > end_page:
                fail(f"{rel}: printed-page range is reversed: {page_range}")
        for marker, label in (("🎯", "main idea"), ("⚠️", "exam distinctions"), ("🔁", "recap"), ("📚", "sources")):
            if marker not in text:
                fail(f"{rel}: missing {label} marker {marker}")
        quiz = quiz_by_number.get(number)
        if quiz:
            validate_quiz(quiz, number, page_range)
            for filename in (note.name, quiz.name):
                if filename not in index:
                    fail(f"{index_path.relative_to(ROOT)}: missing index entry for {filename}")

    # Catch broken relative Markdown links in the grade index.
    for target in re.findall(r"\]\(([^)]+)\)", index):
        if target.startswith(("https://", "http://", "#", "mailto:")):
            continue
        target_path = (grade_dir / unquote(target.split("#", 1)[0])).resolve()
        if not target_path.exists():
            fail(f"{index_path.relative_to(ROOT)}: broken link {target!r}")
    return len(note_by_number), len(quizzes)


def validate_markdown_links(path: Path) -> None:
    text = read_text(path)
    for target in re.findall(r"\]\(([^)]+)\)", text):
        if target.startswith(("https://", "http://", "#", "mailto:")):
            continue
        target_path = (path.parent / unquote(target.split("#", 1)[0])).resolve()
        if not target_path.exists():
            fail(f"{path.relative_to(ROOT)}: broken link {target!r}")


def validate_user_material_manifest(path: Path) -> tuple[int, int]:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        fail(f"{path.relative_to(ROOT)}: invalid user-materials JSON: {exc}")
        return 0, 0
    items = data.get("items") if isinstance(data, dict) else None
    if not isinstance(items, list) or data.get("itemCount") != len(items):
        fail(f"{path.relative_to(ROOT)}: itemCount must match the items array")
        return 0, 0
    paths: set[str] = set()
    pdfs = images = 0
    for item in items:
        if not isinstance(item, dict):
            fail(f"{path.relative_to(ROOT)}: each source item must be an object")
            continue
        source_path = item.get("sourcePath")
        if not isinstance(source_path, str) or source_path in paths:
            fail(f"{path.relative_to(ROOT)}: sourcePath is missing or duplicated")
            continue
        paths.add(source_path)
        # Different original paths may legitimately have identical blob content.
        url = item.get("sourceUrl", "")
        if item.get("copiedToCurrentBranch"):
            target = (path.parent / unquote(url)).resolve()
            if not target.exists():
                fail(f"{path.relative_to(ROOT)}: copied asset {source_path!r} is missing at {url!r}")
        elif not url.startswith("https://github.com/lagutikartem7-design/-/blob/main/"):
            fail(f"{path.relative_to(ROOT)}: non-local source {source_path!r} has no canonical main-branch URL")
        ext = item.get("type")
        if ext == "pdf": pdfs += 1
        elif ext in {"jpg", "jpeg", "png", "webp"}: images += 1
    if data.get("sourceBranch") != "origin/main":
        fail(f"{path.relative_to(ROOT)}: sourceBranch must document origin/main")
    if len(items) != 109 or pdfs != 77 or images != 32:
        fail(f"{path.relative_to(ROOT)}: expected 109 inputs (77 PDFs + 32 images), found {len(items)} ({pdfs} PDFs + {images} images)")
    review_path = path.parent / "ready-note-review-status.json"
    try:
        review = json.loads(review_path.read_text(encoding="utf-8"))
        review_items = review.get("items", [])
        source_names = {item.get("filename") for item in items}
        reviewed_names = [item.get("filename") for item in review_items]
        if len(review_items) != review.get("itemCount") or len(review_items) != 48:
            fail(f"{review_path.relative_to(ROOT)}: expected 48 ready-note review records")
        if len(reviewed_names) != len(set(reviewed_names)) or not set(reviewed_names).issubset(source_names):
            fail(f"{review_path.relative_to(ROOT)}: review records contain duplicate or unknown source names")
    except (OSError, json.JSONDecodeError, AttributeError) as exc:
        fail(f"{review_path.relative_to(ROOT)}: invalid review-status JSON: {exc}")
    return pdfs, images


def validate_navigation_manifest(path: Path) -> None:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        fail(f"{path.relative_to(ROOT)}: invalid navigation JSON: {exc}")
        return
    if not isinstance(data, dict) or not isinstance(data.get("tabs"), list):
        fail(f"{path.relative_to(ROOT)}: navigation root must contain a tabs array")
        return
    path_keys = {"index", "synthesis", "finalTest", "sectionReviews", "page", "mockTest"}
    def walk(node: object) -> None:
        if isinstance(node, dict):
            for key, value in node.items():
                if key in path_keys and isinstance(value, str):
                    target = (path.parent / value.split("#", 1)[0]).resolve()
                    if not target.exists():
                        fail(f"{path.relative_to(ROOT)}: broken navigation target {value!r}")
                elif isinstance(value, (dict, list)):
                    walk(value)
        elif isinstance(node, list):
            for item in node:
                walk(item)
    walk(data)


def validate_section_review_packs() -> tuple[int, int]:
    """Validate A/B-style section review quizzes and their composed test manifests."""
    base = CONTENT / "obshchestvovedenie/section-reviews"
    quiz_paths = sorted(path for path in base.glob("grade-*/*-quiz.json"))
    quiz_data: dict[Path, dict] = {}
    for path in quiz_paths:
        rel = path.relative_to(ROOT)
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            fail(f"{rel}: invalid review quiz JSON: {exc}")
            continue
        if not isinstance(data, dict):
            fail(f"{rel}: review quiz root must be an object")
            continue
        quiz_data[path.resolve()] = data
        for key in ("id", "title", "grade", "section", "sectionTitle", "source", "format", "questionCount", "questions"):
            if key not in data:
                fail(f"{rel}: missing review quiz field {key!r}")
        questions = data.get("questions")
        if not isinstance(questions, list):
            fail(f"{rel}: review questions must be an array")
            continue
        if len(questions) != data.get("questionCount") or len(questions) != 8:
            fail(f"{rel}: review pack must declare and contain exactly 8 questions")
        qids: set[str] = set()
        single_answer_positions: set[int] = set()
        for i, question in enumerate(questions, 1):
            label = f"{rel}: question {i}"
            if not isinstance(question, dict):
                fail(f"{label} must be an object")
                continue
            qid = question.get("id")
            if not isinstance(qid, str) or not qid.strip() or qid in qids:
                fail(f"{label} has an empty or duplicate id")
            else:
                qids.add(qid)
            if question.get("type") not in {"single", "multiple"}:
                fail(f"{label} type must be single or multiple")
            if not question.get("taskFormat"):
                fail(f"{label} has no taskFormat")
            options = question.get("options")
            if not isinstance(options, list) or len(options) < 4:
                fail(f"{label} must have at least four answer options")
                continue
            option_ids = [o.get("id") for o in options if isinstance(o, dict)]
            if len(option_ids) != len(set(option_ids)) or any(not isinstance(x, str) for x in option_ids):
                fail(f"{label} has invalid or duplicate option ids")
            answers = question.get("correctOptionIds")
            if not isinstance(answers, list) or not answers or not set(answers).issubset(set(option_ids)):
                fail(f"{label} has an invalid answer key")
            elif question.get("type") == "single" and len(answers) != 1:
                fail(f"{label} is single-answer but has {len(answers)} correct choices")
            elif question.get("type") == "single" and len(answers) == 1:
                single_answer_positions.add(option_ids.index(answers[0]))
            if not isinstance(question.get("explanation"), str) or not question.get("explanation", "").strip():
                fail(f"{label} has no explanation")
        if len(single_answer_positions) < 3:
            fail(f"{rel}: correct answer position is insufficiently varied across single-answer items")
        if data.get("sourceStatus") != "analog-practice":
            fail(f"{rel}: author-created review pack must be marked sourceStatus=analog-practice")

    manifests = sorted((base / "final-tests").glob("*.json"))
    for path in manifests:
        rel = path.relative_to(ROOT)
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            fail(f"{rel}: invalid composed-test JSON: {exc}")
            continue
        if data.get("type") == "single-combined-test":
            questions = data.get("questions")
            if not isinstance(questions, list) or len(questions) != 32 or data.get("questionCount") != 32:
                fail(f"{rel}: standalone final test must contain and declare 32 questions")
                continue
            if "не официальный" not in data.get("format", "").lower():
                fail(f"{rel}: standalone practice test must be explicitly labelled non-official")
            question_ids: set[str] = set()
            section_counts: dict[int, int] = {}
            for index, question in enumerate(questions, 1):
                label = f"{rel}: question {index}"
                if not isinstance(question, dict):
                    fail(f"{label} must be an object")
                    continue
                qid = question.get("id")
                if not isinstance(qid, str) or not qid.strip() or qid in question_ids:
                    fail(f"{label} has an empty or duplicate id")
                else:
                    question_ids.add(qid)
                if question.get("type") not in {"single", "multiple"}:
                    fail(f"{label} has unsupported type {question.get('type')!r}")
                if not isinstance(question.get("prompt"), str) or not question.get("prompt", "").strip():
                    fail(f"{label} has an empty prompt")
                if not isinstance(question.get("explanation"), str) or not question.get("explanation", "").strip():
                    fail(f"{label} has no explanation")
                options = question.get("options")
                if not isinstance(options, list) or len(options) < 2:
                    fail(f"{label} must have at least two options")
                    continue
                option_ids = [option.get("id") for option in options if isinstance(option, dict)]
                if len(option_ids) != len(options) or len(option_ids) != len(set(option_ids)) or any(not isinstance(x, str) or not x for x in option_ids):
                    fail(f"{label} has invalid or duplicate option ids")
                if any(not isinstance(option.get("text"), str) or not option.get("text", "").strip() for option in options if isinstance(option, dict)):
                    fail(f"{label} has an empty option")
                answers = question.get("correctOptionIds")
                if not isinstance(answers, list) or not answers or len(answers) != len(set(answers)) or not set(answers).issubset(set(option_ids)):
                    fail(f"{label} has an invalid answer key")
                elif question.get("type") == "single" and len(answers) != 1:
                    fail(f"{label} is single-answer but has {len(answers)} correct options")
                section = question.get("section")
                if not isinstance(section, int) or section not in {1, 2, 3, 4}:
                    fail(f"{label} has invalid section metadata")
                else:
                    section_counts[section] = section_counts.get(section, 0) + 1
            if section_counts != {1: 8, 2: 8, 3: 8, 4: 8}:
                fail(f"{rel}: final-test section distribution must be 8 questions per section")
            continue
        if data.get("type") != "composed-section-test":
            fail(f"{rel}: unexpected composed test type")
            continue
        if path.name.startswith("grade-") and data.get("questionCount") != 32:
            fail(f"{rel}: composed final test must declare 32 questions")
        refs: list[tuple[Path, list]] = []
        if isinstance(data.get("sources"), list):
            for source in data["sources"]:
                refs.append((source, source.get("questionIds", [])))
        if isinstance(data.get("sections"), list):
            for section in data["sections"]:
                section_refs = section.get("questionRefs", [])
                count = sum(len(ref.get("questionIds", [])) for ref in section_refs)
                if count != section.get("targetCount"):
                    fail(f"{rel}: {section.get('section')!r} targetCount does not match included questions")
                for source in section_refs:
                    refs.append((source, source.get("questionIds", [])))
        total = 0
        for source, qids in refs:
            if not isinstance(qids, list):
                fail(f"{rel}: questionIds must be an array")
                continue
            total += len(qids)
            target = (path.parent / source.get("quiz", "")).resolve()
            quiz = quiz_data.get(target)
            if quiz is None:
                try:
                    quiz = json.loads(target.read_text(encoding="utf-8"))
                except (OSError, json.JSONDecodeError) as exc:
                    fail(f"{rel}: cannot load composed source quiz {source.get('quiz')!r}: {exc}")
                    continue
            available = {q.get("id") for q in quiz.get("questions", []) if isinstance(q, dict)}
            missing = set(qids) - available
            if missing:
                fail(f"{rel}: source quiz {source.get('quiz')!r} lacks ids {sorted(missing)}")
        if total != data.get("questionCount"):
            fail(f"{rel}: declared questionCount={data.get('questionCount')}, composed references total {total}")
        if path.name == "mock-44.json":
            sections = data.get("sections", [])
            if sum(s.get("sharePercent", 0) for s in sections) != 100:
                fail(f"{rel}: mock exam sharePercent must sum to 100")
            if sum(s.get("targetCount", 0) for s in sections) != 44:
                fail(f"{rel}: mock exam section targets must sum to 44")
    return len(quiz_paths), len(manifests)


def main() -> int:
    for doc in (ROOT / "README.md", CONTENT / "README.md", CONTENT / "obshchestvovedenie/supplement-index.md"):
        if doc.exists():
            validate_markdown_links(doc)
        else:
            fail(f"Missing expected documentation file: {doc.relative_to(ROOT)}")
    grade_dirs = sorted(CONTENT.glob("obshchestvovedenie/grade-*"))
    if not grade_dirs:
        fail("No grade directories found under content/obshchestvovedenie")
    total_notes = total_quizzes = 0
    for grade_dir in grade_dirs:
        notes, quizzes = validate_grade(grade_dir)
        total_notes += notes
        total_quizzes += quizzes
    review_quizzes, composed_tests = validate_section_review_packs()
    society_dir = CONTENT / "obshchestvovedenie"
    validate_navigation_manifest(society_dir / "navigation.json")
    validate_user_material_manifest(society_dir / "source-materials/user-materials.json")
    for markdown in society_dir.rglob("*.md"):
        validate_markdown_links(markdown)

    if ERRORS:
        print(f"FAIL: {len(ERRORS)} issue(s) found")
        for error in ERRORS:
            print(f"- {error}")
        return 1
    print(f"PASS: {total_notes} lesson notes and {total_quizzes} lesson quizzes checked across {len(grade_dirs)} grade level(s); {review_quizzes} section-review packs and {composed_tests} composed tests checked.")
    print("Structural checks only; they do not certify factual accuracy, answer keys, exam authenticity, or live UI behavior.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
