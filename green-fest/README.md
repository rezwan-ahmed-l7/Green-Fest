# GreenFest — BAUST Campus Operations

GreenFest is a bilingual (English/Bangla) React + TypeScript application for BAUST campus cleanliness and waste-management operations. It uses Firebase Authentication and a named Cloud Firestore database, with role-based portals for participants, cleaners, administrators and super administrators.

## Canonical project location

Import **this `green-fest/` directory** into the new Google AI Studio workspace. The old nested `greenfest-baust-2027/` copy has been removed; do not import or recreate a second app folder.

## Firebase connection

The repository is configured for the existing Firebase project:

- Project ID: `utilitarian-dominion-3bpf3`
- Firestore database ID: `ai-studio-853ea243-c0d3-4b8a-a498-955241de40e4`
- Client configuration: `firebase-applet-config.json`
- Firestore rules: `firestore.rules`
- Firestore indexes: `firestore.indexes.json`

**Important:** the database is a named database, not `(default)`. Preserve the existing Firebase Auth users and Firestore records. Do not reset, recreate, seed over, or switch databases during AI Studio setup.

## Included capabilities

- Public campus information, stations, announcements, waste guide and issue reporting
- Email/password and Google authentication
- Participant, Cleaner, Admin and Super Admin role-based portals
- Campus zone/building/floor/area/dustbin hierarchy and map
- Cleaner applications, administrative review and assignment workflows
- Attendance, schedules, tasks, issue handling, maintenance and waste collection workflows
- English/Bangla localization and light/dark theme
- Firestore security rules and index definitions, with a synchronized rules mirror under `firebase/`

## Quality checks

Node.js 24 is used by CI.

```bash
npm install
npm run lint
npm test
npm run build
```

GitHub Actions runs all four checks on the working branch and pull request. A passing build does not by itself prove that the live Firebase rules/indexes have been deployed or that every live workflow has been exercised.

## Firebase / AI Studio handoff

1. Open this repository's working branch and import the `green-fest/` directory into a **new** AI Studio workspace.
2. Connect the existing Firebase project and confirm the exact named database ID above.
3. Confirm Email/Password and Google providers are enabled in Firebase Authentication.
4. Confirm the AI Studio preview and published domains are authorized in Firebase Authentication.
5. Review the Firestore rules and indexes against the existing database before deployment. Do not deploy rules to `(default)`.
6. Test with existing authorized admin accounts and separate test accounts for Participant and Cleaner. Do not use owner accounts as demo records.
7. Publish from AI Studio only after the role, public-reporting, application-review and assignment workflows have been tested.

See [Setup and Deployment](docs/SETUP_AND_DEPLOYMENT.md), [Architecture](docs/ARCHITECTURE.md), [Database Schema](docs/DATABASE_SCHEMA.md), [Security](docs/SECURITY.md), and [Testing](docs/TESTING.md).
