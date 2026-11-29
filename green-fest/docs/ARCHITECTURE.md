# GreenFest — Application Architecture

## Product boundary

GreenFest is a bilingual BAUST campus cleanliness and waste-management application. The canonical frontend lives in this directory and is a client-rendered React 19 + TypeScript SPA built with Vite 8 and Tailwind CSS v4.

The application connects directly to Firebase Authentication and the existing named Cloud Firestore database. It does not require Cloud Functions, Firebase Admin SDK, Cloud Run, or Firebase Storage.

## Runtime stack

- React 19, TypeScript 7, Vite 8
- Firebase Authentication: Google and Email/Password
- Cloud Firestore named database: `ai-studio-853ea243-c0d3-4b8a-a498-955241de40e4`
- Leaflet / OpenStreetMap for campus mapping
- Recharts for operational analytics
- English/Bangla localization and light/dark themes

## Application layers

- `src/pages/`: public routes, authentication and application entry screens
- `src/components/`: shared layouts, dialogs, maps, registration and data-state components
- `src/features/admin/`: Admin and Super Admin operations
- `src/features/cleaner/`: Cleaner operational portal
- `src/features/participant/`: Participant portal
- `src/context/`: authentication, role resolution, theme and language state
- `src/services/auth/`: Firebase Authentication and profile onboarding
- `src/services/firestore/`: domain-specific Firestore reads and writes
- `src/utils/` and `src/schemas/`: workflow rules, campus hierarchy, formatting and input validation

## Roles and access

The primary portals are Participant, Cleaner, Admin and Super Admin. The application also retains legacy Volunteer and Waste Manager role identifiers for compatibility with older records and station-based workflows; these legacy identifiers must not be treated as automatic Cleaner permissions.

- Participant: own profile, own contributions, points/rewards and participant features.
- Cleaner: assigned campus zones/areas, attendance, tasks, issue handling and waste collection workflows.
- Admin: operational review, assignment, campus configuration and day-to-day management.
- Super Admin: protected role governance and elevated system controls.

A user can hold multiple explicitly granted roles, but role selection in the UI is not an authorization boundary. Firestore rules must enforce every protected read and write independently.

## Important data flows

1. Authentication resolves the Firebase user, profile and role document before the portal is rendered.
2. A new participant is granted Participant only through the explicit participant-registration flow.
3. Cleaner onboarding is stored as an application and remains pending until an authorized Admin approves it and assigns operational scope.
4. Public campus pages read only non-private information.
5. Public issue reporting creates a validated report without requiring an account; it must not expose private collections.
6. Operational writes are performed through Firestore services and checked by Firestore Security Rules.

## Data and trust boundaries

The browser is an untrusted client. UI checks improve usability but do not replace Security Rules. Any calculation, approval, role grant, assignment or destructive operation must be protected by rules and validated against the existing document state. This Spark-tier architecture avoids server-only Firebase products, so the rule set is especially important.

All live data is preserved during code maintenance. Demo data must be explicitly marked internally and must never be confused with real account or operational records.

## Current onboarding and reporting routes

- `/volunteer-apply`: separate Volunteer application.
- `/cleaner-apply`: separate Google-authenticated Cleaner application; submission grants no operational role.
- `/report-issue`: public no-login report form with reporter identity and cascading live campus location selectors.
- Admin's Cleaner tab includes a separate Cleaner application review queue. Approval assigns a final existing Zone and provisions the Cleaner operational profile.
- Public guide and Participant portal read active schedules and waste categories from Firestore; they do not substitute hard-coded campus seed records when live configuration is absent.
- Assignment coverage is generated from the live Zones collection. Hard-coded five-zone seed topology and proposed assignment slots have been removed from production code.
