# Attendance and result clearance

## Attendance command view

Class teachers can submit a daily class roll call from the attendance workspace. The batch endpoint is `POST /api/records/attendance/roll-call`; it records a roll-call entry for each student and writes an audit log for each entry.

Administrators with `records:read` see a daily class attendance summary directly on the **Admin dashboard**: enrolled, present, absent, late, excused, and unmarked counts per class, plus the number of consecutive-absence alerts. The selected date defaults to the school operator’s local date, and the panel refreshes every 30 seconds. The detailed attendance command view remains available for alert follow-up.

The attendance command view uses `GET /api/records/attendance/command?date=YYYY-MM-DD` to show present, absent, late, and excused totals by class, plus a daily list of absent students with their class and linked guardian contacts. It flags a student after at least two consecutive absent entries across recorded roll-call days. A day without a submitted roll call is not counted as an absence; present, late, or excused entries break the streak. Administrators and the Head Teacher can see schoolwide classes, while teachers are restricted to their class-teacher scope. Contact details are shown only for active, explicitly linked guardian accounts, ordered with primary contacts first.

Administrators can preview attendance reports by date and status in **Reports**, print the branded preview or save it as a PDF, and download the same filtered records as CSV. CSV contains plain tabular data and cannot store visual styling or images; the preview/print output uses the published school name, tagline, and logo. The export includes readable student and class names, attendance date, and the record creation time in UTC.

Super Admins, Administrators, and the Head Teacher can configure **Absence notifications**. Notifications are disabled by default; when enabled, the in-app channel is on by default and email/SMS are opt-in. A submitted roll call with a second or later consecutive absence creates one attempt per student, recipient, absence streak, and channel. Recipients are authorized schoolwide staff, that class's class teacher, and active explicitly linked guardian accounts. In-app messages contain no student name; guardian contacts are only used for the linked student's outbound notification. `GET|PUT /api/operations/absence-notifications` manages the setting, and `GET /api/operations/absence-notifications/deliveries` shows recent outcomes to authorized administrators. A provider response is recorded as **accepted**, not delivered; missing contacts or provider configuration are recorded as skipped, and request failures as failed. Unique delivery keys prevent duplicate alerts for a streak; skipped attempts may be retried on a later roll call. Email and SMS require the corresponding `ABSENCE_EMAIL_WEBHOOK_URL` / `ABSENCE_EMAIL_WEBHOOK_TOKEN` or `ABSENCE_SMS_WEBHOOK_URL` / `ABSENCE_SMS_WEBHOOK_TOKEN` environment variables and a webhook accepting a bearer-authenticated JSON `POST` with `to`, `subject`, and `text` fields. Keep credentials in deployment configuration, never source code. No provider credentials or integration endpoint are supplied by this repository.

## In-product help assistant

The authenticated portal includes a role-aware assistant for verified how-to guidance and a small set of read-only aggregate answers. Help articles are maintained in `server/src/services/help-assistant.ts`; add instructions only after checking the relevant UI, route, and server permissions. Deterministic local article matching supports synonyms and minor spelling variations, including new individual-student enrollment guidance. Spreadsheet imports remain a separate workflow. When enabled, the optional OpenAI adapter may classify a safe general question against the user's already-filtered article list; the final response still comes from the verified local article, not generated model text. The current platform does not have a transcript-file upload workflow, so the assistant directs those questions to Support rather than inventing instructions.

The chat endpoint does not store transcripts or log message contents. Server-loaded roles and effective permissions determine eligible articles and data tools; client role, tenant, and page claims are not trusted. Current-page context is reduced to a role-authorized article label, and navigation links come only from the server's role-filtered help articles. Attendance, outstanding-invoice, and collected-payment answers use server-side aggregate queries and are returned directly without passing records or results to the model. Unsupported or unauthorized questions link to the in-app Support route and offer a WhatsApp draft to `+2348129097599` containing only the latest question. The draft is editable and is never sent until the user presses Send; users are warned to remove sensitive details before sending.

The assistant's attendance date and payment-month aggregates use UTC boundaries. The school settings model has a staff-clock timezone but no general school timezone, so the assistant does not treat the staff-clock setting as the timezone for academic or finance reports.

Each school runs in its own deployment and database. Optional AI calls are disabled unless all required backend configuration is present: `HELP_AI_ENABLED=true`, `HELP_AI_PROVIDER=openai`, `HELP_AI_API_KEY`, `HELP_AI_MODEL`, `HELP_AI_DEPLOYMENT_ID`, per-deployment monthly budget and request limits, a per-user daily request limit, input/output token rates, and a `HELP_AI_PRICING_VERSION`. `HELP_AI_MAX_CONCURRENT_REQUESTS` also caps simultaneous provider calls per deployment. Set the key as a deployment secret; never expose it to the client or commit it. The model receives only a keyword-minimized safe general help question, the validated page label, and eligible article IDs/titles/summaries. Data-seeking questions are blocked from provider calls, and free-form terms not found in approved article metadata are removed. School/user IDs, record rows, aggregate results, attachments, and chat history are not sent. Provider timeouts and input/output limits are configurable; local guidance remains available when AI is disabled, limited, or unavailable.

`AIUsage`, `AIMonthlyBudget`, and `AIUserQuota` store privacy-minimized metering in that deployment's MongoDB. User attribution is an HMAC hash, not a user ID. Cost values are estimates calculated from provider-reported token usage and the configured rates/pricing version; they are not provider-reported charges or exact invoices. Monthly limits are enforced per deployment, not globally across deployments. Monitor consolidated spend and account-level limits in the OpenAI account; this repository does not add a shared quota service or central usage console. The feature is free to schools and does not add school-facing credits, fees, or subscription gates.

## Configurable result clearance

No fee threshold is active by default. Super Admins and Administrators can configure result-clearance rules through **Result clearance** or `GET|PUT /api/finance/result-gating`. Rules can apply globally, to a class, to a fee category, or to a class/category pair. A threshold of `0%` turns that rule off; otherwise the threshold specifies the required paid percentage. The most specific matching rule takes precedence: class/category, class, category, then global.

