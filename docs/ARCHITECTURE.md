# Architecture

GapFinder AI keeps retrieval and generation strictly separate. Retrieval finds passages from the student's own uploads; generation is only allowed to answer from those passages.

```mermaid
flowchart LR
    A[Uploaded syllabus, notes, past papers] --> B[Extract text with page metadata]
    B --> C[Chunk text with overlap]
    C --> D[(Stored material text)]
    D --> E[TF-IDF similarity search]
    E --> F[Top-k relevant chunks]
    F --> G[Gemini with a context-only prompt]
    G --> H[Quizzes, explanations, plans, and answers with citations]
```

## Frontend

The React client is organised around a persistent shell and ten screens. `src/components/Layout.jsx` renders grouped navigation, the sticky top bar, the command palette, and the mobile drawer. `src/components/ui.jsx` provides shared cards, badges, progress indicators, tabs, modals, toasts, and state components. Visual tokens are declared once in `src/index.css` with Tailwind CSS 4's `@theme` block; see the [UI design system](UI.md) for the full palette, route map, and component catalogue.

`src/api.js` is the boundary between screens and data. Each exported function chooses the Flask endpoint or the local demo adapter based on `gapfinder-demo-mode` in `localStorage`. The adapter mirrors live response shapes and keeps mutable state in `gapfinder-demo-state-v1`, with the active profile in a separate key and a reserved key for the paused OTP challenge. This lets the entire interface — including direct registration, Google sign-in, the gap report, and the revision planner — run without Postgres or Gemini, while live mode still follows the retrieval/generation path below.

The centre-piece client flow is:

```text
Diagnostic quiz -> topic scores -> gap report -> revision plan -> progress analytics
```

## Retrieval

1. **Extract** text by format: PDFs with pdfplumber (falling back to pypdf), DOCX with python-docx, PPTX with python-pptx (slide numbers become page markers), text/Markdown directly, and PNG/JPEG images with Gemini Vision. Page markers are preserved.
2. **Chunk** the text into ~800-character paragraphs with 150 characters of overlap. Each chunk carries `filename`, `page`, and `section` metadata.
3. **Store** the full text and chunks:
   - With `DATABASE_URL` set, `Material` rows in Postgres are the source of truth and chunks are rebuilt on demand.
   - Locally, chunks are cached as JSON under `api/rag_store/` (or `RAG_STORE_DIR`).
4. **Rank** chunks with TF-IDF cosine similarity. Chunks with zero similarity are discarded, so an unrelated query produces no context rather than weak evidence.

Retrieval accepts an optional `material_type` filter (`syllabus`, `notes`, `past_paper`). Past papers are used to weight exam frequency in the gap report.

## Generation

Gemini receives a prompt containing only the retrieved chunks, each labelled as `[Source N: filename, Page N, Section: ...]`. The prompt explicitly forbids outside knowledge and requires source citations. If the sources do not contain the answer, the model is instructed to say so.

The SDK is `google-genai`. The model defaults to `gemini-3.5-flash-lite` and can be overridden with `GEMINI_MODEL`.

Generation is used for:

- Topic map extraction from a syllabus
- Multiple-choice questions and answer explanations
- Revision plans
- Chat answers in Explain Topic

## Why TF-IDF instead of a vector database

The project targets a small, per-user corpus of study material. TF-IDF keeps retrieval deterministic, dependency-light, and reproducible across serverless deployments, where local vector files would disappear between requests. The tradeoff is lexical rather than semantic matching: paraphrases with no shared terms may be missed. The planner can revisit embeddings if that becomes a real limitation.

## Data model

| Model | Purpose |
| --- | --- |
| `User` | Account, profile, auth provider, and hashed password |
| `PendingRegistration` | Short-lived OTP challenge and attempt counter |
| `Material` | Uploaded file name, type, and extracted text |
| `MaterialAnalysis` | File size, page count, detected topics, and chunk count for the upload analysis card |
| `TopicMap` | Parent topics and subtopics with exam frequency |
| `QuizAttempt` / `QuizQuestion` | Generated questions, student answers, and citations |
| `TopicScore` | Per-topic score recorded after each attempt |
| `RevisionPlan` | Saved day-by-day plan |

Every user-owned query is filtered by `user_id`. Uploaded files, databases, and the local retrieval cache are runtime data and are excluded from version control.

## Tradeoffs

- Retrieval is lexical; strong paraphrases with no shared vocabulary may not match.
- There is no cross-upload deduplication beyond chunk ID collisions, which are scoped by user.
- AI generation requires a valid `GEMINI_API_KEY`; retrieval itself works without one.
- Demo mode is deterministic and uses seeded sample text; it does not exercise TF-IDF ranking or the live Gemini prompts.
