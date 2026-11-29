# GreenFest — Setup, Configuration & Deployment

## 1. Firebase project identity

This app must connect to the existing Firebase project and its **named** Firestore database:

- Project ID: `utilitarian-dominion-3bpf3`
- Database ID: `ai-studio-853ea243-c0d3-4b8a-a498-955241de40e4`
- Firebase client config: `firebase-applet-config.json`
- Firebase CLI target: `.firebaserc`
- Firestore rules: `firestore.rules` (mirror: `firebase/firestore.rules`)
- Firestore indexes: `firestore.indexes.json` (mirror: `firebase/firestore.indexes.json`)

Do not substitute `(default)`. Do not create a new Firestore database, clear existing records, delete Auth users, or overwrite existing user roles during setup.

## 2. Import into Google AI Studio

1. Import the repository's `green-fest/` directory as the application root.
2. Connect Firebase project `utilitarian-dominion-3bpf3`.
3. Verify the selected Firestore database is exactly `ai-studio-853ea243-c0d3-4b8a-a498-955241de40e4`.
4. Keep the checked-in Firebase client config aligned with the connected project. Never paste private service-account credentials into client code.
5. Verify that Email/Password and Google providers are enabled in Firebase Authentication.
6. Add the AI Studio preview and published hostnames to Firebase Authentication's authorized domains when required by the workspace.

## 3. Role and account safety

- Existing real user accounts and their current privileges must be preserved.
- New Participant accounts must receive only the Participant role through the explicit participant-registration flow.
- Cleaner applications must remain pending until an authorized Admin reviews them.
- Applicants must not be able to approve themselves, assign themselves to a zone, or grant themselves operational roles.
- Admin and Super Admin privileges must only be changed through the protected role-management workflow.
- Never use owner accounts as seeded/demo users.

Before publishing, sign in with separate test accounts and verify the expected portal and access boundaries for each role. If an owner account unexpectedly loses a role or lands in the wrong portal, stop and inspect its existing `userRoles/{uid}` document rather than creating a duplicate account.

## 4. Firestore rules and indexes

The checked-in `firestore.rules` and `firestore.indexes.json` are the source files for review. The copies under `firebase/` must remain byte-for-byte synchronized.

Rules and indexes have **not** been confirmed deployed to the live named database by this repository workflow. Review the target database in the Firebase/AI Studio interface before deployment. Deploy only to the named database ID above; never target `(default)`.

## 5. Local quality checks

Requires Node.js 24.

```bash
npm install
npm run lint
npm test
npm run build
```

The GitHub Actions workflow executes these checks on the working branch and pull request.

## 6. Production release checklist

- [ ] AI Studio imports `green-fest/` as the only application root.
- [ ] Firebase project ID and named database ID match this guide.
- [ ] Email/Password and Google authentication work on the preview/published domains.
- [ ] Existing owner accounts and admin privileges remain intact.
- [ ] Participant registration and login resolve to Participant only.
- [ ] Cleaner application stays pending until Admin approval.
- [ ] Admin review, rejection reason, zone/area assignment and reassignment work.
- [ ] Public issue reporting works without an account and does not expose private data.
- [ ] Admin and Super Admin permissions are distinct and enforced by Firestore rules.
- [ ] Firestore rules and indexes have been reviewed and deployed to the named database.
- [ ] No destructive seed/reset/cleanup action has touched real user or operational data.
- [ ] Public pages and all role portals have been checked in desktop and mobile layouts.

Only publish after the checklist has been completed against the connected Firebase project.
