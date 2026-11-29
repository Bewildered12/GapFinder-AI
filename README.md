# GapFinder AI

![Python](https://img.shields.io/badge/Python-3.10%2B-3776AB?logo=python&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Stack](https://img.shields.io/badge/stack-Flask%20%2B%20Vite-blue)
![CI](https://github.com/Bewildered12/GapFinder-AI/actions/workflows/ci.yml/badge.svg)
![License](https://img.shields.io/badge/license-MIT-green)

An AI-powered diagnostic study tool that finds what a student does not know and turns those gaps into a personalized revision plan.

GapFinder AI reads the material a student already has (syllabus, notes, past papers), builds a topic map, generates a diagnostic quiz grounded in that material, classifies weak and strong topics, and produces a day-by-day study plan. Answers and explanations are generated with retrieval-augmented generation (RAG) and cite the uploaded source.

## Why it exists

A student cannot ask about a gap they do not know they have. Instead of waiting for questions, GapFinder AI tests the student against their own course material, locates the weak spots, and recommends what to study next.

Core loop:

```
Upload material -> Build topic map -> Diagnostic quiz -> Gap report -> Revision plan -> Re-test
```

## Features

- **Material upload** for PDF, TXT, and MD files, categorized as syllabus, notes, or past paper.
- **Automatic topic map** extracted from an uploaded syllabus.
- **Grounded diagnostic quizzes** with multiple-choice questions generated from retrieved source chunks.
- **Gap report** classifying topics as weak, medium, or strong, with exam-frequency weighting.
- **Personalized revision plan** based on gap priority and the learner's available days and hours.
- **Explain Topic** chat that answers only from uploaded material, with source citations.
- **Progress dashboard** with quiz score trends and per-topic improvement charts.
- **Account system** with real sign-up/sign-in and saved materials, quizzes, and plans.
- **Grounded generation**: the language model receives only retrieved chunks and is instructed to cite them.

## Screenshots

Screenshots below show the application with illustrative sample data.

### Sign in and registration

![Login screen](docs/screenshots/login.png)

### Dashboard and guided learning workflow

![Dashboard](docs/screenshots/dashboard.png)

### Progress analytics

![Progress dashboard](docs/screenshots/progress.png)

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

Retrieval and generation are deliberately separated: the model never queries the database itself. Retrieved chunks are passed into the prompt as text, and the prompt forbids using outside knowledge.

## Technology stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, Vite, Tailwind CSS 4, React Router, Axios, Recharts, React Markdown |
| Backend | Python, Flask, Flask-CORS, Flask-SQLAlchemy |
| Databases | Postgres in production, SQLite for local development; TF-IDF retrieval over stored material text |
| AI | Google Gemini 3.5 Flash Lite via `google-generativeai` |
| Document parsing | pdfplumber and PyPDF2 |
| Hosting | Vercel Services — Vite frontend at the root, Flask API in `api/` |

## Getting started

### Prerequisites

- Python 3.10 or newer
- Node.js 18 or newer
- A Google Gemini API key ([create one here](https://aistudio.google.com/apikey))

### 1. Configure and run the API

```bash
python -m venv venv
# Windows
venv\Scripts\activate
# macOS / Linux
source venv/bin/activate

pip install -r api/requirements.txt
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
npm install
npm run dev
```

The app opens at `http://localhost:5173` and proxies `/api` requests to the Flask server.

### 3. Windows quick start

After completing the one-time setup above:

```powershell
.\scripts\start.ps1
```

Or double-click `scripts\start.bat`. Both servers start together; closing the web server stops the API.

### Deploy to Vercel

The repository uses Vercel Services: the Vite app is served from the project root and the Flask API runs from `api/`. Requests to `/api/*` go to the backend; everything else goes to the frontend.

Set these environment variables on the Vercel project (Production, Preview, and Development as needed):

- `DATABASE_URL` — Postgres connection string from Neon, Supabase, or Vercel Marketplace
- `SECRET_KEY` — a long random string (must stay stable across deployments)
- `GEMINI_API_KEY` — Google Gemini API key
- `CORS_ORIGINS` — your Vercel domain, e.g. `https://gapfinder-ai-alpha.vercel.app`

Deploy with `npx vercel --prod`, or connect the GitHub repository in the Vercel dashboard for automatic deploys on every push.

### Configuration

| Variable | Required | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | For AI features | Google Gemini API key. TF-IDF retrieval works without it, but generation needs it. |
| `SECRET_KEY` | In production | Flask session signing key. Generate with `python -c "import secrets; print(secrets.token_hex(32))"`. |
| `DATABASE_URL` | In production | Postgres connection URL. When set, accounts and materials are stored there instead of local SQLite. |
| `CORS_ORIGINS` | No | Comma-separated allowed origins for credentialed requests. Defaults to the local Vite dev server. |

## Usage

1. Create an account with **Sign up** (username, email, and a password of at least 8 characters), then sign in with your username or email.
2. Upload a syllabus and select **Syllabus**; the topic map is generated automatically.
3. Upload lecture notes and past papers for grounding and exam-frequency signals.
4. Generate a diagnostic quiz and answer the questions.
5. Open the gap report to see weak, medium, and strong topics.
6. Generate a revision plan by choosing the number of days and daily study hours.
7. Ask follow-up questions in **Explain Topic**; answers include source citations.
8. Re-test later and track improvement on the progress dashboard.

## API overview

All endpoints are prefixed with `/api`. Session authentication is required except for health and info endpoints.

| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/auth/register` | Create an account |
| `POST` | `/auth/login` | Log in |
| `POST` | `/auth/logout` | Log out |
| `GET` | `/auth/me` | Current user |
| `POST` | `/materials/upload` | Upload and index a document |
| `GET` | `/materials` | List uploaded documents |
| `DELETE` | `/materials/<id>` | Delete a document |
| `GET` | `/topic-map` | Get the topic hierarchy |
| `POST` | `/topic-map/rebuild` | Rebuild the topic map from the syllabus |
| `POST` | `/quiz/generate` | Generate a grounded quiz |
| `POST` | `/quiz/<id>/submit` | Submit answers and score them |
| `GET` | `/quiz/history` | List quiz attempts |
| `GET` | `/gap-report` | Latest gap analysis |
| `GET` / `POST` | `/revision-plan` | Read or create a revision plan |
| `POST` | `/explain` | Answer a question from uploaded material |
| `GET` | `/progress` | Progress statistics and history |
| `GET` | `/health` | Health check |
| `GET` | `/rag-info` | Description of the RAG architecture |

## Project structure

```
.
├── .github/workflows/ci.yml   # Frontend build and Python syntax checks
├── api/                       # Flask backend (Vercel service)
│   ├── app.py                 # Entrypoint and API routes
│   ├── requirements.txt       # Python dependencies
│   └── server/
│       ├── __init__.py
│       ├── models.py          # SQLAlchemy models
│       └── services/
│           ├── __init__.py
│           ├── rag_engine.py    # Extraction, chunking, retrieval, generation
│           ├── quiz_engine.py   # Quiz generation and answer evaluation
│           └── gap_analyzer.py  # Gap scoring, planning, progress aggregation
├── docs/screenshots/          # README screenshots
├── scripts/                   # Local development launchers
├── src/
│   ├── main.jsx
│   ├── App.jsx                # Routes and protected routes
│   ├── index.css              # Tailwind styles
│   ├── api.js                 # Axios API client
│   ├── components/
│   │   └── Layout.jsx
│   ├── contexts/
│   │   └── AuthContext.jsx
│   └── pages/                 # Dashboard, upload, topic map, quiz, reports, chat, progress
├── .env.example               # Configuration template
├── .gitignore
├── LICENSE
├── README.md
├── index.html                 # Web app HTML entry
├── package.json               # Web app dependencies and scripts
├── package-lock.json
├── vercel.json                # Vercel Services routing
└── vite.config.js             # Dev server and /api proxy
```

## Data privacy

This repository contains source code and illustrative screenshots only. It contains no API keys, passwords, or personal data. The application is intended for educational study material; do not upload sensitive or identifiable documents. Uploaded files, local databases, and the local retrieval cache are created at runtime and excluded from version control.

## Contributing

1. Fork the repository and create a feature branch.
2. Keep changes focused and add tests where practical.
3. Run `python -m py_compile api/app.py api/server/*.py api/server/services/*.py` and `npm run build` before opening a pull request.
4. Never commit `.env`, uploaded documents, databases, or generated build output.

## License

Released under the MIT License. See [LICENSE](LICENSE).
