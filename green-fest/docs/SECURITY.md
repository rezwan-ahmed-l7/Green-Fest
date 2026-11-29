# GreenFest — Security Model

## Authentication and authorization

Firebase Authentication establishes identity. Firestore Security Rules enforce authorization. The frontend's route guards, hidden controls and role selector are usability features only; they are not security controls.

- Require verified authentication for protected operational writes.
- Restrict user profile reads to the owner and explicitly authorized administrators.
- Never let an applicant create or edit their own role grant, approval status or final assignment.
- Keep Participant, Cleaner, Admin and Super Admin privileges separate.
- Legacy Volunteer and Waste Manager role identifiers exist for compatibility and must not be interpreted as Cleaner authorization.
- Keep audit records append-only and protect privileged governance actions.

## Public access

Public routes may expose only approved non-PII campus configuration, public announcements, public statistics and public leaderboard data. Public issue reporting may create a validated report without authentication, but unauthenticated clients must not read private reports or update/delete existing records.

## Demo and destructive operations

Demo records must carry explicit internal provenance. Destructive cleanup must be restricted to eligible seeded records, require deliberate confirmation, and never delete real users, owner accounts, privileged role documents or real operational history. Prefer reversible soft-delete for real operational records.

## Spark-tier trust boundary

This project is designed without Cloud Functions or Firebase Admin SDK. Browser clients are therefore untrusted. Firestore rules must validate allowed fields, ownership, role, current document state and related writes. Client-side transactions are not a substitute for server-side trust; test every privileged workflow against the actual rules.

## Release safeguards

- Use the configured named Firestore database, never `(default)`.
- Review rules and indexes before deployment.
- Preserve existing Auth users and Firestore records.
- Verify rules/index mirror parity.
- Do not publish based solely on a successful frontend build; test each role and public workflow against the connected Firebase project.

## Cleaner onboarding and public issue reporting

- Cleaner applications are stored separately at `cleanerApplications/{uid}`. The applicant may submit a Pending application and read only that application. Only Admin/Super Admin can review it.
- Approval provisions the Cleaner role, operational Cleaner profile and first assignment in one Firestore batch. The role is not granted before approval. Rejected applicants may reapply; approved/pending applications cannot be duplicated.
- Volunteer registration remains a distinct application and role flow.
- Public issue reports require reporter name, institutional ID, reporter type and contact, plus a valid existing campus Zone. Location selectors use the existing live Zone → Building → Floor → Area → Dustbin hierarchy; Dustbin is optional.
- Unauthenticated issue-report clients are create-only. They cannot read/list, update or delete reports. The issue report collection is not a public-readable collection.
- Announcement audience is restricted to exactly `General` and `Cleaner`. Public and Participant clients query/read only `General`; Cleaner clients query/read `General` and `Cleaner`; Admin can review both. Cleaner-only announcements are not public-readable.
- The automatic BAUST campus initializer is disabled. Never use hard-coded campus seeds to replace or supplement the seven existing live Zones.
