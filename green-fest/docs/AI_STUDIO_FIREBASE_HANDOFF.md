# AI Studio Firebase Deployment & Data Repair Handoff

## Target environment — do not change

- Firebase project: `utilitarian-dominion-3bpf3`
- Firestore database ID: `ai-studio-853ea243-c0d3-4b8a-a498-955241de40e4`
- Use the named database above for every Firestore operation. Never deploy to or inspect `(default)`.
- Billing plan: Firebase Spark only. Do not enable billing, Cloud Functions, Admin SDK, Cloud Storage, paid APIs, or paid add-ons.
- Evidence is text-only (`evidence_reference`); do not add image uploads.
- Protected owner emails:
  - `rezwanahmedtorabee.s7@gmail.com`
  - `www.golamfarooktorabee369@gmail.com`

## Branch to import

`fix/greenfest-complete-workflow-audit`

The branch contains the current application implementation. Do not merge it or deploy Hosting as part of this task. The current work is code + rules; live Firebase data has not been modified by the branch work.

## Non-negotiable data protection

1. Begin with a read-only audit of the named Firestore database and Firebase Authentication.
2. Preserve all existing campus data. The live database's seven existing Zones are authoritative.
3. Do not create, rename, merge, or delete Zones, Buildings, Floors, Areas, Dustbins, schedules, users, or roles as part of an automatic "initialization".
4. Do not run a generic seed, reset, purge, cleanup, or mass-delete script.
5. Never delete either protected owner account, profile, role document, audit history, or Auth identity.
6. Audit the 12 legacy Volunteer records individually. Do not convert them into Cleaners and do not delete them automatically.
7. If a data mismatch is found, report the exact document path and proposed change before modifying it. Apply only narrowly scoped, reversible updates after review.
8. Keep internal `is_demo_seed` metadata where applicable, but never show Demo/Sample/Seed labels in the UI.

## Implemented application workflows to verify

### Separate Cleaner Registration

- Public route: `/cleaner-apply`.
- Google sign-in is used for applicant identity; sign-in must not automatically grant Participant or Cleaner role.
- The application stores the applicant's name, Student/Staff type, institutional ID, phone, availability, preferred zone/building/areas, preferred work types, experience, and additional details.
- Application document path: `cleanerApplications/{applicantUid}`.
- Submission creates only a `pending` application. No Cleaner role, schedule, attendance access, or final assignment is granted at submission.
- Applicant can read only their own application. Admin/Super Admin can list and review all applications.
- Admin approval atomically creates/updates the Cleaner role, operational Cleaner profile, initial Cleaner assignment, and application review state.
- Admin selects the final Zone, optional Building, Floor and Area scope. Applicant preferences are display-only requests and are never copied as final assignment without Admin selection.
- If an applicant already has a Volunteer role or an existing Volunteer profile, approval deliberately stops rather than overwriting or converting that legacy record. Audit and resolve the role migration separately; preserve its history.
- Rejected applicants may edit and reapply. Approved or pending applicants cannot submit duplicate applications.
- Volunteer registration remains separate at `/volunteer-apply`. Admin approval grants the `volunteer` role only; it must never grant Cleaner access. Do not merge the two forms or roles. Only the Admin-reviewed `cleanerApplications/{uid}` workflow grants the `cleaner` role.

### Public Issue Reporting

- Public route: `/report-issue`; no account or login is required.
- Reporter fields: name, Student/Teacher/Staff type, institutional ID, phone/email.
- Location selection: Zone → Building → Floor → Area → Dustbin. Floors are selectable only after a Building is selected; open-area locations remain selectable without a Building, and Dustbin is optional.
- All options must come from the existing public-readable campus hierarchy in Firestore.
- Dustbin is optional; open areas and locations without a dustbin must remain reportable.
- Public create only. Anonymous visitors must not read, list, update, or delete reports or private user data.
- Public report writes must pass the Firestore rules validator. Do not restore the old `allow_anonymous_issue_reports` settings gate.
- Admin issue queue displays reporter details, location, status, assignment and history.

### Announcements

- Allowed audience values are exactly `General` and `Cleaner`.
- `General` reaches all active campus users.
- `Cleaner` reaches only accounts whose role includes `cleaner`.
- Do not create new audience values such as participants, volunteers, staff, all, or cleaners.

### Existing operations to verify