Fee structures can be assigned a category; existing or unspecified categories use `General`. Families cannot retrieve a published report card or student grades while the effective threshold is unmet. Publishing a report card is separate from clearance. Each report card stores its class snapshot and publishing recalculates class positions among published reports for that term; equal averages share a position and the next position is skipped. Staff can download an individual report card or class broadsheet as a PDF, or continue to use the existing browser print workflow. Family report PDFs are generated only from report cards returned by the existing server-authorized, result-gated endpoint. Broadsheet PDFs contain published results only and use persisted class positions. The PDFs include configured school-name branding where available and unsigned signature lines; no signature or stamp is fabricated. If school settings cannot be loaded, the report-card screen displays a branding warning and the broadsheet download labels branding as unavailable.

Authorized administrators can grant, view, or revoke student exceptions with `POST|GET /api/finance/result-gating/exceptions` and `DELETE /api/finance/result-gating/exceptions/:id`. An exception is for one student, school year, and term. A reason is required, and both grants and revocations are audit logged.

## Term-based invoicing and payment approvals

The Super Admin configures the school's bank name, account name, and account number under **School bank details**. Approved invoices include these details in print/PDF output and in the family fees view. Bank details are not copied into audit records.

Administrators and Bursars can create fee structures for a class, school year, and configured term. Teachers can submit invoices only for their assigned classes; administrators and bursars can submit them schoolwide. A term fee can be applied to all active students enrolled in its class and school year, or submitted for one student. Existing invoices are skipped during bulk generation. Newly submitted invoices remain pending until a Bursar, Administrator, or Super Admin approves or rejects them; families cannot view or pay invoices until approval.

Cash, bank-transfer, and other offline receipts are submitted as pending payments and do not change the invoice balance until approved by a Bursar, Administrator, or Super Admin. Payment gateways continue to settle only after provider verification. Invoice and offline-payment reviews are audit logged. A student enrollment is unique within a school year, so term invoice rosters use the class and school year rather than requiring a separate enrollment record for every term.

Privileged users can select an office view from the sidebar. Preview requests use the selected role's permissions intersected with the signed-in account's own permissions, and all state-changing API requests are rejected while a preview is active. The mode selector is available to Super Admins, Administrators, and Bursars; only an actual Super Admin can preview the Super Admin office.

## Suggestion and incident desk

Authenticated school community members can submit suggestions, complaints, and incidents from **Support desk**. Submitters can choose to hide their identity from the school ticket queue; anonymous tickets remain linked to the submitter's account only for private status tracking. Ticket numbers and a timestamped activity history are created on submission.

Super Admins, Administrators, the Head Teacher, and Secretary can view the queue, assign a ticket to an authorized staff account, and update its status. A resolution note is required to mark a ticket resolved. Teachers and PTA Executives can view and update tickets assigned to them, but cannot browse the full queue or reassign work. Updates are recorded in the activity history and the audit log.

## Inventory and facilities maintenance

Authorized staff use **Inventory** to register school assets and supplies with category, quantity, unit, location, condition, and a low-stock level. Stock receipts, usage, damage, and disposal are recorded as reason-required quantity adjustments; adjustments are rejected if they would make stock negative. Item edits, stock movements, and archival are audit logged. No purchase prices or school-specific spending rules are assumed.

Staff with `maintenance:submit` can file a repair request and optionally link it to an inventory item. Super Admins, Administrators, and the Head Teacher can approve, reject, assign, and track requests through the sequence submitted → approved → in progress → completed (or rejected). Rejections and completions require a note; the manager can record an estimated cost and record actual cost when completing work. Every update is timestamped in the request history and AuditLog. Staff can review their own submitted requests; the admin overview counts unresolved maintenance.

## Staff time clock

Staff accounts with `staff:clock` can clock in or out from their dashboard or **My time clock**. Times are set by the server; staff cannot edit or backdate them, and a partial unique index prevents more than one open shift per account. Every punch is written to the audit log. The Head Teacher, Super Admin, and Administrators can view current clock-ins and recent shift history from **Staff clock-in log**; the live overview refreshes every 30 seconds. Super Admins and Administrators can manage the feature from **Staff clock settings** (`staff:clock:manage`): it is enabled by default, with automatic clock-out at 18:00 Africa/Lagos. Active shifts close at the first configured cutoff after they start; the server checks once a minute and recovers overdue shifts on startup. Pausing clock-in prevents new shifts, but does not prevent staff from clocking out an existing shift. The time clock records work periods only and does not apply automatic lateness or payroll rules.

## Verification and external setup

Run `npm --prefix server run build`, `npm --prefix server test`, and `npm --prefix client run build` before deployment. Database-backed finance approval workflows and signed-in browser previews require validation against the school's configured database. Configure external email/SMS webhook URLs and credentials only if those channels are enabled.

## Student health and conduct records

The School Nurse can create health-visit records, including visit reason, medication, allergy/care notes, a parent-facing update, and a separate restricted clinical note. Health records are append-only and creation is audit logged without copying clinical note contents into the audit log. Administrators and the Head Teacher can review the protected health log; only the Nurse can create entries. A linked parent/guardian or the student can view the family-safe health trail, but never the restricted clinical note.

Teachers can create discipline and commendation records only for students in their assigned classes; the Head Teacher and Administrators can review and manage schoolwide conduct records. Every conduct record requires a parent/guardian summary and is audit logged. Family accounts see that summary rather than restricted staff notes or internal incident details. Family access is resolved from the student’s own account or an explicitly recorded `StudentGuardian` relationship.

## Audit trail

Administrators with `audit:read` can review **Audit trail** from the admin navigation. It shows the latest 100 activity records with the actor, action, record type, record ID, and timestamp, refreshes every 30 seconds, and supports searching those recent entries. The screen does not display raw before/after payloads.

## User registers and account onboarding

Administrators can open **Registers** to browse accounts by role, or use **Users & roles** to filter/sort accounts by role and open a dedicated account page. The account page supports name/email edits, role assignment, password updates, suspension, and archival. An administrator-issued password is ready to use at sign-in and does not require another password change. Password updates revoke existing sessions, so users must sign in again with the new password. Only Super Admins can manage another Super Admin account. Archiving disables sign-in while preserving historical records; accounts are not hard-deleted from this workflow. Assigning the Teacher role requires an active staff profile because class-teacher assignment and academic access are linked to that profile.

