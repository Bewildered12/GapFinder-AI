# Contributing to GapFinder AI

Thanks for your interest in improving GapFinder AI. This project is meant to be approachable, so small fixes and documentation improvements are welcome.

## Ground rules

- Keep generated answers grounded in uploaded material. The model must receive only retrieved chunks and cite its sources.
- Never commit API keys, passwords, databases, uploaded documents, or generated build output.
- Keep pull requests focused. Open a separate PR for unrelated changes.

## Local setup

Prerequisites: Python 3.10+, Node.js 18+, and a [Google Gemini API key](https://aistudio.google.com/apikey).

```bash
pip install -r api/requirements-dev.txt
npm install
cp .env.example .env   # Windows: copy .env.example .env
```

Set `GEMINI_API_KEY` in `.env`. AI generation needs the key; local TF-IDF retrieval does not.

Run the backend and frontend in separate terminals:

```bash
python api/app.py
npm run dev
```

On Windows you can also run `.\scripts\start.ps1` or double-click `scripts\start.bat` after setup.

## Before opening a pull request

```bash
python -m compileall -q api tests
pytest -q tests
npm run build
```

CI runs the same checks on pushes to `main` and on pull requests.

## Pull request process

1. Fork the repository and create a short-lived branch.
2. Describe the problem and the change in the PR template.
3. Link the relevant issue, if there is one.
4. Update the README when setup, behavior, or architecture changes.
5. Wait for CI to pass before requesting review.

## Reporting bugs and requesting features

Use the issue templates. Include reproducible steps and remove sensitive data from logs and screenshots. Report security vulnerabilities privately through the [security policy](SECURITY.md), not a public issue.

By contributing, you agree that your contributions are licensed under the MIT License.
