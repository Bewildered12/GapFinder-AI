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

> **Don't Study Everything. Study What You're Missing.**

An AI-powered diagnostic study tool that finds what a student does not know and turns those gaps into a personalized revision plan.

GapFinder AI reads the material a student already has (syllabus, notes, past papers), builds a topic map, generates a diagnostic quiz grounded in that material, classifies weak and strong topics, and produces a day-by-day study plan. Answers and explanations are generated with retrieval-augmented generation (RAG) and cite the uploaded source.

## Why it exists

A student cannot ask about a gap they do not know they have. Instead of waiting for questions, GapFinder AI tests the student against their own course material, locates the weak spots, and recommends what to study next.

```
Upload material -> Build topic map -> Diagnostic quiz -> Gap report -> Revision plan -> Re-test
```

## Try it

- **Explore instantly:** open the [live demo](https://gapfinder-ai-alpha.vercel.app) and choose **Continue as demo student**. No account, backend, or API key is needed; the demo runs on seeded ECE sample data in your browser.
- **Explore locally:** run `npm ci && npm run dev`, then choose **Continue as demo student** at `http://localhost:5173`.
- **Use your own material:** run the Flask API, create an account with your name, username, mobile number, email, password, and confirmation, or use Google sign-in. Upload a syllabus and notes to generate grounded quizzes and explanations. OTP verification is paused in the UI; Google sign-in uses OAuth when configured and opens a demo Google profile otherwise. Do not upload sensitive or identifiable documents.

## At a glance

| | |
| --- | --- |
| **Input** | PDF, DOCX, PPTX, TXT, MD, PNG, and JPG/JPEG files up to 10 MB |
| **Output** | Upload analysis summary, topic map, diagnostic quiz, gap report, revision plan, and cited explanations |
| **Grounding** | TF-IDF retrieval over the student's own material; Gemini receives only retrieved chunks |
| **Interface** | Light-theme responsive workspace with grouped navigation, command palette, interactive charts, and explicit loading, empty, error, and success states |
| **Demo mode** | Full ECE sample dataset persisted in `localStorage`; resettable from Settings |
| **Hosting** | Vite frontend and Flask API on Vercel, with Postgres in production |

## Features

- **Material upload** for PDF, DOCX, PPTX, TXT, MD, PNG, and JPG/JPEG files up to 10 MB, categorized as syllabus, notes, or past paper, with a post-upload analysis card showing pages, topics, and chunks.
- **Automatic topic map** with subject → chapter → topic → subtopic hierarchy and mastery indicators.
- **Grounded diagnostic quizzes** with mixed question types, explanations, and source citations.
- **Signature gap report** that ranks topics by weakness and exam frequency, explains *why* each topic is at risk, and recommends the next action.
- **Personalized revision plan** with day-by-day sessions, priority labels, and completion tracking.
- **Explain Topic** chat that answers only from uploaded material and shows grounded sources or a clear "not found" state.
- **Progress analytics** with interactive score trends, topic-level movement, and attempt history.
- **Account system** with full profile sign-up, Google sign-in, and saved materials, quizzes, and plans.
- **Demo workspace** with realistic ECE sample data for exploring every screen without setup.
- **Polished UI shell** with a persistent grouped sidebar, mobile drawer, sticky top bar, notifications, help, profile menu, and `⌘K` / `Ctrl+K` command palette.
- **Consistent design system** with reusable cards, badges, progress rings, tabs, modals, toasts, skeletons, and empty states.
- **Settings page** for profile context, learning preferences, demo reset, and sign-out.

## Screenshots

These screenshots are captured from the current interface using the seeded ECE demo workspace. The [live demo](https://gapfinder-ai-alpha.vercel.app) remains the authoritative view.

<a href="docs/screenshots/dashboard.png"><img src="docs/screenshots/dashboard.png" alt="Overview dashboard" width="420"></a>
<a href="docs/screenshots/gap-report.png"><img src="docs/screenshots/gap-report.png" alt="Gap Report diagnosis" width="420"></a>
<a href="docs/screenshots/progress.png"><img src="docs/screenshots/progress.png" alt="Progress analytics" width="420"></a>
<a href="docs/screenshots/login.png"><img src="docs/screenshots/login.png" alt="Sign in screen" width="420"></a>

## Interface and design system

- **Palette:** navy `#172554`, indigo `#6366F1`, lavender `#EEF2FF`, canvas `#F8FAFC`; weak / medium / strong use `#EF4444`, `#F59E0B`, and `#10B981`.
- **Typography:** Inter with tight headings and tabular numerals for scores and dates.
- **Shell:** grouped left navigation (Workspace, Diagnose, Improve), mobile drawer, and a sticky top bar with search, notifications, help, and profile menus.
- **Authentication:** responsive sign-in, direct account creation, and Google sign-in as one option alongside email and the demo workspace.
- **Page rhythm:** kicker → title → subtitle → actions, followed by card-based sections with restrained shadows and borders.
- **States:** skeleton loading, thoughtful empty states, error toasts, and success confirmations are built into the shared component layer.
- **Data visualisation:** Recharts powers score trends and topic movement; status colors and progress rings make severity scannable at a glance.
- **Responsive:** desktop dashboards collapse to tablet grids and then to a single-column mobile layout without hiding core actions.

See the [UI design system](docs/UI.md) for tokens, components, routes, and extension notes.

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

On the client, `src/api.js` is the single boundary between screens and data. In demo mode it transparently swaps Flask calls for an in-browser adapter that mirrors the same response shapes, so the entire UI works without a server or Gemini key. The signature flow is **diagnostic quiz → gap report → revision plan → progress analytics**.

## Technology stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, Vite 6, Tailwind CSS 4, React Router 7, Axios, Recharts, React Markdown, Lucide icons |
| Backend | Python, Flask, Flask-CORS, Flask-SQLAlchemy |
| Databases | Postgres in production, SQLite for local development; TF-IDF retrieval over stored material text |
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

The app opens at `http://localhost:5173` and proxies `/api` requests to the Flask server. Choose **Continue as demo student** for the full ECE dataset; the live API is only needed for your own accounts and documents. Account creation now signs you in immediately; OTP endpoints remain available in the API but are not shown in the UI. See [Google sign-in](docs/GOOGLE_SIGNIN.md) to enable the OAuth button.

### 3. Windows quick start

After completing the one-time setup above:

```powershell
.\scripts\start.ps1
```

Or double-click `scripts\start.bat`. Both servers start together; closing the web server stops the API.

### 4. Verify your setup

```bash
npm run build   # UI-only verification
npm run check   # backend tests + frontend build; requires Python
```

`npm run check` mirrors CI and therefore needs Python installed. UI-only changes can be verified with `npm run build`. On Windows, if `pytest` is not on `PATH`, `node scripts/run-pytest.mjs` tries `py -3` and then `python`.

## Documentation

- [UI design system](docs/UI.md) — palette, components, routes, responsive behavior, and demo mode
- [Architecture](docs/ARCHITECTURE.md) — retrieval/generation boundary, storage, frontend structure, and tradeoffs
- [API reference](docs/API.md) — endpoints, authentication, and the frontend demo adapter
- [Google sign-in](docs/GOOGLE_SIGNIN.md) — OAuth client setup, environment variables, and demo fallback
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
├── docs/                       # UI, architecture, API, deployment, and screenshots
├── src/
│   ├── api.js                  # Live API client + demo adapter switch
│   ├── components/
│   │   ├── ui.jsx              # Cards, badges, progress, tabs, modals, toasts, states
│   │   └── Layout.jsx          # Sidebar, top bar, command palette, mobile drawer
│   ├── contexts/AuthContext.jsx
│   ├── data/
│   │   ├── demoData.js         # Seeded ECE student, syllabus, attempts, chat
│   │   └── demoApi.js          # localStorage-backed demo endpoints
│   └── pages/                  # Ten screens incl. gap report and settings
├── tests/                      # Backend tests
├── scripts/                    # Local launchers and cross-platform checks
├── .editorconfig
├── .env.example
├── vercel.json
└── README.md
```

## Data privacy

This repository contains source code and illustrative screenshots only. It contains no API keys, passwords, or personal data. Uploaded files, local databases, and the local retrieval cache are created at runtime and excluded from version control. Demo mode stores only seeded sample data in browser `localStorage` (`gapfinder-demo-mode`, `gapfinder-demo-state-v1`, `gapfinder-demo-user-v1`, and `gapfinder-demo-registration-v1`); use **Settings → Reset demo data** to clear saved demo changes. The app is intended for educational study material; do not upload sensitive or identifiable documents.

See [SECURITY.md](SECURITY.md) to report a vulnerability privately.

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, checks, and the pull request process.

## License

Released under the MIT License. See [LICENSE](LICENSE).
