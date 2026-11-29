# Contributing to GapFinder AI

Thanks for your interest in improving GapFinder AI. This project is meant to be approachable, so small fixes and documentation improvements are welcome.

## Ground rules

- Keep generated answers grounded in uploaded material. The model must receive only retrieved chunks and cite its sources.
- Keep UI changes consistent with the Tailwind 4 tokens and shared primitives in `src/index.css` and `src/components/ui.jsx`.
- Never commit API keys, passwords, databases, uploaded documents, or generated build output.
- Keep pull requests focused. Open a separate PR for unrelated changes.

## Local setup

Prerequisites for UI work: **Node.js 20+**. For full-stack work, also install Python 3.10+ and get a [Google Gemini API key](https://aistudio.google.com/apikey).

```bash
npm ci
npm run dev
```

Open `http://localhost:5173` and choose **Continue as demo student**. The demo workspace uses local ECE sample data, so no `.env` file, backend, or API key is required to work on the interface.

For live account, upload, and AI features, set up the API in a second terminal:

```bash
pip install -r api/requirements-dev.txt
cp .env.example .env   # Windows: copy .env.example .env
python api/app.py
```

Set `GEMINI_API_KEY` in `.env`. AI generation needs the key; local TF-IDF retrieval does not. OTP verification is paused in the UI, but the endpoints can still be tested by setting `ALLOW_DEV_OTP=true` locally. For Google sign-in, set `GOOGLE_CLIENT_ID` on the API and `VITE_GOOGLE_CLIENT_ID` for the frontend build with the same OAuth client ID; see [Google sign-in](docs/GOOGLE_SIGNIN.md). On Windows you can also run `.\scripts\start.ps1` or double-click `scripts\start.bat` to start both servers together.

## UI conventions

- Define colours, fonts, and status semantics once in `src/index.css`; avoid one-off hex values in page components.
- Use `Card`, `PageHeader`, `SectionHeader`, `StatusBadge`, `ProgressBar`, and the state components from `src/components/ui.jsx`.
- Keep the shell in `Layout.jsx`; new protected screens should appear in both `navGroups` and `pageTitles`.
- Route every data call through `src/api.js` so demo and live modes stay symmetrical.
- Include loading, empty, error, and success states in the same change as the feature.
- Check desktop, tablet, and mobile widths before opening a PR. The [UI design system](docs/UI.md) documents the tokens and patterns.

## Before opening a pull request

For UI-only changes:

```bash
npm run build
```

For full-stack changes, also run the backend checks:

```bash
python -m compileall -q api tests
python -m pytest -q tests
```

`npm run check` runs the backend tests and frontend build together but requires Python. On Windows, if `pytest` is not on `PATH`, use `node scripts/run-pytest.mjs` for the backend portion. CI runs the complete set on pushes to `main` and on pull requests.

## Pull request process

1. Fork the repository and create a short-lived branch.
2. Describe the problem and the change in the PR template.
3. Link the relevant issue, if there is one.
4. Update the README or docs when setup, behavior, architecture, or UI patterns change.
5. For UI changes, include before/after screenshots or note the responsive widths and states you checked.
6. Wait for CI to pass before requesting review.

## Reporting bugs and requesting features

Use the issue templates. Include reproducible steps and remove sensitive data from logs and screenshots. Report security vulnerabilities privately through the [security policy](SECURITY.md), not a public issue.

By contributing, you agree that your contributions are licensed under the MIT License.