For local UI testing, the API provides a development-only command to create `demo-admin@sapienza.test` and `demo-superadmin@sapienza.test`. Configure `server/.env` for `NODE_ENV=development` and a named database on a local MongoDB instance, then run this from PowerShell in the `server` directory:

```powershell
$env:ALLOW_LOCAL_DEMO_ADMIN_SEED = 'true'
npm run seed:demo-admins
Remove-Item Env:\ALLOW_LOCAL_DEMO_ADMIN_SEED
```

The command refuses non-development environments, remote MongoDB hosts, missing confirmation, and existing demo accounts. It generates random passwords and prints them once; copy them securely. It does not update or delete existing accounts. Never point it at production.

The **Users & roles** page provides formatted Excel staff and standalone parent-account rosters; existing CSV imports remain supported. Staff rows collect first/last name, work email, phone, role, job title, optional department and hire date, and optional NIN. Staff codes and employee numbers are generated from the school-name/tagline initials. Staff can sign in using email or that code and the strong password created for their account. Bulk staff onboarding downloads these credentials separately; store and share them securely.

The class register provides a formatted Excel student roster and continues to accept CSV files. Student details and one optional primary guardian can be submitted together. A guardian email links an existing active parent account or creates a new parent account; a newly created guardian receives a separate temporary-credentials CSV. If guardian fields are blank on a new-student row, the student still imports and the results identify the row for later review. For roster updates, enter the student's existing login code: that row updates the profile instead of creating a duplicate. Supplying a new guardian promotes that link to primary and preserves the previous guardian link as non-primary; blank guardian fields leave existing links unchanged. Blank optional student fields are preserved on update.

Student and guardian onboarding generates temporary passwords and downloads them in a separate credentials CSV. Store and share that file securely, then delete local copies after distribution. These temporary passwords must be changed at first sign-in; protected API operations remain blocked until the user completes the password change. Staff passwords are not temporary and do not require a change at first sign-in. Administrators can set a new password from **Users & roles**; it is only shown at reset time and is never retrievable from the account record.

New student and staff login codes use the initials of the published school name and tagline (for example, `St. Peter` and `Catholic Church` produce `SPCC`) followed by eight digits. Existing login codes are not changed when branding is edited. A code is a login identifier, not a password; temporary student and guardian passwords remain strong and are forced to change at first sign-in.

