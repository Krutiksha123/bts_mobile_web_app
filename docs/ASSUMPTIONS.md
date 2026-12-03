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
| 10 | Leave types | CL 12, SL 6, EL 15 (carry forward up to 30), Loss of Pay. Half days allowed. | HR |
| 11 | Leave approval | Single level: the reporting manager. Escalates after 48 hours. | HR |
| 12 | Daily update cut-off | 19:00 reminder. | Team Leaders |
| 13 | Director report times | Daily 09:00, weekly Monday 09:00, monthly on the 1st 09:00. | Director |

## Still open (not assumed yet)

- KPI calculation and weighting rules (scope section 8 says these must be agreed before development).
- Whether Team Leaders and HODs should approve leave and review updates on the mobile app, not only the web portal.
- iOS release (Expo supports it with little extra work).
- Hosting provider and data location (India's DPDP Act), and the email provider for notifications and reports.
- Who owns "Announcements" on the mobile Home screen (no module in the scope covers them).
- Whether existing Excel records need importing, and in what format.
