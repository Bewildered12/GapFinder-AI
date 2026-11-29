# Security policy

## Supported versions

| Version | Supported |
| --- | --- |
| 1.0.x | Yes |

## Reporting a vulnerability

Please report security vulnerabilities privately with [GitHub's private vulnerability reporting](https://github.com/Bewildered12/GapFinder-AI/security/advisories/new). Do not open a public issue for a security problem.

Include:

- The affected page, endpoint, or component
- Steps to reproduce or a proof of concept
- Potential impact
- Any relevant version, browser, or deployment details

The maintainers aim to acknowledge reports within 72 business hours and will keep you informed while the issue is investigated. Reporters will be credited in the fix unless they prefer to remain anonymous.

## Sensitive study material

GapFinder AI is intended for educational study material. Do not upload documents containing personal, health-related, or otherwise sensitive information. Uploaded files and local databases are runtime data and are excluded from version control. **Settings → Delete account** deactivates the account immediately and starts a 7-day grace period. Signing in again during that window restores access and keeps all study data; after the window, the next API request permanently removes the account record, uploaded files, extracted text, analyses, topic maps, quiz history, progress, revision plans, and the local retrieval cache from the running app.

## Teacher visibility

Students join a teacher's class only by entering the class code. Teacher endpoints are restricted to teacher accounts and to classes that teacher owns. Class gap reports expose only aggregates — topic averages, weak/medium/strong counts, exam frequency, and priorities — never individual student answers, names, or per-student scores. Students can leave a class by asking the teacher to remove them, and account deletion removes all class memberships. Teacher self-registration is intentionally open in this build; do not use it with sensitive student data without adding an approval or verification step.

## Demo workspace data

Demo mode uses only seeded ECE sample data and stores it in browser `localStorage` under `gapfinder-demo-mode`, `gapfinder-demo-state-v1`, `gapfinder-demo-user-v1`, and `gapfinder-demo-registration-v1`. Demo registration, the demo Google profile, and any mobile number added in Settings stay in the browser and are not sent to the API. Signing in to a real account always takes priority over a stale demo flag. Exiting demo clears the session flag and active profile but not the saved demo state; use **Settings → Reset demo data** in demo mode to restore the original dataset, or **Settings → Delete account** to clear the demo profile and all saved demo changes. The reset control is hidden in live accounts. Because that data stays in the browser, do not use the demo workspace for sensitive or identifiable material.

For live Google sign-in, ID tokens are verified against `GOOGLE_CLIENT_ID`; never place a client secret in the frontend.

## Secrets in this repository

`.env`, `.env.*`, databases, uploads, and the local retrieval cache are ignored by Git. Only `.env.example` is committed, and it contains placeholders. If you believe a secret was committed, report it privately using the link above.