Staff NIN is optional and encrypted at rest using AES-256-GCM. Set `STAFF_NIN_ENCRYPTION_KEY` to a securely generated 32-byte key encoded as 64 hexadecimal characters before accepting NIN values (for example, generate a key with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` and store it in the deployment secret manager). The NIN is returned only to Super Admins and Administrators. Keep the key backed up securely; existing encrypted values cannot be decrypted without the same key. Do not rotate or replace it until stored NINs have been re-encrypted with a migration.

## Student year-end progression and historical classes

Student enrollments are authoritative for a student's class in a school year. The current `Student.classId` represents only their latest active placement and must not be used to reconstruct earlier report-card classes. New report cards snapshot the class from the exact student/year enrollment.

For legacy report cards without a class snapshot, run `npm --prefix server run backfill:report-card-classes` against the deployment database first. This is a dry run: it reports records that have one exact student/year enrollment and lists unresolved records for administrator review. After reviewing the output and taking a database backup, apply only those exact matches with `npm --prefix server run backfill:report-card-classes -- --apply`. The script never infers a class from the student's current placement. Records without an exact enrollment remain unresolved and are surfaced in the report-card workspace.

Administrators and registrars with `academics:manage` can make individual or selected-student year-end decisions in the Student Register. Promotion and retention require an explicit next-year class and term; graduation preserves the student account and all enrollments, records the former class and graduation year, and creates a members-only alumni profile by default. Public alumni visibility must be explicitly selected. Student photos use the existing Cloudinary configuration and require `academics:manage`; configure `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` before enabling uploads. Photos are excluded from public alumni responses.

## Admissions inquiries

Prospective families can submit an initial question from the public **Admissions** page. The form collects a parent/guardian name, an email address or phone number, an optional intended year/class of entry, and the question; it does not request the child's name or sensitive records. Submissions are available only to users with `admissions:manage` (the Secretary, Administrators, and Super Admins by default). Staff can search the queue, record follow-up notes, and move inquiries through New, Contacted, and Closed; closing requires a note. Status changes and submissions are audit logged without copying contact details or message contents into the audit record.

The admin dashboard counts new admissions inquiries that still need an initial response and links directly to the restricted inquiry queue.

## Contact and follow-up

Parents and guardians can maintain their own email-backed account contact profile, phone number, WhatsApp number, same-as-phone setting, and household address from **Contact details**. Staff can maintain their own phone and WhatsApp details there. Administrators can use **Staff contacts** to select active staff, update phone/WhatsApp details, and open email, phone-call, or WhatsApp links. WhatsApp links contain an editable draft only; Sapienza does not send, report delivery for, or store draft messages.

The staff directory is restricted to Administrators and Super Admins. Guardian contact profiles and household addresses are visible only to the Secretary, Registrar, Administrators, and Super Admins through the existing guardian-management access. Parent/guardian self-service is limited to the signed-in account. Teacher attendance and record access remains governed by the existing assigned-class and records scope; no household address is included in teacher-facing records. WhatsApp links require a valid international number and are not offered for missing or invalid values. Audit entries record only whether contact fields are present, never their values.

## Guardian contact records

The Secretary, Registrar, Administrators, and Super Admins can manage active student-to-parent account links from **Guardian contacts**. Each link stores the relationship, optional phone number, and primary-contact flag; existing links can be updated. New links require an active parent account and an active student. The list and updates are permission-protected by `guardians:manage`. Phone numbers are not copied into audit entries. Attendance follow-up only exposes these linked contact methods for students already visible within the staff member’s authorized class scope.

## Student profile and finance queues

The administrator student-profile workspace loads the class roster with server-side class/search filters and pagination. Attendance, grades, published report cards, invoices, and payments are fetched for the selected student; the optional class overview loads its own class-scoped information only when opened. Staff contacts and school-year data load independently and do not block the roster. The student-directory endpoint is restricted to administrators, and finance/report-card filters are applied server-side without widening existing role permissions.

Fee structures are reusable class/term schedules; invoices are separate student billing records. Teacher invoice submissions are pending `Invoice` records and remain in the finance-authorized invoice queue for approval; they do not create or appear as `FeeStructure` records. The invoice table identifies the submitting staff member when recorded and shows approval status. Finance users can refresh the queue; family invoice access remains limited to authorized linked students and approved invoices. Live database contents depend on the deployment's configured database, so a report of missing historical records must be checked against the exact environment and database before concluding that data was not persisted.

## Data management and school handover

Use **People & access → Data management** in your own administrator workspace. Requires users:manage and a MongoDB replica set or sharded cluster supporting transactions. Standalone MongoDB cannot run the removal workflow.

- Search by name or ID, select up to 200 accounts and preview. Clear selection between searches if needed. Archive is indefinite. Administrators can archive students and teachers. Super Admins can also manage eligible staff and guardians, send a batch to the recycle bin and purge it after 30 days. No automatic purge runs. Restore an archive before moving it to the bin.
- Shared roles, administrators and the acting account are protected. Reassign work before removing staff. Class definitions stay, but affected teacher links are detached. An account-only suspension remains available from Users & roles.
- For testing, run a separate deployment with an isolated MONGODB_URI, distinct JWT secret, sandbox providers and SCHOOL_DATA_MODE=test. The flag enables Super Admin test reset on that configured database. It does not copy, label or isolate existing data. Live is the default. Never point a test instance at a database containing real school records. Disable the flag before real onboarding.
- Test reset categories cover the whole database even when filtering people. For only the selected test accounts, leave the category checkboxes blank. Guardian links and guardian accounts are separate. Unpaid, unadjusted invoices and failed payments can only be removed in test reset. Successful, pending or refunded payments block removal.
- Pause onboarding, imports, scheduled work and payments during cleanup. Take a verified off-site database backup first. Each transaction also saves a server-only recovery snapshot in schoolRecoveryBatches before removing rows. Protect it like the source collections, including credentials and sensitive records. Batches over 11 MB are rejected. Recovery restores the batch together and rejects identifier collisions, missing parent records and reassigned classes. Check enrolment, fee totals and class teachers after the operation.
- Permanent deletion removes that recovery copy only. Audit logs, historical references in shared records, provider records, existing backups and externally stored files remain. This is not a full privacy erasure tool.
- Run the integration suite with RECORD_TEST_PORT set to a disposable local MongoDB replica set port. The suite creates and drops its own randomly named test database.

## Marthington SMS school isolation

The original database in MONGODB_URI belongs to school-0001 (STP001).
Leave SMS_SCHOOLS unset in production during validation. Existing logins
can omit the code while only the original school is active. The platform
is at /, the school portal at /login and the original public site at /school.

### One platform Super Admin

Use a unique SMS_OWNER_KEY of at least 12 characters on the API service.
Generate a random value with `openssl rand -hex 32` for new deployments.
Never put it in a VITE variable, commit, URL, or chat. After redeploying,
open /platform and use that value once to set the email and a different
password. Save the displayed recovery code privately. Remove SMS_OWNER_KEY
from Render after setup. The existing account disables further setup.

The primary database holds one smsPlatformOwner document with the fixed
_id super-admin. Keep its backup secure. To correct the email in MongoDB,
use a trimmed lowercase address and unset sessionHash and expiresAt to
revoke the session. Never put a plaintext password into passwordHash.
Use Forgot password with the registered email and saved recovery code.
A reset issues a new recovery code and invalidates existing sessions.
Sign-in replaces the previous session and expires after 30 minutes.
The school role super_admin is displayed as School Owner and grants
no platform access. View accounts lists active schools' users read-only.

### Staging validation

Use an isolated cluster with a restored backup and a dedicated second
database. SMS_SCHOOLS is a JSON array of additional mappings, for example

    [{"id":"school-0002","code":"DEMO02","database":"sms_demo02","active":true}]

Keep IDs and databases permanently paired. The API validates uniqueness
and binds models to a separate database per active entry. Restart after
changes. Scope requests by verified session and scheduled jobs by school
ID. Import model from config/school in new models. Use schoolConnection()
for native collections and transactions. Scripts using the default connection
target the original database only. Never run a demo seed against production.

### Owner-managed registration

Use Register school on /platform to create a separate database and first
school administrator. Use the authenticated platform session for changes.
Keep the temporary password in a password manager and share it privately.
The administrator must replace it at first sign-in. Tell existing users
to use STP001 before you create the second school. Codes remain required
even if all additional schools are suspended. Older unscoped sessions expire.

Dashboard registrations are stored in smsPlatformDirectory in the primary
database. Back it up with every school database. Never duplicate its
mappings in SMS_SCHOOLS. Environment entries and STP001 are protected
from dashboard suspension. Only dashboard registrations create accounts.
Suspension blocks subsequent requests and invalidates old sessions.
Reactivation requires a fresh sign-in. A failed setup may leave a partial
database or pending reservation after a crash. Inspect it before retrying.
Keep MongoDB permissions scoped to the primary and provisioned databases.

Anonymous school routes remain for the first school. Additional schools
cannot use its payment or absence webhook credentials. Provision separate
integrations and public routing before onboarding. Test uploads, exports,
notifications, recovery and role restrictions in staging. Confirm database
permissions, hosting limits, backup restoration and browser sign-out.

Run the server suite with RECORD_TEST_PORT pointing to a disposable local
MongoDB replica set to include isolation and recovery tests. To roll back
this initial deployment before onboarding, restore the previous builds.
After adding schools, keep scoped token validation in place and mark
dashboard-managed schools suspended through /platform.

### Phase 4A financial agreements

Sign in as Super Admin at /platform. Use Receiving bank account to review and confirm the platform account. Verify the name and number independently before saving. Restrict database and backup access because the event history retains complete bank details.

For each active school choose Financial agreement, edit the proposed terms, save a draft and review the split before activation. A new draft leaves the active version in effect. Discard pending edits before pausing. Concurrent edits require reloading the latest version. The portal shows the last 25 changes.

Activation applies to new invoices and flags missing charges in the active session. It does not collect money, send statements, impose penalties or enable payment gateways.

### Phase 4B technology fees

Check existing fee schedules for any manually included technology charges before activation. The first new invoice per student and agreed term or academic year carries the fee. Class batches and enrolment use the same rule. Existing invoices retain their original totals. A session fee covers all terms in that year. Switch billing frequency at an academic year boundary to avoid overlapping periods.

For active students with approved term bills in the active session, the current agreement flags any missing technology fee as pending, including when tuition has been fully paid. In Finance → Invoices, open Technology fee pending. Choose a due date, review the students by class and term and confirm up to 500 separate invoices at a time. Filters narrow the list. These approved, unpaid invoices preserve earlier receipts. Check manual fee labels before issuing. The system recognises “Technology fee” and “Technology fees” but cannot infer charges folded into other items.

Remittances shows uncollected student balances separately. Only confirmed collections contribute to the school’s remittance. Unissued charges follow the active agreement, so issue them before changing the rate, pausing the agreement or closing the session.

Approve the invoice containing the fee before other schedules for the same period. Rejection releases the fee for another invoice. If a pending invoice needs to carry it instead, approval stops for a fresh review of the revised amount. Refresh before approving. Pausing preserves issued invoices.

### Phase 4C payment allocations

In Super Admin open a school's Financial agreement and choose View payment split. Refresh payments recalculates all-period totals from current records and shows up to 25 recent receipts. No student names, bank details or commission data are added to school invoices. This is a live collection report, not a settlement statement. No money moves. Enrolment guarantees, minimum commitments, upfront fees and remittances are outside these totals.

Only approved technology fee invoices qualify. Successful approved offline payments and successful gateway payments that require no manual approval count. Refunded, pending and rejected payments are excluded. Each instalment receives a proportional share of the technology fee on that invoice. Commission uses the invoice's original agreement revision. Calculations round cumulative shares to the nearest kobo and allocate the difference since the previous payment. Reversals recalculate the remaining split.

An invoice with missing terms, a fee mismatch, invalid payments or an unreconciled paid total is excluded from all totals and flagged for review. Refresh after ongoing approvals finish. Reconcile persistent exceptions against payment references and balances before settlement. Unrecorded offline payments are outside the platform's visibility.

### Phase 4D remittances

Configure the receiving bank account in the platform portal. School administrators with finance management access can open Finance → Remittances in their own account. The balance uses Marthington’s share of reconciled collections across all periods. Reconcile excluded invoices before settlement. This workflow does not collect money or enforce deadlines.

After a bank transfer, enter the amount, date and unique bank transaction reference. Attach a receipt screenshot or photo (JPEG, PNG or WebP up to 10 MB). Check that the compressed preview is legible. Avoid unrelated personal information. Pending proofs reserve the amount available for submission. Only confirmation reduces outstanding balances. A later refund may leave a credit.

In the Super Admin portal open the school's Financial agreement → Review remittances → View receipt. Check the actual bank statement independently. Confirm only the matching credit, or reject with a reason so the school can submit corrected evidence. Reviews are final. Refresh after a connection error to check whether a submission was saved.

The primary database stores private JPEG proofs and the submission and review history in smsRemittances. Restrict access to this collection and backups. Records retain the school ID, actor, timestamp and receiving account revision. A unique sparse index prevents confirming a bank reference twice across schools. Keep the original bank records for independent reconciliation.

### Phase 4E financial dashboard

Open Financial dashboard from the Super Admin school overview. Each refresh reads the schools in the current directory, including historical totals for suspended managed schools. Return to the overview and sign in again to pick up directory changes from another session. School balances and credits are calculated individually before summing. Filters and search affect only the school list. Missing reports and excluded invoices are flagged. Review proofs opens the school's transfer history. Returning to the dashboard reloads balances.

Past grace is a follow-up estimate for recorded collections. Use the invoice agreement's final week counted from the term or session start, with the last day of that week included. Use the payment date for later instalments. Allow the full agreed grace period in Lagos calendar days. Confirmed and pending transfers cover past-grace amounts first for monitoring. Only confirmed transfers reduce the actual outstanding balance. Missing calendar dates require review. Calendar edits can change estimates. No statements, penalties or suspensions are triggered.

### Phase 5A registration and guided onboarding

In the Super Admin school directory, choose Register school. Check the permanent school code and administrator details on the review screen. Creating a school provisions its isolated workspace and first school owner. Use Copy welcome message to prepare the sign-in instructions. Deliver the temporary password separately through a private channel. Registration sends no email and does not activate financial terms.

After a required password change, administrators with user management access go to School setup. The guide recommends the first unfinished step and recomputes progress from saved records. A fee structure must be linked to a term and class in the active session to count. The checklist tracks initial setup and does not certify full operational readiness.

Select Onboarding beside an active school and refresh progress to follow up. Administrator activation means at least one active administrator is past the required password change. The platform endpoint returns only the school code, session name and completion flags. The welcome message available immediately after registration includes the administrator email. When reopened before activation it uses generic instructions.

### Phase 5B student and staff imports

Open Administration → Spreadsheet Center or use School setup. Each student, staff or parent workbook accepts up to 25,000 rows. Use the Roster sheet or a CSV with the same headings and YYYY-MM-DD dates.

For students, select one session and term. Choose Class Name for each new student using the school workbook, or use Single class for older files. Blank codes create accounts and can generate invoices. An existing login code updates an accessible profile without changing its class or term. Use returning enrolment for existing students.

Review warnings and download checks before confirming. The preview filter does not affect submission. Valid rows upload in groups of up to 500. Keep the page open until upload is acknowledged. To recover an interrupted upload, select the same file and settings from the same account. The server processes each row in its own MongoDB transaction and sends a completion notification. A replica set or sharded cluster is required. Processing pauses while the API service sleeps. An interrupted worker lease expires in two minutes.

Open Student Enrollment or Users & Roles with the uploading account. Download the private credentials and report within seven days of upload. Keep JWT_SECRET stable during this period because the encryption key depends on it. History shows the most recent 50 jobs per account and roster type. Resume or retry only unfinished rows. For data errors, correct and submit only the affected rows. Identical new student payloads are blocked during retention. Changed data can still create a duplicate, so check the register before resubmitting.

### Phase 5C — Academic rollover

- In Academic setup, create a planned session after the current session ends. Add its terms and classes. Select it and use **Switch session** to close the active session and activate the selected one together. This requires at least one destination term. Switching alone leaves student placements, results and invoices unchanged.
- In Students, choose an active session and class, expand **Term rollover**, and select students in batches of up to 250. Review the destination before confirming. Only consecutive terms are supported. The register preserves the original entry term and records each additional term once. Generate the new term’s invoices separately in Finance.
- For year-end decisions, open the previous class register. Promote or retain students into a later open or planned session, or record graduation or withdrawal. Review destination fee structures before confirming as the existing year-end workflow can generate invoices.
- Session and term switches require academic management permission and MongoDB transaction support. If a response is interrupted, reload the register or session list before retrying.

### Phase 5D — School role review

Open Users & Roles and select an account. Check the combined permissions and proposed changes before saving. Role changes require both users:manage and roles:manage. Only a School Owner may edit administrator or owner roles. Nobody can change their own roles here. School roles never grant platform ownership.

Saving a changed role set invalidates prior sessions and records the before and after roles in the school audit log. If another administrator saved first, reload the account and review the new roles. API clients must send the original role IDs as expectedRoleIds alongside roleIds.

### Phase 5E — School audit history

Under Administration, open Audit trail to search recorded events by actor name, action, record type or identifier. Dates are inclusive in the browser's local time zone. Apply filters to search stored history. The newest page refreshes every 30 seconds. Older pages stay in place while reviewing events.

Select View account history in Users & Roles to see changes to that account. Use the name search on the full trail for changes made by the person. Only users with audit:read can view history. Named role and status changes appear when the original event recorded those values. This release does not reconstruct older missing information.

### Phase 5F — School launch review

Open School setup as a school administrator and select the term under Launch review. The eight setup milestones show initial progress. The separate class review checks every class in the active session for an assigned active teacher with an active account and teacher role, a saved term fee structure and active students whose placement matches the term register. Rollover terms count. Review students outside the selected term separately, including any already promoted to another session.

Use Show only gaps to find classes to review. After making corrections, return and select Recheck classes. Before sharing credentials, review test records, verify staff access, reconcile registers and confirm fee amounts and offline payment approvals with the bursar. The review is advisory and read-only. It cannot identify test data or certify financial accuracy.

### Frontend domains and sign-in

The Vercel frontend uses VITE_API_URL=https://sapienza.onrender.com/api at build time. Render accepts a comma-separated CLIENT_ORIGIN allowlist of exact browser origins. Each response allows only the matching origin. The first entry is the payment return origin. To use the custom domain for payment returns while retaining the Vercel site, set CLIENT_ORIGIN=https://sms.marthington.com.ng,https://sapienza-xi.vercel.app and redeploy Render.

### Phase 6A — School sections, levels and arms

Open Academic Setup, select an active or planned session and go to Sections, levels & arms. Choose only levels the school offers. Leave arms empty for one class or enter up to 50 comma-separated names. Check the preview before creating classes. Each arm has its own register and teacher selector. The batch and audit entries save together or roll back together.

For existing classes use Needs mapping. Check suggested matches, choose the correct level and arm, and retain the original display name unless a rename is intended. Mapping updates the original ID in place. Review existing classes before adding new ones, especially if the school uses local names such as Basic 1. Closed sessions are read-only in this editor.

The school-scoped classes GET now includes sections. POST /api/academics/classes accepts schoolYearId, level and arms (use [""] without an arm), plus existingId and optional name for mapping. This replaces free-text creation and the generic class edit PATCH. Assign teachers separately via the existing teacher endpoint. Refresh open setup pages after deployment. MongoDB transactions are required.

### Phase 6B — Nigerian academic calendar

In Academic Setup, choose Plan new session. Select the session and check the suggested September–July dates against your school and state calendar. Expand each term to adjust breaks, exams and holidays. The sample holidays are incomplete. Add the applicable local, observed and movable holidays. Planned attendance counts include selected weekdays during exams and exclude holidays and midterm breaks. These estimates do not restrict attendance entry.

Creating a calendar saves the session as planned and all three terms in one transaction. Activate it separately when the school is ready. Use Review on an active or planned two-year session to adjust its calendar within its existing boundaries. Review fills missing term slots and dates with suggestions and retains existing term IDs and names. Save only after checking all three terms. The existing individual session and term forms remain available for custom calendars.

### Phase 6C — Subject library and class plans

In Academic Setup, choose an education level under Subject library. With no classes selected, adding subjects saves them to the school library for reuse across sessions. Select mapped classes in an active or planned session to build class plans. Use Other saved subjects for school-specific courses, including additional languages. Review selected subjects before saving. Removing an item from a plan leaves the school subject, results and teaching permissions intact. Assign teachers separately. The subject selector lists planned subjects first.

Primary and secondary suggestions follow the [NERDC Basic and Senior Secondary Education Curriculum Offerings](https://nerdc.gov.ng/content_manager/Basic%20and%20Senior%20Secondary%20Education%20Curriculum%20Offerings.pdf). Early years activities and subject codes are local suggestions. The list represents school offerings, not each student's compulsory subjects, examination registration or a compliance check. Review your school's language, religious studies and trade options. Existing matching names reuse their saved codes. If a different subject already has a suggested code, add a custom subject with an unused code.

### Phase 6D — Academic setup wizard

From School setup or Academic Setup, start the wizard to prepare a new session. Confirm the three terms, school days and events. Select sections or individual levels, then enter comma-separated arms for each level. A blank arm field creates one class. Select subject offerings by education band, including any saved custom subjects. These selections apply to all chosen classes in that band. Use Subject library afterwards to tailor individual class plans.

Review before choosing Create planned session. Back keeps the selections within the open wizard. Drafts are in memory and are lost on refresh or navigation. A single transaction creates the planned session, terms, selected classes, subject plans, missing school subjects and an audit entry. The wizard supports up to 200 classes, with at most 50 arms per level. It never activates a session or enrols students. Review teachers and fees before activation. Use individual academic editors for existing sessions.

### Phase 6E — Class Attendance

Choose a session and date, then open a section, level and class arm. Unmapped classes are still available directly. Use the attention list to go straight to a pending or partial register. Search a class by student name or admission number and filter by mark. Guardian follow-up and consecutive absences follow the selected scope. Teachers see only their assigned class registers.

The date defaults to Lagos time. Daily counts reflect current active class placements, not a historical snapshot of enrolment. Marks from a different class do not follow a student after a transfer. A complete register has a recorded mark for every active student. Pending registers have no marks, partial registers have some, and empty classes are excluded from completion totals. The attendance percentage is (present + late) divided by (present + late + absent). Excused and unmarked students are shown separately. A dash means no eligible marks.

### Phase 6F — Attendance trends and follow-up

Expand Attendance trends on Class Attendance to see 7 or 30 calendar days ending on the selected date. The comparison uses the last seven days against the preceding seven. Rates use eligible marks across the selected classes, including late arrivals as attended. Missing marks and excused days are excluded. A term-to-date rate appears when the date falls within a dated term with eligible marks. Historical calculations use current active class placements.

Students needing follow-up lists students with at least three recorded absences or at least three late arrivals in those 30 calendar days. The two counts are evaluated separately. Expand a student to see dates and linked guardian contacts. Select a date to check the original register. This advisory list sends no automatic messages and leaves existing consecutive absence policies unchanged.

### Phase 6G — Class structure across school operations

Enrollment, fee setup, teacher records and published broadsheets group choices by section and level. Classes without a section remain under Other classes. Class IDs still control enrollment, billing and results. Planned subject labels have no effect on permissions.

Year-end placement suggestions use the selected destination session and favour matching arms. Primary 5 suggests JSS 1 only when Primary 6 is absent from the choices. Check the next session is fully configured before reviewing suggestions. An administrator must select and confirm placements.

Reports → Attendance report supports a section across sessions or one class in one session. Preview and CSV use the same filters. Both endpoints and the class list require reports:read. Deploy the API before the client. No data migration is required.

### Phase 6H — Prepare the next session

In Academic Setup, select a planned session that starts after the previous session ends. Choose the source session and preview rollover. Apply copies mapped classes and their subject plans, and fills empty plans on matching classes. Existing nonempty plans are preserved. Resolve unmapped classes, conflicting names or arms and missing subjects separately, then preview again.

Preparation requires academics:manage. A transaction verifies the preview and records changed class IDs under classes.carried_forward. It leaves teachers, fees, enrollments and the active session unchanged. Use Review students to open each previous register with the destination selected. Check the destination term and each student decision before submitting. Activation remains a separate action.

### Phase 6I — Academic readiness

Select a planned or active session in Academic Setup. Section filters apply to class checks. Fee coverage defaults to all configured terms, with missing term numbers flagged separately. A schedule must match the class, session and term. This checks presence only. Subject plans must be nonempty and reference existing subjects. Each planned subject needs an assignment to an active teacher. The school decides which subjects belong in the plan.

Promotion review covers the latest prior active or closed session ending before the selected session. It counts active students whose current class matches that session’s register. It stays school-wide when filtering classes. Refresh checks after making changes elsewhere.

The read-only endpoint requires academics:manage. Finance checks require finance:read or finance:manage. Promotion counts require academics:enroll. The checks do not prevent activation or change records.

### Phase 6J — Weekly timetable

In Academic Setup, select the session and expand Weekly timetable. Choose a term and class. Add lessons using existing teaching assignments. In Teacher view, add recurring unavailable periods or inspect lessons across classes. Times are local Nigerian time. The weekly pattern uses configured school days, defaulting to Monday through Friday. It does not create attendance or calendar events.

The school-scoped timetable requires academics:manage. Each term has one versioned schedule. Changes are audited. Concurrent edits require a refresh. Periods may touch but cannot overlap for the same class or teacher. Missing assignments, inactive teachers and days removed from the calendar are marked for review. Closed sessions are read-only. Changes to teaching access remain separate from scheduling.

### Phase 6K — Publish weekly timetables

In Academic Setup → Weekly timetable, select a term and use Publish term. This publishes every saved lesson across the term, excluding availability blocks. Review any invalid days or teaching assignments first. Later edits remain private until Publish changes. Withdraw timetable hides the snapshot while retaining editable periods. Both actions require academics:manage and are audited.

Weekly timetable in the teacher, student and parent portals lists published schedules for active and planned sessions. Teachers only receive their own lessons on current assignments. Student access follows the active student's current class. Parents see the distinct classes of active students linked to them. Closed sessions are hidden. Refresh the page to pick up changes. Print and Download PDF apply to the selected schedule. Previously downloaded copies cannot be recalled.

### Phase 6L — School calendar

Select a planned or active session in Academic Setup. Save the calendar planner, expand Publish school calendar, preview the saved dates and publish. Resumption and closing dates come from term boundaries. School events may coincide with other entries and do not subtract teaching days. Confirm local holidays before sharing.

The signed-in School calendar page shows only published snapshots for this school’s active and planned sessions. Later edits require republishing. Withdrawal hides the session calendar without deleting term records. Publication requires academics:manage and is audited. Existing academic and finance workflows still use saved term dates. The calendar does not cancel weekly lessons or change attendance records.

### Phase 6M — Dashboard reminders

The administrator, registrar, bursar, staff, student and family dashboards use the school’s published calendars. The two nearest entries appear first. Expand the list for additional dates. Each entry opens the corresponding session and day in School calendar.

Reminders include ongoing events through their last day and events starting within 14 days, inclusive, based on Africa/Lagos. The dashboard refreshes published calendars on opening, on returning to a visible tab and about every five minutes while visible. The panel disappears when no reminders are due. These are in-app reminders only.

### Phase 6N — Notification centre

Open the header bell or Notifications. Personal alerts are addressed to the signed-in user. Announcements include published public notices and notices for the user's current school roles. Scheduled, expired, draft and archived notices are excluded. History loads in pages of 20. The bell refreshes every minute while visible and when the tab becomes visible. Use Refresh to reload the inbox.

Read status is private to each recipient. Mark all as read covers all eligible messages, including earlier pages and other filters. Office previews do not expose the inbox. Users with content:manage can open Manage announcements to use the existing notice editor. No email or SMS is triggered by viewing or marking items.

### Phase 6O — Automatic inbox alerts

New published assignments notify active students in the class and linked parents. Report card publication notifies the student and linked parents once per report card. Messages omit scores and comments. Result clearance still applies. Fee alerts follow successful invoice updates for approved offline payments, recorded profile payments and successful gateway confirmations. Pending and rejected payments generate no confirmation.

Timetable publication, changes and withdrawal notify affected classes, linked parents and teachers. The comparison uses published lessons only. Draft edits, availability blocks and unchanged lessons do not generate messages. A recipient linked to several affected students gets one alert per change.

Attendance follows the school's existing absence notification policy. With in-app delivery enabled, both class roll calls and individual daily absence records use the same two-consecutive-absence threshold and streak deduplication for linked guardians, class teachers and schoolwide record staff. Subject attendance is excluded. No new SMS or email channels are enabled.

New alerts are generated after the underlying write succeeds. Delivery is best effort. Check server logs for “In-app school alert failed” if an alert is missing. There is no automatic retry or historical backfill. Avoid resubmitting payments to trigger notifications.

### Phase 6P — In-app notification preferences

Open Notifications → Notification preferences. Personal controls follow the account’s roles. Users with users:manage can switch to School settings to enable or pause assignment, report card, payment confirmation and timetable alerts across that school. Attendance keeps its existing school policy under Absence notifications. Its in-app setting and master switch must both be on. Changes to the school-wide categories are audited.

An alert is delivered only when the school allows the category, the recipient is eligible, and their personal setting allows it. Turning a school category off preserves personal choices. Re-enabling it affects future events only. With no saved preferences, previous delivery defaults continue. Existing inbox items, announcements, dashboard reminders, SMS and email are unchanged. If another tab updates the same preferences first, reload the settings before saving.

### Notification delivery history

In Notifications → Delivery history, accounts with users:manage can review the latest 50 automatic in-app batches from the last 30 days or filter to failures. Tracking starts at deployment for assignments, reports, payments and timetable changes. Counts refer to inboxes targeted successfully in the last attempt. They do not measure reads. Attendance, announcements, SMS and email use separate workflows.

Failed writes may be partial. Retry within 24 hours after checking the event is still current. A retry rechecks eligibility and preferences and uses the original per-recipient deduplication keys. If the original audience was resolved, retries cannot expand it. The source event itself is never repeated. History is best effort during database outages. An interrupted process can leave a batch marked Sending.

### Scheduled announcements

Under Content management → Notices, users with content:manage can save a draft, publish immediately or schedule a notice. Dates use Nigerian WAT (UTC+1). Edit schedule → Save as draft cancels a pending publication. Live notices cannot be changed through this editor. The public board and inbox evaluate the audience, publication time and optional expiry on each fetch. Open pages may need refreshing. No background job or external messaging service is required.

### Announcement engagement

In Content management → Notices, open View engagement on a live announcement. Refresh counts to recalculate the audience. The school’s content managers see totals only. Each currently active account matching the inbox audience counts once, even with multiple roles. Public notices include all active school accounts. Anonymous visits are excluded. Counts can change with account status and role assignments. Marked as read includes bulk actions and does not confirm comprehension.

### Targeted announcement reminders

In Content management → Notices → View engagement, content managers can confirm one in-app reminder per live announcement. The displayed unread count caps the send. If more accounts qualify, refresh counts and confirm again. The server rechecks active roles and original read receipts in the school database. A successful send records the time and an audit entry with the sender and count. A zero-recipient attempt leaves the option available. Reading a reminder alone does not mark the announcement as read. No SMS or email is sent.

### Class announcements

Under Content management → Notices, choose Selected classes and specify students, parents or both. Search by class or section and select one or more classes from the active session. Saved notices retain the selected class IDs. Inbox visibility, engagement and reminders follow current active enrolment, linked guardians and account roles. A parent linked to several selected students receives one announcement. Class notices never appear on the public board. Review scheduled notices before moving students to a new session.

### Announcement attachments

Select up to three PDF, JPEG, PNG or UTF-8 text files (3 MiB combined) in the notice editor. Select all desired files together. Replacing or clearing attachments takes effect when the draft or pending schedule is saved. Leaving the selection unchanged preserves stored files.

File bytes live in the school's MongoDB notice document. Lists and audit entries contain metadata only. Each download checks the current notice audience and publication window. Content managers can also download from the editor, including drafts and expired notices. Public attachments are accessible to anyone during publication. Previously downloaded copies cannot be revoked. Format and size checks do not scan for malware. Only attach trusted files.

### Urgent and pinned announcements

Under Content management → Notices, mark an announcement urgent for a visible label, pin it to move it above ordinary inbox items, or use both. Pinned notices are ordered newest first. Public pins also take precedence in the three public board slots. Content managers can change either flag on live notices without republishing, resetting read receipts or sending reminders. Visibility still follows the audience and publication window. Refresh an open inbox to see changes.

### Announcement acknowledgements

Select Request acknowledgement before publishing or scheduling. Recipients can confirm receipt in Notifications, including from the Awaiting confirmation filter. Confirmation also marks the notice read. Individual and bulk read actions never confirm receipt. The signed-in account’s confirmation time is retained on repeat requests. Anonymous visitors cannot confirm.

View engagement reports confirmed and pending totals for currently eligible accounts while a notice is live. Reminders continue to target unread accounts only. Confirmation records receipt, without implying consent or comprehension.

### Acknowledgement reports and follow-up

For live notices requesting confirmation, open View engagement → View acknowledgement report. The school account needs both content:manage and users:read. The report lists currently eligible active accounts with confirmation or follow-up times in WAT. Search by name and filter by response. Changing page, filter or search clears the selection. Confirm a selection of up to 20 people per page. The server rechecks eligibility and skips confirmed accounts. Each account can receive one confirmation reminder per announcement, separate from the unread reminder. Only in-app reminders are sent.

### Communications dashboard

Content management → Communications shows live announcements at the last refresh. Search titles, audiences and classes or filter to notices with pending confirmations or unread recipients. Totals and the summary CSV follow these filters. The read rate divides marked-as-read receipts by eligible account–notice pairs. The same account can count once for each notice. Eligibility reflects current active accounts and class links. Scheduled and expired notices are excluded.

Content managers with users:read can open each acknowledgement report, send selected reminders and export the pending or confirmed list. Recipient CSVs include all matches across pages for the selected response status and name search. These files contain personal information and should be shared only with authorised staff.