- Cleaner assignments, schedules, daily tasks, attendance windows, attendance records, issue routing, maintenance/grounds tasks, waste collection logs, collection point transfers, notifications, analytics and audit logs.
- Admin and Super Admin permissions remain distinct.
- New Cleaner applicants receive only the Cleaner role. If an existing Participant applies and is approved, preserve the Participant role while adding Cleaner access. Existing Volunteer roles/profiles and privileged accounts are blocked from automatic conversion.
- Volunteer application approval grants only the Volunteer role (and preserves an existing Participant role); it does not grant Cleaner access. Cleaner roster membership is determined by the `cleaner` role, not by the existence of a `volunteers` document alone.
- Destructive actions must have an explicit confirmation step. Preserve history; use soft-delete only where the schema already supports it.

## Seven-zone data audit and demo dataset

First read the live seven Zone documents and all linked Buildings, Floors, Areas and Dustbins. Record their exact IDs and names in the audit report. Do not infer a replacement topology from old code or documentation.

Only after the live topology has been verified, prepare the requested presentation dataset:

- Four fictional, clearly internally marked Approved Cleaner profiles, each in a suitable existing non-Lawn sector.
- One fictional Pending Cleaner application associated with the existing Canteen area/sector, if such a Canteen location exists in the live hierarchy. If it does not exist, stop and report the mismatch; do not invent a new Zone.
- No Approved Cleaner assignment in the Lawn sector.
- Realistic multi-day attendance and completed task history for the four approved fictional Cleaners, with timestamps and assignments consistent with existing live schedules and location IDs.
- Announcements for both `General` and `Cleaner`.
- Never seed demo users as real Firebase Authentication users unless the app's existing demo convention explicitly requires it. Prefer internal, non-auth demo profile records with no login capability.
- Do not overwrite existing records. Use unique deterministic demo IDs and verify each target path is absent before creation.

## Branch code changes completed in this audit branch

- Added this branch to the GitHub Actions CI push trigger.
- Cleaner approval requires an explicit Admin-selected final Zone; the applicant's preferred Zone is displayed as a preference and is not silently used as the assignment.
- Public report location cascading prevents selecting a Floor before a Building and filters open-area locations separately from building-specific locations.
- Cleaner approval preserves an existing Participant role, while new applicants receive only Cleaner access; existing Volunteer and privileged accounts remain blocked from conversion.
- Volunteer application approval is separate and now grants the Volunteer role rather than Cleaner access.
- A post-commit audit-log failure no longer makes a successfully committed application decision appear to fail in the UI.
- Root and mirrored Firestore rules were checked and are byte-for-byte identical. No live Firebase changes were made by this branch.

## Required validation before deployment

1. Confirm the Firebase project ID and named database ID shown above.
2. Compare root `green-fest/firestore.rules` and mirror `green-fest/firebase/firestore.rules`; they must be byte-for-byte identical.
3. Review every rule path added/changed for:
   - applicant self-read/create only while pending;
   - Admin-only application review;
   - no self-approval, self-role escalation or self-assignment;
   - atomic role/profile/assignment provisioning on approval;
   - public issue report create only, with no public read/list/update/delete;
   - public-readable campus location records only;
   - Admin-only private application data;
   - role boundaries and protected owners.
4. Validate the rules syntax against the named Firestore database before deploying.
5. Deploy Firestore rules and indexes only to database ID `ai-studio-853ea243-c0d3-4b8a-a498-955241de40e4`. Do not deploy to `(default)`.
6. Verify in the live app:
   - unauthenticated issue report submission succeeds and appears in Admin queue;
   - unauthenticated visitor cannot read/list reports;
   - invalid reporter fields and invalid location IDs are rejected;
   - Google Cleaner application submission creates only a Pending application;
   - applicant cannot list other applications or change their own status;
   - Admin can approve/reject, and approval creates exactly one Cleaner role/profile/assignment;
   - re-approving an already reviewed application is rejected without duplicate assignment;
   - Volunteer registration still creates a Volunteer application, not a Cleaner application;
   - Participant remains Participant unless explicitly changed by an authorized role transition;
   - public and Cleaner announcement audiences reach only their intended recipients;
   - all seven live zones remain unchanged.
7. Run the repository CI workflow. Report TypeScript, regression test and production build outcomes separately.
8. Return a concise audit/deployment report with the exact database ID, rules deployment result, indexes result, records created/updated (paths and counts), skipped records, and any remaining blockers.

## Stop conditions

Stop without modifying live data if:
- the named database cannot be selected;
- the live seven-zone hierarchy cannot be read;
- the rules fail validation;
- the proposed write would touch either protected owner;
- a demo target would overwrite an existing record;
- a Cleaner application cannot be safely linked to a real existing Zone;
- deployment would require billing or any prohibited paid service.

Do not claim a live deployment or seeded dataset unless the Firebase Console/CLI confirms it against the exact named database.
