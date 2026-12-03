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
| 13 | Director report times | Daily 09:00, weekly Monday 09:00, monthly on the 1st 09:00. | Director |

## Still open (not assumed yet)

- KPI calculation and weighting rules (scope section 8 says these must be agreed before development).
- Overtime and weekend work rules (check-in on a week off or holiday is recorded but has no special treatment yet).
- iOS release (Expo supports it with little extra work).
- Hosting provider and data location (India's DPDP Act), and the email provider for notifications and reports.
- Who owns "Announcements" on the mobile Home screen (no module in the scope covers them).
- Whether existing Excel records need importing, and in what format.
