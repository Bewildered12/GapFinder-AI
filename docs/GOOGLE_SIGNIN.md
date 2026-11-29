# Google sign-in

The login screen uses Google Identity Services. The browser receives an ID token from Google, the Flask API verifies it, and GapFinder AI signs the user in or creates the matching account. No Google client secret is used anywhere in this repository.

## 1. Create a Google OAuth client

1. Open [Google Cloud Console → APIs & Services → Credentials](https://console.cloud.google.com/apis/credentials).
2. Select your project, then choose **Create credentials → OAuth client ID**.
3. Set **Application type** to **Web application**.
4. Add the origins that load the UI under **Authorized JavaScript origins**:
   - `http://localhost:5173`
   - `http://127.0.0.1:5173`
   - your deployed origin, for example `https://gapfinder-ai-alpha.vercel.app`
5. A redirect URI is not required for the Identity Services button/token flow.
6. Copy the generated **Client ID**.

## 2. Configure the app

Set the same client ID in two places:

```dotenv
# .env — read by Flask
GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com

# .env.local or Vercel environment — read by Vite
VITE_GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
```

The values in `.env.example` are intentionally blank so the default experience stays in demo mode. Replace each empty value with the real client ID from Google Cloud Console → Credentials; there is no built-in placeholder ID because Google generates one per OAuth client.

`VITE_*` variables are baked into the frontend at build time. Set `VITE_GOOGLE_CLIENT_ID` before running `npm run build` or before a Vercel deployment, then redeploy.

If either value is empty:

- Empty `VITE_GOOGLE_CLIENT_ID` — the UI shows a styled fallback button that opens the demo Google profile.
- Empty `GOOGLE_CLIENT_ID` — the API returns `503` for `/api/auth/google`, so the frontend should also leave its client ID empty unless live OAuth has been configured.

## 3. Run or deploy

Locally, restart both servers after changing `.env` files. On Vercel, add both variables and redeploy. Also keep the deployed origin in `CORS_ORIGINS` so the credentialed request is accepted.

## What happens on sign-in

1. `GoogleAuthButton` loads `https://accounts.google.com/gsi/client` and renders Google's pill button.
2. Google returns an ID token to `handleGoogleCredential` in `src/pages/LoginPage.jsx`.
3. `src/api.js` posts it to `POST /api/auth/google`.
4. The API verifies the token against `GOOGLE_CLIENT_ID`, requires a verified email, then looks up the user by `google_sub` or email.
5. A new user is created when needed; an existing email account is linked to Google.
6. The API sets the HTTP-only session cookie and the UI navigates to the dashboard.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| Demo Google profile opens instead of Google | `VITE_GOOGLE_CLIENT_ID` was empty at build/start time; set it and rebuild or restart Vite |
| `Google sign-in is not configured` | Set `GOOGLE_CLIENT_ID` on the Flask API and restart it |
| Google shows an origin error | Add the exact browser origin to **Authorized JavaScript origins** |
| `Google credential could not be verified` | The client IDs do not match, or the token is expired; sign in again |
| Deployment still shows the fallback button | The Vercel build used an old environment value; redeploy after updating it |

## Security

- Never put a Google client secret in `VITE_*` variables or client-side code.
- The backend verifies the token audience and issuer with Google's official ID-token verifier.
- Demo Google sign-in stays entirely in the browser; it does not call the API.
