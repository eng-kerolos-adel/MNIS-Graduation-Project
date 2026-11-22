# MNIS — Firebase Development & Pre-Deployment Guide

This repository is wired to Firebase project **`mnis-egypt-dev`** (`MNIS Egypt Dev`) for **local development and pre-deployment readiness** without modifying PostgreSQL/Prisma as the clinical source of truth and without weakening MNIS authentication or field-level encryption.

> **Status:** Local configuration, SDKs, security rules, and hosting definitions are ready. **No live deployment (`firebase deploy`) has been executed yet.**

---

## 1. Firebase Project & Registered Applications

| Target | Firebase App ID / Resource | Notes |
| --- | --- | --- |
| **Firebase Project** | `mnis-egypt-dev` (`Project Number: 994868849909`) | Console: `https://console.firebase.google.com/project/mnis-egypt-dev/overview` |
| **Android App (`mnis_app`)** | `1:994868849909:android:0c6d6e96438556437b29bc` | Package: `com.kerolosadel.mnis_app` (`mnis_app/android/app/google-services.json`) |
| **Web App (`mnis-portal`)** | `1:994868849909:web:a22f565403d5e1667b29bc` | Next.js 16 Portal (`mnis-portal/.env.local`, `mnis-portal/apphosting.yaml`) |
| **Web App (`mnis_app` Web)** | `1:994868849909:web:e340a60fe0d820a27b29bc` | Flutter Web (`mnis_app/lib/firebase_options.dart`, target `citizen-web`) |
| **Cloud Firestore** | `(default)` in `eur3` | Configured in `firebase.json` (Zero-PII Real-Time Layer) |
| **API Gateway Hosting Target** | `api-gateway` -> `mnis-egypt-dev-api` | Rewrites `/v1/**` & `/health` to Cloud Run `mnis-api` (`europe-west1`) |
| **Citizen Web Hosting Target** | `citizen-web` -> `mnis-egypt-dev-citizen` | Serves `mnis_app/build/web` |
| **Staff Portal App Hosting** | `backendId: mnis-portal` (`rootDir: mnis-portal`) | Uses `mnis-portal/apphosting.yaml` |

---

## 2. Security & Architecture Guarantees

1. **PostgreSQL + Prisma Preserved (`mnis-api/prisma/schema.prisma` untouched):**
   - All PHI/PII, AES-256-GCM encrypted fields, HMAC blind indexes, signed prescription hashes, ACID `$transaction`s, and `AuditLog` remain exclusively in PostgreSQL.
   - **Firebase Data Connect** was intentionally skipped to avoid duplicating or weakening clinical tables managed by Prisma.
2. **MNIS Auth Bridge (Custom Tokens):**
   - Users continue signing in via National ID / staff credentials (`POST /v1/auth/login`) with Argon2id, lockouts, rotating refresh tokens, and Flutter biometric app-lock.
   - Authenticated users whose `mustChangePassword == false` exchange their JWT at `POST /v1/auth/firebase-token` for a server-signed **Firebase Custom Token** carrying verified RBAC claims (`role`, `facilityKey`, `patientId`).
3. **Zero-PII Real-Time Firestore Layer (`firestore.rules`):**
   - `live_queues/{doctorId}`, `live_er/{facilityKey}`, and `user_signals/{userId}` contain counters/ticket numbers/status pulses ONLY and deny all client writes (`allow write: if false`).
   - `user_preferences/{userId}` stores non-PII UI preferences (`locale`, `theme`, `realtimeEnabled`) under owner-only symmetric `create`/`update` validation.
4. **FCM HTTP v1 Upgrade:**
   - `NotificationsService` (`mnis-api/src/notifications/notifications.module.ts`) now uses `firebase-admin` Messaging v1 (`sendEachForMulticast`) with automatic dead-token cleanup instead of legacy FCM keys.
5. **AI Logic + App Check + Remote Config:**
   - Gemini model identifier is driven dynamically by Remote Config key `ai_gemini_model` (default `gemini-3.8-flash` — `gemini-2.0-*` and `gemini-2.5-flash` are never used).
   - Both `mnis-portal` and `mnis_app` reject prompts containing 14-digit National IDs and enforce signed-in auth + App Check.
6. **Crashlytics (Android Only):**
   - Enabled only on `!kIsWeb` and records only the pseudonymous MNIS user UUID (`setUserIdentifier(user.id)`), never PII or medical fields.

