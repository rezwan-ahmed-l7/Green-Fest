# GreenFest — Setup, Configuration & Deployment Guide

## Firebase Project Details
- **Firebase Project ID**: `utilitarian-dominion-3bpf3`
- **Firestore Database ID**: `ai-studio-853ea243-c0d3-4b8a-a498-955241de40e4`
- **Config File**: `/firebase-applet-config.json` (auto-loaded by `/src/services/firebase/client.ts`)

## Required Firebase Console Steps (Manual)
1. **Enable Authentication Providers**:
   - Open Firebase Console -> Project `utilitarian-dominion-3bpf3` -> **Authentication** -> **Sign-in method**.
   - Ensure both **Email/Password** and **Google** providers are enabled.
   - Under **Authentication -> Settings -> Authorized domains**, add both preview/production domains:
     - `ais-dev-2nknpscrscuiss7cnlheiw-918936150018.asia-northeast1.run.app`
     - `ais-pre-2nknpscrscuiss7cnlheiw-918936150018.asia-northeast1.run.app`
2. **Deploy Security Rules & Composite Indexes** (source of truth at repo root, mirrored under `firebase/`):
   ```bash
   npx firebase deploy --only firestore:rules,firestore:indexes --project utilitarian-dominion-3bpf3
   ```
3. **Provision Additional Super Admins / Staff**:
   - Have the user register and verify their email.
   - Either sign in as one of the bootstrapped Super Admins (`rezwanahmedtorabee@gmail.com` or `www.gamingstsr1000@gmail.com`) and assign roles in **Super Admin -> Roles & Permissions**, OR create `userRoles/<UID>` in Firestore Console (`roles: ["super_admin", "admin", "participant"]`, `assigned_station_ids: []`, `assigned_zones: []`, `assigned_by: "<UID>"`, `updated_at: <timestamp>`).
   - Note: Only users explicitly granted `'cleaner'` in `userRoles` have access to the BAUST Cleaner Portal and Cleaner operational records.

## Local Development (Firebase Spark Compatible)
```bash
npm install
npm run dev
```

## Production Build & Firebase Hosting Deployment
```bash
npm run lint
npm run build
npx firebase login
npx firebase deploy --only firestore:rules,firestore:indexes,hosting --project utilitarian-dominion-3bpf3
```
