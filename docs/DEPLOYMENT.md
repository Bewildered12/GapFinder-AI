# Deployment

The production app runs on Vercel Services:

- **Frontend**: the Vite app at the repository root
- **Backend**: the Flask API in `api/`
- **Database**: Postgres (Neon, Supabase, or Vercel Marketplace)

`vercel.json` routes `/api/*` to the backend and all other paths to the frontend. The API entrypoint is `api/app.py`, which exposes the Flask `app` object.

## Frontend build

`npm run build` emits a static SPA in `dist/`. Any host can serve it as long as unknown paths are rewritten to `index.html`; the included `vercel.json` already does this. Demo mode is entirely client-side and needs no environment variables or backend. `VITE_API_URL` is only needed when the API is not reachable at the same origin under `/api`.

## Environment variables

Set these on the Vercel project for Production, Preview, and Development as needed.

| Variable | Required | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | For AI features | Google Gemini API key |
| `SECRET_KEY` | Yes | Stable Flask session signing key; generate with `python -c "import secrets; print(secrets.token_hex(32))"` |
| `DATABASE_URL` | Yes | Postgres connection string |
| `CORS_ORIGINS` | Yes in production | Comma-separated browser origins, e.g. `https://gapfinder-ai-alpha.vercel.app` |
| `GEMINI_MODEL` | No | Model override; defaults to `gemini-3.5-flash-lite` |
| `GOOGLE_CLIENT_ID` | For Google sign-in | OAuth client ID used to verify Google ID tokens on the API |
| `ALLOW_DEV_OTP` | Local only | When `true`, include `devOtp` in registration responses; never enable in production |
| `VITE_API_URL` | No | Public backend URL for the frontend build; leave empty when using Vercel's `/api` routing |
| `VITE_GOOGLE_CLIENT_ID` | For Google sign-in | Public OAuth client ID for the Identity Services button; must match `GOOGLE_CLIENT_ID` |

Keep `SECRET_KEY` stable across deployments: rotating it signs out every existing session. Local `.env` files are ignored by Git and should never contain production values.

## First deployment

1. Create a Postgres database and copy its connection string into `DATABASE_URL`.
2. Deploy with `npx vercel --prod`, or connect the GitHub repository for automatic deploys.
3. Add all environment variables listed above in the Vercel dashboard.
4. Confirm `https://<your-domain>/api/health` returns `{"app":"GapFinder AI","status":"ok","version":"1.0.0"}`.

With `DATABASE_URL` set, the API persists accounts and materials in Postgres and rebuilds retrieval chunks from those rows. Without it, the API uses SQLite and a local JSON retrieval cache.

## Notes and limitations

- Serverless filesystems are ephemeral. Do not rely on files written to `api/uploads/` for retrieval in production; source text lives in Postgres.
- Uploads are capped at 10 MB. Accepted formats are PDF, DOCX, PPTX, TXT, MD, PNG, and JPG/JPEG; PNG/JPEG transcription requires `GEMINI_API_KEY`.
- Session cookies are `HttpOnly`, `SameSite=Lax`, and `Secure` on Vercel.
- The `/api/rag-info` endpoint describes the deployed retrieval/generation architecture.
- Demo mode is browser-local; its state is not sent to the server and is reset independently of deployed data.
- Vite splits React, charting, and Markdown into separate chunks via `manualChunks` in `vite.config.js`; a non-blocking size advisory may still appear for the main chunk.
- OTP email delivery is not bundled. Wire an email provider for production verification; the demo and `ALLOW_DEV_OTP` path only display the code on screen.

## Local development

See [Getting started](../README.md#getting-started) for the two-server local setup and the Windows quick-start script.
