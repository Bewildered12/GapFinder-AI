# API reference

All endpoints are prefixed with `/api`. Responses are JSON. Errors use the shape `{"error": "message"}`.

## Product scope

GapFinder AI is a study workspace built around uploaded material, with a teacher view for class-wide diagnosis. RAG grounding and diagnosis are features inside that workspace, not the whole product. Parent views, multiple subjects, revision reminders, and school-system connections are roadmap additions and are not available in this API.

## Frontend demo mode

The UI can run without this API. When `localStorage['gapfinder-demo-mode']` is `true`, `src/api.js` routes every call to `src/data/demoApi.js` instead of issuing HTTP requests. The adapter returns the same `{ data: ... }` shapes described below, adds simulated latency, and persists state in `localStorage` under `gapfinder-demo-state-v1`, `gapfinder-demo-user-v1`, and `gapfinder-demo-registration-v1`. A real sign-in always takes priority over a stale demo flag. **Settings → Reset demo data** is shown only in demo mode, where it restores the original dataset. **Settings → Delete account** clears the demo profile and its saved changes immediately in demo mode (no server-side grace period). No endpoint in this reference is contacted while demo mode is active.

## Authentication

Authentication uses an HTTP-only session cookie. Send credentials with requests (`withCredentials: true` in the frontend Axios client). All endpoints except health, info, and the authentication endpoints require a signed-in user.

| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/auth/register` | Direct sign-up with `name`, `username`, `phone`, `email`, `password`, `confirmPassword`, optional `role` (`student` or `teacher`, default `student`), `rollNumber` (students), `teacherIdNumber` (teachers), and optional `course` / `semester` |
| `POST` | `/auth/google` | Verify a Google ID token (`id_token`) and sign in or create the account |
| `POST` | `/auth/login` | Sign in with username or email |
| `POST` | `/auth/logout` | End the session |
| `GET` | `/auth/me` | Current user, or `401` when signed out |
| `PATCH` | `/auth/me` | Update any of `name`, `username`, `phone`, `rollNumber`, `teacherIdNumber`, `course`, and `semester`; only supplied fields change. Send an empty `phone` to remove it. ID numbers are required for their role. |
| `POST` | `/auth/me/password` | Change password with `current_password`, `new_password`, and `confirm_password` (Google accounts are rejected) |
| `DELETE` | `/auth/me` | Deactivate the signed-in account for 7 days and clear the session; sign in again before the deadline to restore it |

Direct registration creates the user and signs them in immediately. `role` may be `student` or `teacher`; the two-step OTP flow accepts the same field. Students must supply a unique `rollNumber`, and teachers a unique `teacherIdNumber`. Google-created accounts are students. Account deletion starts a 7-day grace period: `deleted_at` is set, the session is cleared, and all study data remains intact. A successful password or Google sign-in during that window restores the account. After the deadline, the next API request purges the account, materials, extracted text/analyses, topic maps, quiz attempts and questions, topic scores, revision plans, per-user retrieval data, uploaded files, and the user record. Identity fields stay reserved during the grace period so the account can be restored.

Google sign-in requires `GOOGLE_CLIENT_ID` on the API and `VITE_GOOGLE_CLIENT_ID` in the frontend build. Tokens are verified with Google's ID-token verifier; without configuration the UI button opens the demo Google profile instead of calling this endpoint.

## Materials and topic map

| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/materials/upload` | Multipart upload up to 10 MB with `material_type`; accepts PDF, DOCX, PPTX, TXT, MD, PNG, and JPG/JPEG |
| `GET` | `/materials` | List the signed-in user's uploads |
| `POST` | `/materials/<id>/reindex` | Retry semantic indexing or index pre-upgrade extracted text; returns `{ "material": ... }` |
| `DELETE` | `/materials/<id>` | Delete one upload |
| `GET` | `/topic-map` | Get topics and subtopics |
| `PATCH` | `/topic-map` | Correct an owned node or past-paper mapping using the current `revision` |
| `POST` | `/topic-map/rebuild` | Rebuild the map from the uploaded syllabus |

Uploading a syllabus builds the map automatically. Upload, reindex and deletion refresh material coverage and individual question counts. Use rebuild to analyze existing documents after upgrading.

### Knowledge and past papers

The map response retains `topics` (flat diagnostic rows). After processing, it also includes `revision`, `hierarchy`, `questions`, `sections`, `repeats` and `unparsed_papers`. Startup uses `create_all()` to add `knowledge_maps` with a user primary key, JSON data and optimistic revision counter. The snapshot is removed during account purge. No client can specify a different owner.

