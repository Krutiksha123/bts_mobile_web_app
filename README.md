# BuildINT One

Phase 1 of BuildINT One: employee and work management for BuildINT AI.
One codebase with three apps that share the same types and role rules.

| Folder | What it is | Tech |
|--------|-----------|------|
| `apps/api` | Backend REST API (modular monolith) | NestJS, Prisma, PostgreSQL, JWT |
| `apps/web` | Web portal for HR, managers, Directors and admins | React, TypeScript, Vite, React Query |
| `apps/mobile` | Android employee self-service app | React Native, Expo (SDK 58), Expo Router |
| `packages/shared` | Roles, permissions and API types used by all three | TypeScript |

## Build status

The scope document's development plan has 8 stages. Stages 3, 4 and 5 are done.

| Stage | Status |
|-------|--------|
| 3. Foundation: database, login, roles, employee master, basic admin | Done |
| 4. Attendance and leave | Done |
| 5. Tasks, daily updates, projects | Done |
| 6. KPI, performance, achievements, onboarding | Next |
| 7. MIS dashboard and scheduled Director reports | Planned |
| 8. Testing and pilot | Planned |

### What works now

- **Login**: email and password, 15-minute access tokens with rotating refresh tokens, lockout after 5 failed attempts, forced password change on first sign-in.
- **Roles and access**: 6 roles from the scope (System Admin, Director, HR Admin, HOD, Team Leader, Employee), with one permission list shared by the API, web and mobile apps. Every API call is checked, and people see only the employees in their scope.
- **Employee master**: add, edit, deactivate and reactivate employees, assign department, designation, reporting manager, work mode and roles. Blocks circular reporting lines.
- **Organisation**: departments (with HOD) and designations.
- **Users and roles** (System Admin): change roles, disable accounts, reset passwords.
- **Settings**: company policies, with assumed defaults clearly marked (see [docs/ASSUMPTIONS.md](docs/ASSUMPTIONS.md)).
- **Audit log** of every change to employees, users, departments and settings.
- **Attendance**: check-in and check-out (with work mode), late and half-day detection in company time (Asia/Kolkata by default), monthly view with attendance %, team register for managers, correction requests with manager approval.
- **Leave**: leave types and quotas, yearly balances (pro-rated for new joiners, carry-forward), apply with half days, balance and overlap checks, weekends and holidays excluded, approve/reject by the reporting manager or HR, cancel with balance restored, team leave calendar, company holidays, HR balance adjustments.
- **Projects**: code, client, owner, dates and status; project team; milestones (delayed ones flagged); progress worked out live from tasks. HODs and Directors create projects; the owner or their manager edits them.
- **Tasks**: assign to someone in your team (Team Leader, HOD, Director) or create your own; priority, start and due dates, project and milestone; status from Not started to Completed (only the assigner or a manager can cancel); comments; file uploads (up to 10 MB) and links; overdue flags; my / assigned by me / team views with filters and summary counts.
- **Daily updates**: one per task per day from the task owner (work done, next steps, blockers, status, progress, hours, link; posting again the same day replaces it). The assigner or the owner's manager accepts it or asks for clarification.
- **Automation**: in-app notifications for requests, decisions, task assignments, status changes, comments and reviews; daily check-in reminder; missing daily-update reminder after 19:00; once-a-day overdue task alerts to the owner and assigner; escalation of leave pending over 48 hours (runs every 10 minutes inside the API; `JOBS_ENABLED=false` turns it off).
- **Mobile app**: sign in, first-time password, Home (today's attendance, balances, reminders), Attendance (check-in/out, month history, corrections), Leave (balances, apply, cancel, holidays), Profile, an Approvals tab for Team Leaders, HODs and HR to approve or reject leave and attendance corrections, and My Tasks (open and completed tasks, team tasks for managers, task detail with today's update form, comments and update review, and read-only project views).
- **API docs** (Swagger) at `/api/docs`.

## Run it locally

Needs Node 22, pnpm 10 and PostgreSQL 16 (or Docker).

```bash
pnpm install
docker compose up -d                      # or use your own PostgreSQL
cp apps/api/.env.example apps/api/.env    # edit secrets before any real use
pnpm build:shared
pnpm --filter @bts/api exec prisma migrate deploy
SEED_DEMO=true pnpm db:seed               # admin + demo team (leave SEED_DEMO off in production)

pnpm dev:api      # http://localhost:3000/api/v1  (docs: /api/docs)
pnpm dev:web      # http://localhost:5173
pnpm dev:mobile   # Expo; press "a" for the Android emulator
```

For the mobile app on a real phone, set `EXPO_PUBLIC_API_URL` to an address the phone can reach,
for example `EXPO_PUBLIC_API_URL=http://192.168.1.20:3000/api/v1 pnpm dev:mobile`.
The Android emulator reaches your computer at `10.0.2.2`, which is the default.

### Demo accounts (only with `SEED_DEMO=true`)

All use the password `Demo@1234`.

| Email | Role | Sees |
|-------|------|------|
| `director@buildint.local` | Director | Whole company |
| `hr@buildint.local` | HR Admin | Whole company, manages employees |
| `hod@buildint.local` | HOD, Engineering | Engineering |
| `tl@buildint.local` | Team Leader | Their 2 reports |
| `employee@buildint.local` | Employee | Themselves |

System Admin: `admin@buildint.local` / `ChangeMe@123` (from `SEED_ADMIN_*` in `.env`), must change at first sign-in.

## Tests

```bash
pnpm --filter @bts/api test        # unit tests for role rules
pnpm --filter @bts/api test:e2e    # API tests against a seeded database
pnpm typecheck                     # all packages
```

CI runs all of these on every pull request (`.github/workflows/ci.yml`).
