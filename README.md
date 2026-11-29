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
  <a href="api/requirements.txt"><img src="https://img.shields.io/badge/python-3.10%2B-3776AB?logo=python&amp;logoColor=white" alt="Python 3.10+"></a>
  <a href="package.json"><img src="https://img.shields.io/badge/react-19-61DAFB?logo=react&amp;logoColor=black" alt="React 19"></a>
</p>

**Live demo:** [gapfinder-ai-alpha.vercel.app](https://gapfinder-ai-alpha.vercel.app)

An AI-powered diagnostic study tool that finds what a student does not know and turns those gaps into a personalized revision plan.

GapFinder AI reads the material a student already has (syllabus, notes, past papers), builds a topic map, generates a diagnostic quiz grounded in that material, classifies weak and strong topics, and produces a day-by-day study plan. Answers and explanations are generated with retrieval-augmented generation (RAG) and cite the uploaded source.

## Why it exists

A student cannot ask about a gap they do not know they have. Instead of waiting for questions, GapFinder AI tests the student against their own course material, locates the weak spots, and recommends what to study next.

```
Upload material -> Build topic map -> Diagnostic quiz -> Gap report -> Revision plan -> Re-test
```

## Try it

- **Explore instantly:** open the [live demo](https://gapfinder-ai-alpha.vercel.app) and choose **Continue as demo student**. No account or API key is needed; the demo uses seeded sample data.
- **Use your own material:** create a free account on the demo, upload a syllabus and notes, and generate a quiz from your own content. Do not upload sensitive or identifiable documents.

## At a glance

| | |
| --- | --- |
| **Input** | PDF, DOCX, PPTX, TXT, MD, PNG, and JPG/JPEG files up to 10 MB |
| **Output** | Topic map, diagnostic quiz, gap report, revision plan, and cited explanations |
| **Grounding** | TF-IDF retrieval over the student's own material; Gemini receives only retrieved chunks |
| **Hosting** | Vite frontend and Flask API on Vercel, with Postgres in production |

## Features

- **Material upload** for PDF, DOCX, PPTX, TXT, MD, PNG, and JPG/JPEG files up to 10 MB, categorized as syllabus, notes, or past paper.
- **Automatic topic map** extracted from an uploaded syllabus.
- **Grounded diagnostic quizzes** with multiple-choice questions generated from retrieved source chunks.
- **Gap report** classifying topics as weak, medium, or strong, with exam-frequency weighting.
- **Personalized revision plan** based on gap priority and the learner's available days and hours.
- **Explain Topic** chat that answers only from uploaded material, with source citations.
- **Progress dashboard** with quiz score trends and per-topic improvement charts.
- **Account system** with real sign-up/sign-in and saved materials, quizzes, and plans.
- **Demo workspace** with realistic sample data for exploring the full workflow without setup.

## Screenshots

Screenshots below use illustrative sample data.

<a href="docs/screenshots/dashboard.png"><img src="docs/screenshots/dashboard.png" alt="Dashboard" width="420"></a>
<a href="docs/screenshots/progress.png"><img src="docs/screenshots/progress.png" alt="Progress analytics" width="420"></a>
<a href="docs/screenshots/login.png"><img src="docs/screenshots/login.png" alt="Sign in" width="420"></a>

## How it works

```mermaid
flowchart LR
    A[Uploaded syllabus, notes, past papers] --> B[Extract text with page metadata]
    B --> C[Chunk text with overlap]
    C --> D[(Stored material text)]
    D --> E[TF-IDF similarity search]
    E --> F[Top-k relevant chunks]
    F --> G[Gemini with strict context-only prompt]
    G --> H[Quiz questions, explanations, revision plans, answers with citations]
```

Retrieval and generation are deliberately separated: the model never queries the database itself. Retrieved chunks are passed into the prompt as text, and the prompt forbids using outside knowledge. See [Architecture](docs/ARCHITECTURE.md) for the full design and tradeoffs.

## Technology stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, Vite, Tailwind CSS 4, React Router, Axios, Recharts, React Markdown |
| Backend | Python, Flask, Flask-CORS, Flask-SQLAlchemy |
| Databases | Postgres in production, SQLite for local development; TF-IDF retrieval over stored material text |
| AI | Google Gemini 3.5 Flash Lite via `google-genai` |
| Document parsing | pdfplumber, pypdf, python-docx, python-pptx, and Gemini Vision for image transcription |
| Hosting | Vercel Services — Vite frontend at the root, Flask API in `api/` |
| CI | GitHub Actions — frontend build, Python syntax check, backend tests |

## Getting started

Prerequisites: Python 3.10+, Node.js 20+, and a [Google Gemini API key](https://aistudio.google.com/apikey) for AI generation. Retrieval works without a key.

### 1. Configure and run the API

```bash
python -m venv venv
# Windows
venv\Scripts\activate
# macOS / Linux
source venv/bin/activate

pip install -r api/requirements-dev.txt
cp .env.example .env      # Windows: copy .env.example .env
```

Edit `.env` and set `GEMINI_API_KEY`, then start the API:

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

The app opens at `http://localhost:5173` and proxies `/api` requests to the Flask server.

### 3. Windows quick start

After completing the one-time setup above:

```powershell
.\scripts\start.ps1
```

Or double-click `scripts\start.bat`. Both servers start together; closing the web server stops the API.

### 4. Verify your setup

```bash
npm run check
```

This runs the backend tests and a production frontend build, matching what CI checks.

## Documentation

- [Architecture](docs/ARCHITECTURE.md) — retrieval/generation boundary, storage, and tradeoffs
- [API reference](docs/API.md) — endpoints and authentication
- [Deployment](docs/DEPLOYMENT.md) — Vercel Services, environment variables, and production notes
- [Contributing](CONTRIBUTING.md) — local workflow and pull request checklist
- [Security policy](SECURITY.md) — private vulnerability reporting and data handling

## Project structure

```text
.
├── .github/
│   ├── ISSUE_TEMPLATE/         # Bug report and feature request forms
│   ├── workflows/ci.yml        # Build, syntax check, and tests
│   ├── dependabot.yml
│   └── PULL_REQUEST_TEMPLATE.md
├── api/                        # Flask backend (Vercel service)
│   ├── app.py                  # Entrypoint and API routes
│   ├── requirements.txt        # Runtime dependencies
│   ├── requirements-dev.txt    # Runtime + pytest
│   └── server/
│       ├── models.py
│       └── services/
│           ├── rag_engine.py    # Extraction, chunking, retrieval, generation
│           ├── quiz_engine.py   # Quiz generation and answer evaluation
│           └── gap_analyzer.py  # Gap scoring, planning, progress aggregation
├── docs/                       # Architecture, API, deployment, and screenshots
├── src/
│   ├── api.js                  # Axios client
│   ├── components/             # Shared UI and layout
│   ├── contexts/AuthContext.jsx
│   ├── data/                   # Seeded demo data and demo API
│   └── pages/                  # Dashboard, upload, quiz, reports, chat, progress
├── tests/                      # Backend tests
├── scripts/                    # Local launchers and cross-platform checks
├── .editorconfig
├── .env.example
├── vercel.json
└── README.md
```

## Data privacy

This repository contains source code and illustrative screenshots only. It contains no API keys, passwords, or personal data. Uploaded files, local databases, and the local retrieval cache are created at runtime and excluded from version control. The app is intended for educational study material; do not upload sensitive or identifiable documents.

See [SECURITY.md](SECURITY.md) to report a vulnerability privately.

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, checks, and the pull request process.

## License

Released under the MIT License. See [LICENSE](LICENSE).