- Hierarchy nodes carry `id`, `parent`, `kind`, `name`, `aliases`, `sources` and resolved `prerequisites`. Levels can be omitted. IDs derive from normalized extracted paths and survive display-name edits. Explicit `Requires:` or `Prerequisites:` lines resolve only unambiguous names. Priority annotations such as `(core)` and `[required]` identify important topics without making exam predictions.
- `passages` lists distinct matching note/textbook passages including descendant support. `material_status` is `missing` (0), `limited` (1) or `available` (2+). `attempts`, `status` and `mastery` use diagnostic evidence separately. `mastery` is null for unassessed items.
- `questions` include original `text`, shared `stem`, `number`, `part`, `marks`, `subject`, `year`, `exam_type`, `section`, `type`, `source` and `mappings`. Absent metadata is null. OCR comes from ingestion. Matching uses normalized phrases or compatible embedding cosine ≥0.80 within 0.06 of the best match. Ambiguous homonyms and weak candidates remain unmapped. `confidence` is a similarity score, not a calibrated probability; manual selections have null confidence.
- Identical normalized wording in the same year, subject, exam type, section, number and part counts once (`copies` retains other references). Without a year, deduplication is per document. Different years remain separate. `repeats` distinguishes exact, near-text (≥0.85 sequence similarity) and possible paraphrases (≥0.93 vector similarity). Comparisons never collapse distinct year occurrences.
- `count`, `years`, `numerical`, `theoretical`, `marks` and `known_marks` summarize each node. A question counts once per ancestor. Known marks are split across the most specific mapped targets and rolled up. Section totals include unmapped questions. Unknown marks are not estimated; a null total means no known marks. Do not sum parent and child totals together.

Send one correction per `PATCH`, substituting IDs and revision from the latest response:

```json
{"revision": 3, "id": "node-id", "name": "Corrected label", "kind": "topic", "parent": "chapter-id"}
```

For a same-level merge use `{"revision":3,"id":"duplicate-id","merge":"target-id"}`. For a question use `{"revision":3,"id":"question-id","topics":["topic-id","concept-id"]}` or `topics: []` to mark it unmapped. Successful writes return the updated map. Invalid IDs or hierarchy changes return `400`, stale revisions `409`. Corrections replay against surviving extracted identifiers on rebuild. Deleting source documents or substantially changing extracted paths can invalidate those identifiers.

Successful uploads also return an `analysis` object with `filename`, `fileSize` (bytes), `pages`, `pagesIndexed`, `topicsFound`, `chunksCreated`, `status`, and `analyzedAt`. `GET /materials` exposes the same summary per material, which the UI presents as the post-upload analysis card.

New uploads include `analysis.ocrStatus` (`not_required`, `completed`, `partial`, `unavailable`), `quality` (`good` or `review`), `warnings`, `embeddedChunks` and `indexVersion`. `indexed` means keyword search is available even when embeddings are incomplete. Unpaginated formats count as one logical unit for upload statistics. Duplicate file bytes for the same owner return `409` (`status: duplicate`); empty, corrupt or unreadable uploads return `400`. Files are processed synchronously in temporary storage. Reindexing uses stored text, not original images; retry incomplete OCR with a fresh upload after removing the incomplete copy. Legacy materials have no original byte hash and are hashed from extracted text on reindex.

`init_db()` adds `material_indexes` using `create_all` without modifying old material rows. Deletion removes the associated SQL index. TF-IDF uses per-chunk term counts; available vectors are ranked by cosine similarity and fused with keyword results by summing `1 / (k + rank)` across channels. Identical chunks contribute once. Missing credentials, provider errors or model changes leave keyword matches available.

## Quizzes and reports

| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/quiz/generate` | Generate a validated, grounded quiz from the topic map |
| `GET` | `/quiz/<id>` | Get one attempt |
| `POST` | `/quiz/<id>/submit` | Submit `{ "answers": { "question_id": "A" } }`; omitted questions are recorded as unanswered |
| `GET` | `/quiz/history` | List attempts |
| `GET` | `/gap-report` | Evidence-aware gap analysis from the latest attempt plus history |
| `GET` | `/progress` | Score history and per-topic progress |

### Diagnostic classification and evidence

`GET /api/gap-report` keeps `gap_report` and `attempt_id`. Each topic item retains `topic`, `status` (`weak`, `medium`, `strong`, or `unassessed`), `score_percent`, `priority_score`, `exam_frequency`, and `reason`, and adds:

| Field | Meaning |
| --- | --- |
| `questions_attempted` / `total_questions` | Questions presented for the topic in the latest attempt (also exposed as camelCase aliases) |
| `answered`, `correct`, `wrong`, `unanswered` | Explicit answer counts; unanswered questions are neither correct nor silently treated as wrong |
| `confidence` | `low`, `medium`, or `high`; high confidence requires at least 3 answered questions across at least 2 assessments with consistent results |
| `evidence_state` | `unassessed`, `insufficient_evidence`, or `established` |
| `confident_mastery` | True only for a `strong` topic with `high` confidence and established evidence — never from a single correct answer |
| `current_score_percent`, `answered_score_percent`, `historical_score_percent` | Latest attempt accuracy (unanswered counted as not-correct), accuracy among answered questions, and recency-weighted prior accuracy |
| `assessment_attempts`, `historical_questions`, `assessed_in_latest_attempt`, `weakness_guard_applied` | History and guard metadata explaining why a diagnosis may differ from the latest raw score |

Mastery blends the latest attempt with recency-weighted history (30-day half-life, 0.1 minimum weight), so recent performance matters most without discarding useful history. An established weak topic (>= 3 prior answered questions below 40%) is capped after one unusually strong attempt and marked `weakness_guard_applied: true` until reassessment confirms improvement. Prioritization still favors weak, high-frequency topics with a small bonus for low-confidence gaps.

`POST /api/quiz/<id>/submit` returns `unanswered_count` in addition to the existing fields and persists `answered`, `unanswered`, `confidence`, and `evidence_state` on each `TopicScore` row.

`GET /api/progress` preserves the full `topic_progress` history (now with confidence and evidence fields) and adds `knowledgeScore`, `masteredTopics`, `needsRevision`, and `overall.current_unassessed`.

### Grounded quiz validation

`POST /api/quiz/generate` rejects questions that lack four distinct `A`–`D` options, a valid `correct_answer`, an explicit in-range `source_index`, a traceable citation from retrieved chunk metadata, or an explanation and question not grounded in the cited chunk. Duplicate questions (including questions already asked in earlier attempts) are skipped. Model-supplied citations are never trusted. If source evidence is insufficient, fewer questions are returned instead of inventing citations.

## Teacher class reports

Teachers are the only accounts that can create classes or read class reports. Students join with the six-character code shared by their teacher.

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/classes` | List the teacher's classes with `studentCount` |
| `POST` | `/classes` | Create a class with `{ "name": "..." }`; returns a generated `code` |
| `POST` | `/classes/join` | Student joins with `{ "code": "..." }` |
| `GET` | `/classes/<id>/gap-report` | Aggregated gap report for one class owned by the signed-in teacher |

The report keeps each member's most recent score per topic, then averages across the class. Each topic includes `scorePercent`, `status`, `weakCount`, `mediumCount`, `strongCount`, `examFrequency`, `priorityScore`, and a short `reason`. `summary` reports `students`, `studentsAssessed`, `topics`, `weakTopics`, and `averageMastery`. No individual student answers, names, or scores are returned. Teachers who do not own a class receive `404`; student accounts receive `403`. Deleting an account removes its memberships, and deleting a teacher also removes their classes.

## Planning and explanations

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` / `POST` | `/revision-plan` | Read or create a plan from `available_days` and `hours_per_day` |
| `POST` | `/explain` | Answer `{ "query": "..." }` using uploaded material only |

Revision plans return both the frontend shape (`days`, each with `date`, `focus`, and `sessions` containing `duration`, `activity`, capitalized `priority`, and `type`) and the legacy `daily_plan` alias (with `date_label` and `duration_minutes`). Sessions cover both revision and reassessment and are derived from the current gap analysis, prioritizing weak topics, exam frequency, and low confidence. Every day's sessions total exactly `hours_per_day * 60` minutes. AI-generated schedules are validated for day count, exact daily budget, known topics, valid priorities, and reassessment coverage before saving; any failure falls back to a deterministic evidence-based plan (`source: "deterministic"`, with `validation.reason`). Saved plans are refreshed automatically after a new quiz submission.

Explain Topic returns the answer plus a `sources` array with `filename`, `page` (slide number for PPTX), `section`, `relevance` (maximum matching cosine score), `preview`, `document_id`, `chunk_id`, `material_type`, `embedding_model` and `index_version`. Unknown page, section or model values are null. Source numbers refer to this ordered array. When generation fails, matched passages remain available. Quiz citation labels omit unknown locations.

### Schema compatibility

Existing databases are upgraded idempotently on startup (`init_db`). Four nullable columns are added to `topic_scores` (`answered`, `unanswered`, `confidence`, `evidence_state`), and legacy rows are backfilled with `answered = total_questions`. No tables are removed or replaced, and older clients continue to work with the preserved fields.

Input bounds: `num_questions` 5–20, `available_days` 1–30, `hours_per_day` 0.5–12, answers must be `A`–`D`, and queries are capped at 1000 characters. Profile names are 2–120 characters, usernames are 3–30 characters using letters, numbers, dots, hyphens, or underscores, ID numbers are 2–40 characters using letters, numbers, spaces, slashes, dots, hyphens, or underscores, courses are 2–120 characters, semesters are 1–40 characters, and passwords are 8–128 characters. Phone numbers start with an optional `+` and a digit, followed by 6–20 digits, spaces, parentheses, or hyphens. Invalid values return `400`; duplicate usernames, mobile numbers, roll numbers, or teacher ID numbers return `409`.

## Operations

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/health` | Liveness response: `{"app":"GapFinder AI","status":"ok","version":"1.0.0"}` |
| `GET` | `/rag-info` | Machine-readable description of the retrieval/generation boundary |
