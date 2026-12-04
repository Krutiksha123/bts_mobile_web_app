# BuildINT One: getting started

BuildINT One Phase 1 has four parts, all in this folder:

| Folder | What it is |
|--------|------------|
| `apps/api` | Server (NestJS + PostgreSQL). Everything goes through it. |
| `apps/web` | Web portal for HR, managers and Directors (React). |
| `apps/mobile` | Android employee app (Expo / React Native). |
| `packages/shared` | Roles, permissions and types shared by all three. |

The full feature list is in `README.md`. Policy defaults that still need sign-off are in `docs/ASSUMPTIONS.md`.

## 1. Install the tools (once)

- Node.js 22 and pnpm 10 (`npm install -g pnpm@10`)
- PostgreSQL 16, or Docker to run it for you

## 2. Run everything on your computer

```bash
pnpm install
docker compose up -d                              # starts PostgreSQL (skip if you have your own)
cp apps/api/.env.example apps/api/.env            # then change the JWT secrets
pnpm build:shared
pnpm --filter @bts/api exec prisma migrate deploy # creates the tables
SEED_DEMO=true pnpm db:seed                       # admin + demo team; leave SEED_DEMO off for real data

pnpm dev:api      # server:      http://localhost:3000/api/v1  (API docs at /api/docs)
pnpm dev:web      # web portal:  http://localhost:5173
pnpm dev:mobile   # Android app: press "a" for the emulator
```

Sign in to the web portal as `director@buildint.local` (password `Demo@1234`). The other demo accounts are listed in `README.md`.
The first admin is `admin@buildint.local` / `ChangeMe@123` unless you set `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`.

On Windows, run `set SEED_DEMO=true` first and then `pnpm db:seed`.

## 3. Build the Android APK

The app needs to know where your server is. Put the server's public address in `apps/mobile/eas.json`
(replace `https://YOUR-SERVER/api/v1`). Then:

```bash
npm install -g eas-cli
cd apps/mobile
eas login                                 # free Expo account
eas build --platform android --profile preview
```

When it finishes, Expo gives you a link to download the `.apk`. Install it on any Android phone.
Use `--profile production` for the `.aab` file that the Google Play Store needs.

To build on your own computer instead (needs Android Studio and the Android SDK):

```bash
cd apps/mobile
npx expo prebuild --platform android
cd android && ./gradlew assembleRelease    # APK in android/app/build/outputs/apk/release/
```

## 4. Put it on a server

The simplest way is Docker: `docker-compose.prod.yml` runs the database, API, web portal and nightly backups together. Follow [docs/OPERATIONS.md](docs/OPERATIONS.md). To run it without Docker:


1. Run PostgreSQL 16, and set `DATABASE_URL`, new `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`, `CORS_ORIGINS` (the web portal's address) and `WEB_URL` in `apps/api/.env`.
2. Build and start the server:
   ```bash
   pnpm install && pnpm build:shared
   pnpm --filter @bts/api exec prisma migrate deploy
   pnpm db:seed
   pnpm --filter @bts/api build && node apps/api/dist/main.js
   ```
3. Build the web portal with `VITE_API_URL=https://YOUR-SERVER/api/v1 pnpm --filter @bts/web build`, then serve `apps/web/dist` from any static web host, or from the same server behind nginx.
4. Uploaded files are kept on the server's disk (`UPLOAD_DIR`). Back that folder up along with the database.

Email for scheduled reports and Android push notifications need an SMTP account and a Firebase project.
The steps are in `docs/PUSH-AND-EMAIL.md`. Without them, everything else works.

## 5. Check it

```bash
pnpm typecheck
pnpm --filter @bts/api test        # unit tests
pnpm --filter @bts/api test:e2e    # API tests (needs the demo seed)
pnpm test:ui                       # browser tests (needs the demo seed; first run: pnpm exec playwright install chromium)
```
