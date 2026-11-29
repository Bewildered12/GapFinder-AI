# API reference

All endpoints are prefixed with `/api`. Responses are JSON. Errors use the shape `{"error": "message"}`.

## Frontend demo mode

The UI can run without this API. When `localStorage['gapfinder-demo-mode']` is `true`, `src/api.js` routes every call to `src/data/demoApi.js` instead of issuing HTTP requests. The adapter returns the same `{ data: ... }` shapes described below, adds simulated latency, and persists state in `localStorage` under `gapfinder-demo-state-v1`, `gapfinder-demo-user-v1`, and `gapfinder-demo-registration-v1`. Reset it from **Settings → Reset demo data**. No endpoint in this reference is contacted while demo mode is active.

See the [UI design system](UI.md) for the component and state conventions used to present these responses.

## Authentication

Authentication uses an HTTP-only session cookie. Send credentials with requests (`withCredentials: true` in the frontend Axios client). All endpoints except health and info require a signed-in user.

| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/auth/register` | Direct sign-up with `name`, `username`, `phone`, `email`, `password`, and `confirmPassword` |
| `POST` | `/auth/google` | Verify a Google ID token (`id_token`) and sign in or create the account |
| `POST` | `/auth/login` | Sign in with username or email |
| `POST` | `/auth/logout` | End the session |
| `GET` | `/auth/me` | Current user, or `401` when signed out |
| `POST` | `/auth/register/start` | Paused: start a two-step OTP challenge with the same profile fields |
| `POST` | `/auth/register/verify` | Paused: complete the challenge with `{ "token": "...", "otp": "123456" }` |

Direct registration creates the user and signs them in immediately. The OTP endpoints remain available for a future verification step but are not called by the current UI. Codes expire after 10 minutes and allow five attempts. No email provider is bundled; set `ALLOW_DEV_OTP=true` locally to receive `devOtp` in the start response, and do not enable it in production.

Google sign-in requires `GOOGLE_CLIENT_ID` on the API and `VITE_GOOGLE_CLIENT_ID` in the frontend build. Tokens are verified with Google's ID-token verifier; without configuration the UI button opens the demo Google profile instead of calling this endpoint. See [Google sign-in](GOOGLE_SIGNIN.md) for setup steps.

## Materials and topic map

| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/materials/upload` | Multipart upload up to 10 MB with `material_type`; accepts PDF, DOCX, PPTX, TXT, MD, PNG, and JPG/JPEG |
| `GET` | `/materials` | List the signed-in user's uploads |
| `DELETE` | `/materials/<id>` | Delete one upload |
| `GET` | `/topic-map` | Get topics and subtopics |
| `POST` | `/topic-map/rebuild` | Rebuild the map from the uploaded syllabus |

Uploading a syllabus builds the topic map automatically. Uploading a past paper refreshes exam-frequency weights.

Successful uploads also return an `analysis` object with `filename`, `fileSize` (bytes), `pages`, `pagesIndexed`, `topicsFound`, `chunksCreated`, `status`, and `analyzedAt`. `GET /materials` exposes the same summary per material, which the UI presents as the post-upload analysis card.

## Quizzes and reports

| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/quiz/generate` | Generate a grounded quiz from the topic map |
| `GET` | `/quiz/<id>` | Get one attempt |
| `POST` | `/quiz/<id>/submit` | Submit `{ "answers": { "question_id": "A" } }` |
| `GET` | `/quiz/history` | List attempts |
| `GET` | `/gap-report` | Latest gap analysis |
| `GET` | `/progress` | Score history and per-topic progress |

## Planning and explanations

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` / `POST` | `/revision-plan` | Read or create a plan from `available_days` and `hours_per_day` |
| `POST` | `/explain` | Answer `{ "query": "..." }` using uploaded material only |

Explain Topic returns the answer plus a `sources` array with filename, page, section, relevance, and a text preview.

Input bounds: `num_questions` 5–20, `available_days` 1–30, `hours_per_day` 0.5–12, answers must be `A`–`D`, and queries are capped at 1000 characters. Invalid values return `400`.

## Operations

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/health` | Liveness response: `{"app":"GapFinder AI","status":"ok","version":"1.0.0"}` |
| `GET` | `/rag-info` | Human-readable description of the retrieval/generation boundary |

See [Architecture](ARCHITECTURE.md) for how retrieval and generation work.
