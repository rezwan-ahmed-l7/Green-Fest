# AI Studio Firebase Data Audit & Repair Handoff

Use this document in the new Google AI Studio workspace after importing the canonical `green-fest/` project.

## Non-negotiable target

- Firebase project: `utilitarian-dominion-3bpf3`
- Firestore database ID: `ai-studio-853ea243-c0d3-4b8a-a498-955241de40e4`
- This is a **named Firestore database**. Never select or deploy to `(default)`.
- Firebase Spark/free tier only. No Cloud Functions, Admin SDK, Cloud Run, Storage, paid services, or billing upgrades.
- Do not reset/recreate the database, clear collections, delete Auth users, or replace existing campus data.

## Protected owner identities

These are real owner accounts, not demo volunteers/cleaners:

- `rezwanahmedtorabee.s7@gmail.com`
- `www.golamfarooktorabee369@gmail.com`

Preserve their Firebase Auth accounts, `users/{uid}`, `userRoles/{uid}`, Admin/Super Admin grants, audit history, and any legitimate ownership links. Never identify or delete records by display name. Resolve each email to its Auth UID and profile before evaluating any linked operational record.

## Phase 1 — read-only audit (do not write)

1. Confirm the connected Firebase project ID and exact named Firestore database ID from the active runtime configuration and Firebase Console. Stop if either differs.
2. Confirm Auth providers and inspect existing owner Auth UIDs and profile/role documents without changing them.
3. Read and report the existing campus hierarchy:
   - all seven existing `zones` documents, exact IDs and names;
   - their related `buildings`, `floors`, `areas`, and `dustbins`;
   - orphaned or inconsistent parent references.
   Do not invent, rename, merge, or reseed zones.
4. Inspect the 12 previously identified legacy/demo Volunteer records by stable document ID, provenance fields, status, owner UID, and references. Distinguish the two owner accounts and any real people from fictional/demo records. Do not assume all 12 are safe to delete.
5. Inspect Cleaner applications, Volunteer applications, Cleaner role grants, assignments, attendance, tasks, and audit logs. Report the actual collection names and field schemas used by this app.
6. Inspect whether the current code has separate Volunteer and Cleaner applications and whether approval is Admin-only, idempotent, and assignment-aware.
7. Inspect announcement audience values and public issue-report permissions.
8. Inspect deployed Firestore rules/indexes for the exact named database. Compare them with repository files; do not deploy yet.
9. Produce a before-state inventory with document IDs/counts and a proposed per-document action list. Exclude private PII from public output.

## Phase 2 — required target state

After the read-only audit is complete, implement the following without changing unrelated records:

### Roles and applications
- Participant remains Participant only.
- Volunteer application and Cleaner application are separate workflows.
- A new Volunteer or Cleaner applicant remains Pending and receives no operational role or assignment before Admin approval.
- Only Admin/Super Admin may approve, reject, or assign. Applicants cannot approve themselves, grant roles, or assign themselves.
- Approval must be idempotent; repeated clicks must not create duplicate role grants or assignments.
- Cleaner application captures name/contact, student/staff ID, Student/Staff type, availability, preferred sector, preferred cleaning work type/area, experience and additional details. Preferences are not final assignments.
- Preserve all unrelated roles, especially both owner Admin/Super Admin roles.

### Campus hierarchy and issue reporting
- Preserve the seven existing zones and all valid descendants.
- Public issue reporting must work without login and use cascading Zone → Building → Floor → Area → Dustbin selectors, allowing locations without a dustbin.
- Validate inputs and prevent public clients from reading private user records or updating/deleting reports.

### Demo/presentation records
- Use fictional identities only; never use either owner identity.
- Exactly four approved Cleaner demo profiles, each assigned to a suitable existing non-Lawn sector.
- Exactly one Pending Cleaner application in the existing Canteen sector.
- No approved Cleaner assigned to Lawn.
- Other sectors remain open for genuine future applications.
- Create realistic multi-day attendance and completed task history for the four approved profiles, consistent with assignments, timestamps, dashboards and Cleaner portal.
- Store internal provenance such as `is_demo_seed: true` and a stable dataset ID. Never display words such as Demo, Sample or Seed in names, labels, dashboards, public pages, exports or attendance views.

### Legacy/demo cleanup
- Remove only records positively identified as fictional/seeded legacy Volunteer operational records.
- First detach/clean only their linked seeded shifts, attendance, tasks, and assignments. Preserve real operational history.
- Do not delete Auth accounts, users, userRoles, zones, buildings, floors, areas, dustbins, owner records, or any unmarked/ambiguous record.
- Use stable IDs plus explicit internal provenance; never match by display name alone.
- Require a typed confirmation phrase for destructive Admin actions and write an audit record listing exact affected IDs and counts.
- If a record's provenance or ownership is ambiguous, leave it untouched and report it for manual review.

### Announcements
- Audience values must be exactly `General` and `Cleaner`, with correct routing and visibility.

## Phase 3 — implementation and verification

1. Make the smallest code/rules/index changes needed. Keep `firestore.rules` identical to `firebase/firestore.rules` and index files synchronized.
2. Respect Spark-only constraints. Do not add privileged server code or paid products.
3. Test with separate accounts for Participant, Volunteer applicant, Cleaner applicant, Admin and both owners.
4. Verify the full lifecycle: submit → pending → Admin review → approve/reject → assign → Cleaner sees assigned work → attendance/task completion → Admin dashboard reflects updates.
5. Verify public issue reporting without authentication and confirm private collections remain inaccessible.
6. Verify leaderboard and all public pages do not leak PII or internal demo labels.
7. Deploy rules/indexes only after showing the exact project/database target and reviewing the diff. Never deploy to `(default)`.
8. Apply the approved data changes in small, auditable batches. Re-read every affected document after writes.
9. Run type-check, tests, production build and live Firestore acceptance tests.

## Required final report

Return:
- confirmed project ID and database ID;
- the seven exact existing zone IDs/names (not guessed);
- owner UID/profile/role preservation verification (mask emails in report);
- exact legacy records retained/deleted and why;
- exact Cleaner demo profile IDs and assignments;
- Canteen pending application ID;
- proof Lawn has no approved Cleaner;
- approval/assignment/attendance/task workflow test results;
- rules/index deployment target and result;
- test/build results;
- any remaining blockers.

**Stop and ask before destructive changes if the audit cannot prove a record is seeded and non-owner. Never claim a live change succeeded without reading the changed document back from the same named database.**
