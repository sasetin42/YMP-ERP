# Offline-First Architecture Plan

## Goal
Implement robust offline capabilities for the Yamashita App, ensuring the system remains functional without internet and syncs automatically when connection is restored.

## Tech Stack
- **Framework**: Next.js 14
- **Database**: Firebase Firestore (w/ IndexedDB Persistence)
- **Offline Support**: `next-pwa` (Service Workers)
- **State Management**: React Context / Hooks

## Tasks

### Phase 1: Foundation (Persistence)
- [x] **Enable Firestore Persistence** <!-- agent: database-architect -->
    - **Input**: `src/lib/firebase/config.ts`
    - **Action**: Add `enableIndexedDbPersistence` to Firestore initialization. Add error handling for 'failed-precondition' (multiple tabs).
    - **Verify**: Load app, go offline, refresh, app should load from cache.

### Phase 2: PWA & Caching (Frontend)
- [x] **Configure PWA** <!-- agent: frontend-specialist -->
    - **Input**: `package.json`, `next.config.mjs`
    - **Action**: Install `next-pwa` (if missing), configure `withPWA` in next config.
    - **Verify**: Build generates `sw.js` and `workbox` files.
- [x] **App Manifest** <!-- agent: frontend-specialist -->
    - **Input**: `src/app/manifest.ts`
    - **Action**: Particularize `manifest.ts` or `public/manifest.json` with icons, theme color, etc.
    - **Verify**: Chrome DevTools > Application > Manifest shows valid entries.

### Phase 3: UI & Sync Logic (UX)
- [x] **Offline Indicator** <!-- agent: frontend-specialist -->
    - **Input**: `src/components/ui/offline-indicator.tsx`
    - **Action**: Create component listening to `navigator.onLine`. Show "You are offline. Changes will save automatically." banner.
    - **Verify**: Disconnect network, banner appears. Reconnect, banner disappears.
- [x] **Sync Status Handler** <!-- agent: backend-specialist -->
    - **Input**: `src/hooks/use-offline-status.ts`
    - **Action**: Implement logic to track pending writes (optional, effectively handled by Firestore, but UI feedback is good).
    - **Verify**: Write data while offline -> UI shows "Pending Save". Connect -> UI shows "Saved".

## Phase X: Verification
- [ ] **Offline Write Test**
    - Turn off WiFi.
    - Create new attendance record.
    - Refresh page (should exist in cache).
    - Turn on WiFi.
    - Verify data appears in Firebase Console.
- [ ] **Security Scan**
    - Run `python .agent/skills/vulnerability-scanner/scripts/security_scan.py .`
- [ ] **Build Verification**
    - Run `npm run build` to ensure PWA generation works.
