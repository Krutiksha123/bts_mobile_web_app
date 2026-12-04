# Assumptions and open questions

The scope document leaves several policy decisions open. To keep building, these defaults are in place.
Each one can be changed later without rework; most are editable under **Settings** in the web portal
(stored in the `app_settings` table, defaults in `apps/api/src/settings/policy-defaults.ts`).

| # | Topic | Default used now | Who should confirm |
|---|-------|------------------|--------------------|
| 1 | Login method | Work email + password. HR creates the account and gets a one-time temporary password; the employee must set their own at first sign-in. 5 failed attempts lock the account for 15 minutes. | Director / System Admin |
| 2 | Password delivery | Temporary password is shown once on screen for HR to share privately. Email delivery comes with the notifications stage. | HR |
| 3 | Employee code | Auto-generated as `BI-0001`, `BI-0002`… if HR leaves it blank. | HR |
| 4 | Who sees what | Employee: self only. Team Leader: everyone in their reporting line. HOD: their department plus reporting line. HR Admin, Director, System Admin: whole company. | Director |
| 5 | Who grants roles | HR Admin can grant Employee, Team Leader and HOD. Only System Admin can grant Director, HR Admin or System Admin. | Director |
| 6 | Department head | One HOD per department, set on the Departments page. | HR |
| 7 | Time zone and week | Asia/Kolkata, Saturday and Sunday off. | HR |
| 8 | Shift | 09:30-18:30, 15 minutes grace, 4h half day, 8h full day. | HR |
| 9 | Attendance capture | No GPS, no selfie (off until a privacy policy is approved, per scope sections 7 and 13). Work from home allowed. | Director + HR |
| 10 | Leave types | CL 12, SL 6, EL 15 (carry forward up to 30), Loss of Pay (unlimited, unpaid). Half days allowed. Editable under Leave > Leave types & holidays. | HR |
| 11 | Leave approval | Single level: the reporting manager (HR if the employee has none). HR can also decide any request. After 48 hours pending, it moves once to the approver's own manager (or HR). | HR |
| 11a | First-year leave | Quota is pro-rated by joining month (e.g. joining in July gives half). Carry-forward is calculated when the new year's balance is first used. | HR |
| 11b | Back-dated leave | Leave can be applied up to 30 days in the past (e.g. sick leave). Leave cannot cross a year boundary; split it into two requests. | HR |
| 11c | Cancelling leave | Employees can cancel pending leave, and approved leave that has not started. Started leave needs HR. | HR |
| 11d | Holidays | Only fixed-date national holidays are seeded (26 Jan, 15 Aug, 2 Oct, 25 Dec). HR adds the rest of the company calendar. | HR |
| 11e | Day status | Present = 8h or more between check-in and check-out; Half day = 4h or more; under 4h = Short hours. Late = check-in after shift start plus grace. | HR |
| 11f | Corrections | Employees can ask for corrections up to 30 days back. The reporting manager (or HR) approves; the record then shows it was corrected, and the change is in the audit log. | HR |
| 11g | Check-in reminder | At 10:00 on working days, employees who have not checked in and are not on leave get an in-app reminder (once a day). Push and email come in a later stage. | HR |
| 12 | Daily update cut-off | 19:00 reminder on working days, to people with an in-progress or blocked task and no update today (skips full-day leave). Once a day. | Team Leaders |
| 12a | Task ownership | One owner per task. Team Leaders, HODs and Directors assign within their own team; anyone can create a task for themselves. The owner can set any status up to Completed (as in the scope doc); only the assigner or a manager can cancel or edit the task. | Team Leaders |
| 12b | Daily updates | One update per task per day; posting again the same day replaces it and resets its review. The assigner, the project owner or the owner's manager reviews (Accept, or Ask to clarify with a note). | Team Leaders |
| 12c | Projects | HODs and Directors create projects; Team Leaders cannot. Project progress = completed tasks / all tasks except cancelled. Task visibility stays strict: project members see their own tasks, not everyone's, unless the task is in their scope. | Director |
| 12d | Overdue alerts | Open tasks past their due date alert the owner and the assigner once per working day. | Team Leaders |
| 12e | Attachments | Files up to 10 MB are stored on the API server's disk (`UPLOAD_DIR`). Move to object storage (e.g. S3) before going live. On the mobile app, files are listed but open from the web portal. | System Admin |
| 12f | KPI score | Each KPI's % = actual / target (higher is better) or target / actual (lower is better; an actual of 0 counts as 100%). The weighted score caps each KPI at 100% and weights by weightage; if no weightages are set, KPIs count equally. The latest recorded value is the actual (values are totals so far, not increments). | Director + HODs |
| 12g | KPI assignment | KPIs are assigned per person, by Team Leaders, HODs and HR within their scope, never to themselves. The employee and their manager can both record progress; the history shows which. Closed KPIs take no more updates. | Director + HODs |
| 12h | Performance reviews | Team Leaders, HODs and Directors review people in their scope; HR does not see reviews. Period label is free text (e.g. "2026 Q4"), one review per person per label. Sharing needs a rating (1 to 5) and feedback, and freezes the measured data; after sharing it can't be edited. Private notes are never shown to the employee. The reviewer gets one reminder 3 days before the due date. | Director + HR |
| 12i | Achievements | Self-submitted achievements need approval from the reporting manager (HR if none); rejecting needs a reason. Achievements a manager records for their team are approved at once. Approved achievements are visible to the whole company. | HR |
| 12j | Onboarding | A checklist starts automatically when an employee is added (HR can also start one). Due dates count from the joining date, or from today if the joining date has passed. Employees submit documents and only HR marks them verified; the files are visible to the employee and HR only. HR gets one alert a day per checklist with overdue items. | HR |
| 13 | Director report times | Daily 09:00 (working days only), weekly Monday 09:00, monthly on the 1st 09:00, all in company time. Recipients start as every Director. Change them under Reports & MIS > Report schedules. | Director |
| 13a | Report periods | Daily covers the last working day (Monday's covers Friday), weekly the last full Monday to Sunday, monthly the last calendar month. "Send now" sends the same period early and the scheduled run then skips it. | Director |
| 13b | Report access | Recipients must be people who can view reports. Each gets a copy built with their own access (a Team Leader sees their team only; HR gets no performance section). Stored reports are visible only to their recipient. Only HODs, HR and Directors can export. | Director |
| 13c | Report delivery | Email with a short summary, a sign-in link and (by default) Excel and PDF attachments for weekly and monthly reports; the daily one is link only. Also an in-app and push notification that names how many high-priority overdue tasks there are. | Director |
| 13d | Attendance in reports | "Absent or not checked in" counts working-day no-shows; today's figures fill in through the day. The attendance % uses the same rule as the employee's monthly view. | HR |

## Still open (not assumed yet)

- KPI calculation and weighting rules: defaults are in rows 12f and 12g, but scope section 8 says these must be agreed. Please confirm or change them.
- Overtime and weekend work rules (check-in on a week off or holiday is recorded but has no special treatment yet).
- iOS release (Expo supports it with little extra work).
- Hosting provider and data location (India's DPDP Act), the email (SMTP) provider for reports, and the Firebase project for Android push.
- Who owns "Announcements" on the mobile Home screen (no module in the scope covers them).
- Whether existing Excel records need importing, and in what format.
