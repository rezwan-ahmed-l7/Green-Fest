# GreenFest — Testing & Verification

## Automated CI checks

The GitHub Actions workflow runs from `green-fest/` on Node.js 24:

1. `npm install --no-audit --no-fund`
2. `npm run lint` — TypeScript check
3. `npm test` — Node test runner via `tsx`
4. `npm run build` — TypeScript check plus Vite production bundle

The regression suite covers platform helpers, role resolution, BAUST campus operations, Firestore rules invariants and byte-for-byte parity between the root rules file and its mirror.

Run the same checks locally:

```bash
npm install
npm run lint
npm test
npm run build
```

## What the automated tests do not prove

The current rules test is a deterministic static regression suite. It does **not** run against the Firebase Emulator Suite or the live Firestore database. A passing CI run therefore does not prove that the deployed rules, indexes, Authentication providers or live data match this branch.

## Required connected-Firebase acceptance tests

After connecting the existing named database in AI Studio, verify these scenarios using separate test accounts:

- Public landing, campus information and announcements load without authentication.
- Public issue report can be submitted without an account; private report data is not exposed publicly.
- Participant registration/login resolves to Participant only.
- Cleaner application remains pending until an authorized Admin approves it.
- Admin approval creates the intended Cleaner access and assignment exactly once.
- Rejection requires a reason and does not grant operational access.
- Cleaner sees only assigned operational scope and cannot approve their own application or change assignments.
- Admin and Super Admin controls remain distinct.
- Existing owner accounts retain their current privileges.
- A destructive cleanup action cannot select or delete real users, privileged roles or non-seeded operational history.
- English/Bangla switching, loading states, error states and responsive layouts work across public and authenticated routes.

Do not use production owner accounts for destructive test scenarios. Do not reset or reseed the existing database to make tests pass.

## Added regression coverage

- Cleaner application Firestore rules: applicant-only reads, pending-only self-submission, Admin-only review, no delete.
- Public issue report rules: identified unauthenticated create, private read/list, no public update/delete.
- Public campus location hierarchy read rules for Zones, Buildings, Floors, Areas and Dustbins.
- Announcement audience validation: exactly `General` and `Cleaner`.
- Campus hierarchy unit tests use synthetic fixtures and do not encode or generate a replacement BAUST zone topology.
- Cleaner approval requires an Admin-selected final Zone and validates optional Building/Floor/Area references against the live hierarchy.
- Existing Volunteer role/profile records are never overwritten by Cleaner approval; conflicting applicants require a separate audited role migration.
