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

Explain Topic returns the answer plus a `sources` array with filename, page, section, relevance, and a text preview.

Input bounds: `num_questions` 5–20, `available_days` 1–30, `hours_per_day` 0.5–12, answers must be `A`–`D`, and queries are capped at 1000 characters. Profile names are 2–120 characters, usernames are 3–30 characters using letters, numbers, dots, hyphens, or underscores, ID numbers are 2–40 characters using letters, numbers, spaces, slashes, dots, hyphens, or underscores, courses are 2–120 characters, semesters are 1–40 characters, and passwords are 8–128 characters. Phone numbers start with an optional `+` and a digit, followed by 6–20 digits, spaces, parentheses, or hyphens. Invalid values return `400`; duplicate usernames, mobile numbers, roll numbers, or teacher ID numbers return `409`.

## Operations

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/health` | Liveness response: `{"app":"GapFinder AI","status":"ok","version":"1.0.0"}` |
| `GET` | `/rag-info` | Machine-readable description of the retrieval/generation boundary |
