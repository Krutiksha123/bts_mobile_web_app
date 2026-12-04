# Email and Android push setup

Both are optional. Without them the app works as before: scheduled reports are still generated and shown
in the app (their email status says "not configured"), and notifications appear in the app's bell.

## Email (scheduled MIS reports)

Set these in `apps/api/.env` for any SMTP provider (Amazon SES, SendGrid, Google Workspace, Microsoft 365):

| Variable | Example | Notes |
|----------|---------|-------|
| `SMTP_HOST` | `smtp.sendgrid.net` | Turns email on |
| `SMTP_PORT` | `587` | `465` uses TLS from the start |
| `SMTP_USER` / `SMTP_PASS` | | Provider credentials |
| `MAIL_FROM` | `BuildINT One <reports@buildint.co>` | Must be a sender your provider allows |
| `WEB_URL` | `https://one.buildint.co` | Used for the "Open the full report" link |

## Android push (Firebase Cloud Messaging)

1. Create a Firebase project (or use an existing one) and add an Android app with the package name `ai.buildint.one`.
2. Download `google-services.json`, put it in `apps/mobile/`, and add `"googleServicesFile": "./google-services.json"` under `expo.android` in `apps/mobile/app.json`. Rebuild the app (a development or release build; Expo Go cannot receive FCM pushes).
3. In Firebase, Project settings > Service accounts, generate a private key. Give it to the API as `FCM_SERVICE_ACCOUNT` (the JSON text) or `FCM_SERVICE_ACCOUNT_FILE` (a path). Keep it out of git.

After sign-in the app asks for notification permission and registers the phone. Every in-app notification is then
also pushed, and tapping a push for a task, KPI or review opens it. Signing out removes the phone.
