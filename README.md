# GapFinder AI

<p align="center">
  <a href="https://gapfinder-ai-alpha.vercel.app">
    <img src="docs/screenshots/dashboard.png" alt="GapFinder AI dashboard" width="720">
  </a>
</p>

<p align="center">
  <a href="https://github.com/Bewildered12/GapFinder-AI/actions/workflows/ci.yml"><img src="https://github.com/Bewildered12/GapFinder-AI/actions/workflows/ci.yml/badge.svg" alt="CI status"></a>
  <a href="https://gapfinder-ai-alpha.vercel.app"><img src="https://img.shields.io/badge/demo-live-2ea44f?logo=vercel" alt="Live demo"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-green.svg" alt="MIT license"></a>
  <a href="https://www.python.org/downloads/"><img src="https://img.shields.io/badge/python-3.10%2B-3776AB?logo=python&amp;logoColor=white" alt="Python 3.10+"></a>
  <a href="https://react.dev/"><img src="https://img.shields.io/badge/react-19-61DAFB?logo=react&amp;logoColor=black" alt="React 19"></a>
</p>

**Live demo:** [gapfinder-ai-alpha.vercel.app](https://gapfinder-ai-alpha.vercel.app)

> **Don't Study Everything. Study What You're Missing.**

An AI-powered study workspace that turns a student's own syllabus, notes, and past papers into organised material, grounded explanations, a personal revision plan, and progress tracking. Teachers get a parallel view: they create a class, share a code, and see which topics the class struggles with most.

GapFinder AI starts with the material students already have — syllabuses, notes, and past papers. It extracts and indexes those files, maps their topics, and answers questions using only the relevant passages they contain, with a citation back to the source. Diagnostic quizzes, gap reports, and revision plans build on that foundation to show students what to work on next. Teachers see only aggregated class results, never individual student answers.

## Why it exists

Studying from a large syllabus is messy: notes, past papers, and chapter summaries end up scattered across files. GapFinder AI brings those sources into one workspace and uses them to explain topics, test understanding, and prioritise revision.

```
Upload material -> Topic map -> Grounded explanations -> Diagnostic quiz -> Gap report -> Revision plan -> Re-test
```

## Try it

- **Explore instantly:** open the [live demo](https://gapfinder-ai-alpha.vercel.app) and choose **Continue as demo student** or **Continue as demo teacher**. No account, backend, or API key is needed; the demo runs on seeded ECE sample data in your browser.
- **Explore locally:** run `npm ci && npm run dev`, then choose **Continue as demo student** at `http://localhost:5173`.
- **Use your own material:** run the Flask API, create an account with your name, username, mobile number, email, password, and confirmation, or use Google sign-in when OAuth is configured. Upload a syllabus and notes to generate grounded quizzes and explanations. You can schedule account deletion in Settings and restore it by signing in within 7 days. Do not upload sensitive or identifiable documents.

## At a glance

| Aspect | Details |
| --- | --- |
| **Input** | PDF, DOCX, PPTX, TXT, MD, PNG, and JPG/JPEG files up to 10 MB |
| **Output** | Upload analysis summary, topic map, diagnostic quiz, gap report, revision plan, and cited explanations |
| **Grounding** | Student-specific TF-IDF and semantic retrieval with reciprocal rank fusion |
| **Interface** | Light-theme responsive workspace with grouped navigation, command palette, interactive charts, and explicit loading, empty, error, and success states |
| **Demo mode** | Full ECE sample dataset and sample classes persisted in `localStorage`; resettable from Settings |
| **Teacher view** | Class codes, student joins, and aggregated class gap reports without individual drilldown |
| **Hosting** | Vite frontend and Flask API on Vercel, with Postgres in production |

## Features

RAG grounding and diagnosis are core capabilities inside a broader study workspace, with a teacher view built on the same diagnostic results.

- **Material upload** for PDF, DOCX, PPTX, TXT, MD, PNG, and JPG/JPEG files up to 10 MB, categorized as syllabus, notes, or past paper, with a post-upload analysis card showing pages, topics, and chunks.
- **Syllabus explorer** with optional subject → module → chapter → topic → subtopic → concept levels, source references, explicit prerequisites, study coverage and manual corrections.
- **Past papers** in Topic map and Progress: browse questions, review mappings, compare repeated questions and inspect historical module, marks, section and year distributions.
- **RAG-grounded answers** that retrieve relevant passages from uploaded material and show file/chapter/page citations, or a clear "not found" state.
- **Grounded diagnostic quizzes** with four-option MCQs, source-backed explanations, strict citation validation, and duplicate detection; questions without valid source evidence are rejected rather than invented.
- **Evidence-aware gap report** that ranks topics by weakness, exam frequency, and diagnostic confidence, explains *why* each topic is at risk, tracks attempted and unanswered questions separately, and distinguishes unassessed, low-evidence, and established weaknesses.
- **Validated revision plan** with day-by-day revision and reassessment sessions, exact daily time limits, priority labels, completion tracking, and a deterministic fallback when AI planning is unavailable; saved plans update after new quiz results.
- **Progress analytics** with interactive score trends, topic-level movement, and attempt history.
- **Account system** with full profile sign-up, Google sign-in, saved materials, quizzes, and plans. Students sign up with a roll number and teachers with a staff ID; Settings lets you edit your name, username, mobile number, role-specific ID, class/course, and semester, and change your password after confirming the current one. Google accounts can add a mobile number later, and deletion has a 7-day grace period during which signing in restores the account.
- **Demo workspace** with realistic ECE sample data for exploring every screen without setup.
- **Polished UI shell** with a persistent grouped sidebar, mobile drawer, sticky top bar, notifications, help, profile menu, and `⌘K` / `Ctrl+K` command palette.
- **Floating AI study assistant** available on student pages, with cited answers and a link to the full chat view.
- **Teacher classes** with generated join codes. Students enter the code in Settings; teachers see only class-wide topic averages, weak/medium/strong counts, exam frequency, and revision priorities.
- **Settings page** for editing your profile and password, joining a class (students), learning preferences, demo reset, sign-out, and account deletion with a 7-day restore window.

## Roadmap (later additions)

These ideas are supported by the product direction but are not part of the current build:

- Parent views
- Multiple subjects in one workspace
- Revision reminders
- Connections to school systems

## Screenshots

These screenshots show the seeded ECE demo workspace. The [live demo](https://gapfinder-ai-alpha.vercel.app) shows the current interface.

<a href="docs/screenshots/dashboard.png"><img src="docs/screenshots/dashboard.png" alt="Overview dashboard" width="420"></a>
<a href="docs/screenshots/gap-report.png"><img src="docs/screenshots/gap-report.png" alt="Gap Report diagnosis" width="420"></a>
<a href="docs/screenshots/progress.png"><img src="docs/screenshots/progress.png" alt="Progress analytics" width="420"></a>
<a href="docs/screenshots/login.png"><img src="docs/screenshots/login.png" alt="Sign in screen" width="420"></a>

## How it works

```mermaid
flowchart LR
    A[Uploaded syllabus, notes, past papers] --> B[Extract text with page metadata]
    B --> C[Chunk text with overlap]
    C --> D[(Stored material text)]
    D --> E[TF-IDF plus optional embedding search and rank fusion]
    E --> F[Top-k relevant chunks]
    F --> G[Gemini with strict context-only prompt]
    G --> H[Quiz questions, explanations, revision plans, answers with citations]
```

Retrieval and generation are deliberately separated: the model never queries the database itself. Retrieved chunks are passed into the prompt as text, and the prompt forbids using outside knowledge. RAG is the grounding layer behind cited explanations and generated questions; the study workflow built on top of it is **diagnostic quiz → gap report → revision plan → progress analytics**.

Diagnosis is evidence-based rather than a percentage quiz score. Gap analysis blends the latest attempt with recency-weighted history, reports confidence and attempted/unanswered counts, and prevents one good attempt from erasing an established weakness. Revision plans are validated against the exact daily time budget and refreshed after each quiz; invalid AI output or an AI outage falls back to a deterministic planner. See [docs/API.md](docs/API.md) for field-level details and schema compatibility.

### Knowledge mapping and examination history

Upload syllabi, notes, textbooks and question papers under their respective categories. Open **Topic map → Sources & edit** to review a label, move it under a different parent or merge a duplicate. **Past papers → Correct mapping** supports multiple topics or an empty selection. A concept with no supporting notes is missing study material, not necessarily a knowledge gap. Diagnostic status still comes from completed quizzes.

`syllabus.py` processes the complete extracted text in batches. It reads structured labels, lists and Markdown headings locally and accepts only source spans from Gemini. Normalized paths identify nodes independently of database row numbers. `exams.py` parses paper headers, question numbers and parts from the original extracted page sequence, avoiding duplicate counts from overlapping search windows. `knowledge.py` combines those records with indexed notes and textbooks, then refreshes the flat diagnostic topic view. The UI distinguishes historical evidence from predictions.

Startup creates an additive `knowledge_maps` table with a versioned JSON snapshot per user. It stores extracted records, cached phrase vectors, source links, corrections and calculated statistics. Existing databases keep their topic and quiz rows. Use **Rebuild map** once for pre-existing syllabi and papers. No additional infrastructure, keys or packages are required. With Gemini configured, batches of syllabus lines and new labels/question text are sent to the provider. Without it, heading rules and normalized phrase matches still work.

Review ambiguous matches and OCR output before relying on statistics. Nonstandard layouts, tables, handwritten marks, unlabeled lists and multipart questions can be missed or misclassified. Semantic similarity is not proof of equivalence. Per-user snapshots and pairwise comparisons are intended for course-sized collections. See [API details](docs/API.md) for counting rules.

### Retrieval and deployment

`init_db()` creates `material_indexes` alongside existing tables on SQLite and PostgreSQL. The database user needs table creation permission on first startup. Each document stores chunk text, term counts and normalized vectors in SQL JSON. A unique owner/content hash prevents duplicate uploads. Existing materials remain searchable by keyword; use **Retry semantic indexing** to persist their indexes without uploading again.

Gemini's text embedding API avoids packaging local model weights and inference runtimes on Vercel. A local encoder could suit an offline server and pgvector could reduce large-corpus search costs; here we scan one student's filtered indexes in memory. No separate reranker is enabled without measured benefit. Gemini receives document chunks and queries for embeddings, images or rendered pages for OCR and syllabus text for parsing. A separate system instruction treats documents as untrusted. Source-number and vocabulary checks cannot guarantee factual entailment or perfect resistance to prompt injection.

| Optional API environment variable | Default | Purpose |
| --- | --- | --- |
| `RAG_EMBEDDING_MODEL` | `gemini-embedding-001` | Text model supporting retrieval task types and 768 dimensions. Empty disables embeddings. Reindex after changing models. |
| `RAG_CHUNK_SIZE`, `RAG_CHUNK_OVERLAP` | `800`, `150` | Character target and overlap for new text. Overlap is limited to half the target. |
| `RAG_KEYWORD_MIN`, `RAG_SEMANTIC_MIN` | `0.02`, `0.65` | Minimum TF-IDF and embedding cosine scores. |
| `RAG_CANDIDATES`, `RAG_RRF_K` | `24`, `60` | Candidates per channel (at least the requested count) and reciprocal-rank offset. |
| `GAP_TEST_DATABASE_URL` | unset | Tests only: disposable PostgreSQL URL (`postgresql+psycopg://…`) with schema creation privileges. Otherwise tests use temporary SQLite. |

`GEMINI_API_KEY` enables embeddings, generation and OCR. Text uploads and keyword retrieval work offline. PDFium (`pypdfium2`) and Pillow render scans and verify images. OCR runs on pages without extracted text. Mixed pages, equations and table layouts may need manual verification. Office archives expanding beyond 100 MB are rejected. Gemini calls have a 15-second timeout and at most two attempts per request. Large scans or many batches may exceed serverless limits. Uploads run synchronously with byte progress and an indeterminate processing stage.

## Technology stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, Vite 6, Tailwind CSS 4, React Router 7, Axios, Recharts, React Markdown, Lucide icons |
| Backend | Python, Flask, Flask-CORS, Flask-SQLAlchemy |
| Databases | PostgreSQL in production, SQLite for local development; per-document SQL indexes |
| AI | Google Gemini 3.5 Flash Lite via `google-genai` |
| Document parsing | pdfplumber, pypdf, python-docx, python-pptx, and Gemini Vision for image transcription |
| Hosting | Vercel Services — Vite frontend at the root, Flask API in `api/` |
| CI | GitHub Actions — frontend build, Python syntax check, backend tests |

## Getting started

Prerequisites for the UI demo: **Node.js 20+ only**. For live material processing and AI generation, also install Python 3.10+ and set a [Google Gemini API key](https://aistudio.google.com/apikey). Retrieval works without a key, but generation does not.

If you only want to explore the interface, skip to [step 2](#2-run-the-web-app) and choose **Continue as demo student**.

### 1. Configure and run the API (optional for the demo)

```bash
python -m venv venv
# Windows
venv\Scripts\activate
# macOS / Linux
source venv/bin/activate

pip install -r api/requirements-dev.txt
cp .env.example .env      # Windows: copy .env.example .env
```

Edit `.env` and set `GEMINI_API_KEY`, replace `SECRET_KEY` with a random value (`python -c "import secrets; print(secrets.token_hex(32))"`), and set `CORS_ORIGINS` for your frontend origin. Then start the API:

```bash
python api/app.py
```

The API listens on `http://localhost:5000`. It creates `api/gapfinder.db` and `api/uploads/` on first run; both are local runtime data and are ignored by Git.

### 2. Run the web app

In a second terminal:

```bash
npm ci
npm run dev
```

The app opens at `http://localhost:5173` and proxies `/api` requests to the Flask server. Choose **Continue as demo student** for the full ECE dataset; the live API is only needed for your own accounts and documents. Account creation signs you in directly, and Google sign-in can be enabled with an OAuth client ID.

### 3. Verify your setup

```bash
npm run build   # UI-only verification
npm run check   # backend tests + frontend build; requires Python
```

`npm run check` mirrors CI and therefore needs Python installed. UI-only changes can be verified with `npm run build`.

## Documentation

- [API reference](docs/API.md) — endpoints, authentication, and the frontend demo adapter
- [Contributing](CONTRIBUTING.md) — local workflow and pull request checklist
- [Security policy](SECURITY.md) — private vulnerability reporting and data handling

## Data privacy

This repository contains source code and illustrative screenshots only. It contains no API keys, passwords, or personal data. Uploaded files, local databases, and the local retrieval cache are created at runtime and excluded from version control. **Settings → Delete account** deactivates a live account immediately and schedules permanent removal after 7 days: uploads, extracted text, topic maps, quizzes, progress, revision plans, and local retrieval cache stay intact during the grace period, and signing in again restores access. After the deadline, the next API request purges the account and its data. In demo mode, deletion clears the demo profile and saved demo changes from this browser immediately. Demo mode stores only seeded sample data in browser `localStorage` (`gapfinder-demo-mode`, `gapfinder-demo-state-v1`, `gapfinder-demo-user-v1`, and `gapfinder-demo-registration-v1`). A real sign-in always takes priority over a stale demo flag, so a signed-in account is never replaced by sample data. Use **Settings → Reset demo data** in demo mode to restore the original dataset; the control is not shown in a live account. The app is intended for educational study material; do not upload sensitive or identifiable documents.

See [SECURITY.md](SECURITY.md) to report a vulnerability privately.

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, checks, and the pull request process.

## License

Released under the MIT License. See [LICENSE](LICENSE).