---

## 3. Running Locally for Development

### Prerequisite for Firebase Local Emulator Suite
> **Important:** `firebase-tools` emulators require **JDK 21 or newer** on `PATH`. If `java -version` shows JDK 17, install Temurin/OpenJDK 21+ before launching `emulators:start`.

### A. Start Firebase Local Emulator Suite
From the repository root (`d:\My-Important-Projectes\MNIS`):

```bash
npx -y firebase-tools@latest emulators:start --project mnis-egypt-dev
```

Emulator ports configured in `firebase.json`:
- **Emulator UI**: `http://127.0.0.1:4000`
- **Auth Emulator**: `127.0.0.1:9099`
- **Firestore Emulator**: `127.0.0.1:8080`
- **Hosting Emulator (`citizen-web` / `api-gateway`)**: `127.0.0.1:5000`
- **App Hosting Emulator**: `127.0.0.1:5004`

### B. Start `mnis-api` (NestJS)
In `mnis-api/.env`, `FIREBASE_PROJECT_ID=mnis-egypt-dev` is configured cleanly. To connect `mnis-api` to local Auth & Firestore Emulators, uncomment in `mnis-api/.env` (or pass in shell):
- `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099`
- `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080`

Then start:
```bash
cd mnis-api
npm run start:dev
```
*(For real live FCM delivery or non-emulator custom token minting outside Cloud Run, set `FIREBASE_SERVICE_ACCOUNT_JSON` or `GOOGLE_APPLICATION_CREDENTIALS`.)*

### C. Start `mnis-portal` (Next.js 16)
`mnis-portal/.env.local` already has the `mnis-egypt-dev` Web SDK config and `NEXT_PUBLIC_USE_FIREBASE_EMULATORS=true`:

```bash
cd mnis-portal
npm run dev
```
Or emulate via Firebase App Hosting (`apphosting.emulator.yaml` is already configured and gitignored).

### D. Run `mnis_app` (Flutter — Android Emulator or Web)
With local emulators running:
```bash
cd mnis_app
# Android Emulator (uses 10.0.2.2 automatically for both MNIS API & Firebase Emulators)
flutter run --dart-define=USE_FIREBASE_EMULATORS=true

# Flutter Web / Chrome
flutter run -d chrome --dart-define=USE_FIREBASE_EMULATORS=true
```
Check runtime logs (`Logcat` / Chrome DevTools) for the auto-generated **App Check Debug Token** UUID and register it in Firebase Console (**App Check > Apps > Manage debug tokens**) when testing against live Firebase services.

---

## 4. Checklist When You Are Ready to Deploy Later

1. **Upgrade Billing Plan for Cloud Run & App Hosting (if using SSR / Containers):**
   - `https://console.firebase.google.com/project/mnis-egypt-dev/overview?purchaseBillingPlan=metered`
2. **Review Security Rules & Remote Config Before Deploying:**
   - Carefully review and harden [`firestore.rules`](./firestore.rules) and [`remoteconfig.template.json`](./remoteconfig.template.json).
3. **Provision Live Services & Rules:**
   ```bash
   npx -y firebase-tools@latest firestore:databases:create "(default)" --location=eur3 --project mnis-egypt-dev
   npx -y firebase-tools@latest deploy --only firestore,remoteconfig --project mnis-egypt-dev
   npx -y firebase-tools@latest init ailogic --project mnis-egypt-dev
   ```
4. **Deploy Backend (`mnis-api` on Cloud Run), Portal (`App Hosting`), & Flutter Web (`Hosting`):**
   - Build & deploy `mnis-api/Dockerfile` to Cloud Run (`serviceId: mnis-api`, `region: europe-west1`) and ensure Cloud Run's runtime service account has **Service Account Token Creator** (`roles/iam.serviceAccountTokenCreator`) if minting Custom Tokens via ADC without `FIREBASE_SERVICE_ACCOUNT_JSON`.
   - Set `API_URL` secret for App Hosting (`npx -y firebase-tools@latest apphosting:secrets:set mnis-api-url --project mnis-egypt-dev`) and configure live `NEXT_PUBLIC_RECAPTCHA_ENTERPRISE_SITE_KEY`.
   - Build Flutter Web (`flutter build web`) and deploy Hosting + App Hosting:
     ```bash
     npx -y firebase-tools@latest deploy --only hosting,apphosting --project mnis-egypt-dev
     ```
