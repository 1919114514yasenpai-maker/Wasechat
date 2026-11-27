# Security Summary

**Reviewed Files**: 10 (`firestore.rules`, `server.ts`, `public/sw.js`, `cloudflare-worker/src/index.ts`, `src/App.tsx`, `src/lib/security/pushValidation.ts`, `src/lib/security/webauthnServer.ts`, `src/lib/security/localKeyVault.ts`, `src/lib/security/e2ee.ts`, `src/components/settings/NotificationTestView.tsx`)
**Issues Resolved**: 5 (4 Security Audit Vulnerabilities + 1 E2EE Key Stability & Decryption Reliability Hardening)

### Issues Resolved

| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Legacy Account Hijack & Secret Exposure | `firestore.rules` | 609-707 | A signed-in client could read `users_secrets/{userId}` on unmigrated legacy accounts and bind `authUid`/`authUids` to a legacy `users/{userId}` profile from client code without server-side password verification. | High | Fixed | Removed the unverified legacy client migration rule in `users/{userId}` and restricted `users_secrets/{userId}` `get` access strictly to `ownsCustomId(appId, userId) \|\| isAdmin(appId)`. |
| Non-Public Timeline Post Exposure | `firestore.rules`, `src/App.tsx` | `firestore.rules:76-82,825-827`; `src/App.tsx:2897-2935` | `timeline` read rules permitted any signed-in user to `get`/`list` posts marked `mutual`, `followers`, or `following`. | High | Fixed | Added `isReadableTweet(appId, data)` enforcing `public`/no-visibility, author ownership, or admin access on `timeline` `get`/`list`, and split the `src/App.tsx` listener into index-free `where('visibility', '==', 'public')` and `where('u', '==', loginUser.id)` queries. |
| Private Room Self-Join, `passHash` Exposure & DM Fallback | `firestore.rules`, `src/App.tsx` | `firestore.rules:64-90,731-781,880-907`; `src/App.tsx:2699-2750,5425-5454,7966,14316` | Any signed-in user could read private room metadata (`passHash`), append themselves to `rooms/{roomId}` (`members`/`memberUids`), or hit DM fallback branches missing `participantUids`. | High | Fixed | Restricted private `rooms` reads via `isReadableRoom`, removed client self-join from `rooms` `update` (creator invite, member self-leave, or admin only), required `memberUids` on private room creation, enforced `participantUids` on `dm_*` `messages`, and updated room/DM queries and invite flows in `src/App.tsx`. |
| Push Relay Abuse & External URL Redirect | `server.ts`, `public/sw.js`, `src/lib/security/pushValidation.ts`, `src/App.tsx`, `src/components/settings/NotificationTestView.tsx` | `server.ts:148-260`; `public/sw.js:121-243`; `src/lib/security/pushValidation.ts:1-84`; `src/App.tsx:7354-7357,7710`; `NotificationTestView.tsx:46-54` | Push requests previously supported an external unauthenticated Cloudflare Worker relay and accepted arbitrary notification target `url` values without verifying subscription ownership, room mute status, or recent sender message authorization. | Medium | Fixed (Client/Server) / Needs Follow-Up (External Worker) | Removed the external push Worker and `.run.app` fallback from `src/App.tsx`; enforced Firebase ID token authentication, target subscription ownership verification, room mute checks, sender/message/room verification, and strict same-origin relative path/room allowlisting in `server.ts`, `src/lib/security/pushValidation.ts`, and `public/sw.js`. |
| E2EE Key Loss & Decryption Failures After Updates/Time | `src/lib/security/localKeyVault.ts`, `src/lib/security/e2ee.ts`, `src/App.tsx` | `localKeyVault.ts:45-57,192-215`; `e2ee.ts:248-340,860-1084`; `src/App.tsx:2549,4505-4695,4982-5025,5137-5280` | Transient IndexedDB/WebKit contention during service worker updates, premature `e2eeAutoSyncedUserRef` locking before key-vault sync settled, stale ciphertext decryption caches on edited messages, and unguarded fallback key generation could overwrite keys or leave DM/Private messages undecryptable over time. | High | Fixed | Added `navigator.storage.persist()`, IDB retry & anti-overwrite guards blocking master-key regeneration when vault blobs/keys exist, safe ephemeral fallback without overwriting stored blobs, ciphertext-signature-aware decryption caching (`clearE2eeRuntimeCaches`), and `pubB64`-scoped vault sync completion locking so public keys are never silently overwritten while vault unsealing is pending. |

### Safeguards Verified

| Area | File | How It's Protected |
|---|---|---|
| Firebase ID Token & Push SSRF Guard | `server.ts`, `src/lib/security/pushValidation.ts`, `src/lib/security/webauthnServer.ts` | `/api/send-push` verifies the Firebase ID token, validates `subscription.endpoint` against allowlisted HTTPS push services (`isSafePushEndpoint`), confirms endpoint ownership against the target `users/{targetUserId}` document, enforces `mutedRooms`, and validates `senderUserId` + non-banned status + recent (`<= 5 min`) `messages/{messageId}` + DM/private room membership on cross-user pushes. |
| Service Worker Notification Redirect Defense | `public/sw.js` | `sanitizeRoomId` and `sanitizeNotificationUrl` reject protocol-relative URLs, backslashes, and cross-origin URLs, ensuring notification clicks only focus or open same-origin `/` or `/?room=<id>` targets. |
| Passkey Worker Separation | `cloudflare-worker/src/index.ts`, `cloudflare-worker/wrangler.toml` | Inspected the Cloudflare Worker in this repository (`wasechat-passkey-worker`); it handles FIDO2/WebAuthn + ML-DSA-65 passkey challenge/verification only and contains no push relay endpoint. |
| E2EE Private Key Vault Protection | `src/lib/security/localKeyVault.ts`, `src/lib/security/e2ee.ts` | Non-extractable Web Crypto AES-256-GCM keys in IndexedDB protect local E2EE private keys without storing plaintext keys in `localStorage`, while preserving historical peer/own keypairs for seamless backward decryption across key rotations or vault restores. |
| Dependency Audit | `package.json`, `package-lock.json` | Ran read-only `npm audit --omit=dev --audit-level=moderate`. Production `@grpc/grpc-js` advisories are transitive under `firebase@^12.14.0` (upgrade path would force a breaking downgrade to `firebase@9.14.0`); other flagged packages (`baseline-browser-mapping`, `browserslist`, `protobufjs`, `qs`, `source-map-js`) are build/tooling transitive dependencies. |

### Verification & Needs Follow-Up Items
- **Passed Locally**:
  - `NODE_OPTIONS=--experimental-vm-modules npx jest --preset ts-jest/presets/default-esm --testEnvironment node src/lib/security/pushValidation.test.ts` — 7/7 tests passed.
  - `npm run lint` (`tsc --noEmit && eslint .`) — passed with zero errors.
  - `npm run build` (`vite build && esbuild server.ts`) — passed (`dist/index.html`, Vite chunks, and `dist/server.cjs`).
- **Needs Follow-Up**:
  1. **Deploy Updated Security Rules**: Run `npm run deploy:rules` (`firebase deploy --only firestore:rules`) so production Firestore enforces all hardened rules (`users`, `users_secrets`, `timeline`, `rooms`, `messages`).
  2. **Backend Push Secrets**: Ensure `VAPID_PRIVATE_KEY` (and `FIREBASE_SERVICE_ACCOUNT_JSON` if server-side Admin/REST verification without caller token fallback is desired) is configured in the hosting runtime environment serving `/api/send-push`.
  3. **External Push Cloudflare Worker (`wasechat-push.1919114514yasenpai.workers.dev`)**: This repository no longer calls that external Worker, and its source code is outside this repository (`cloudflare-worker/` only contains `wasechat-passkey-worker`). Disable/delete that external push Worker or add Firebase ID token + endpoint ownership + URL allowlist validation in its repository to prevent direct external abuse.
  4. **Firestore Rules Emulator Suite (Requires Java JRE)**: `java` is not installed in this container (`which java` returned empty), so `@firebase/rules-unit-testing` cannot boot the local Firestore Emulator here. Run `firebase emulators:exec --only firestore "NODE_OPTIONS=--experimental-vm-modules npx jest --preset ts-jest/presets/default-esm --testEnvironment node src/firebase/firestore.rules.test.ts"` in CI/local dev with Java installed to execute Payloads `[1]`–`[30]`. Note that `Payload [14]` shares `users` update evaluation complexity and should be checked against emulator document-access limits if testing with full rules coverage.

---

## PoC Verification

### 1. Legacy Profile UID Hijacking & Secret Read Bypass

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Ownership Verification & Secret Read Exposure |
| Impact | High |
| Affected File | `firestore.rules:609-707` |
| Test Scenario | Authenticated attacker (`attacker_uid`) attempts to read `users_secrets/legacy_target` or update `users/legacy_target` (`authUid: 'attacker_uid'`) without owning the legacy account. |

#### How It Was Fixed
Removed the unverified client-side legacy migration branch on `users/{userId}` and eliminated legacy client read exceptions on `users_secrets/{userId}`, requiring verified UID ownership (`ownsCustomId` / `matchesAuthUidInUserData`) or verified email/admin status.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `attacker_uid` issues `get` on `users_secrets/legacy_target` or `update` on `users/legacy_target` setting `authUid: 'attacker_uid'`. | Request evaluated against `firestore.rules` |
| 2 | `users_secrets/{userId}` (`firestore.rules:699-703`) checks `ownsCustomId(appId, userId) \|\| isAdmin(appId)`. Neither matches `attacker_uid`. | **Denied (permission-denied)** |
| 3 | `users/{userId}` `update` (`firestore.rules:609-692`) checks admin, existing `authUid`/`authUids` ownership (`firestore.rules:616`), or verified Firebase email (`firestore.rules:681-691`). Since `legacy_target` has no matching `authUid`/`authUids` or verified email claim for `attacker_uid`, all update branches evaluate false. | **Blocked Safely** |

#### Conclusion
**Fix Verified** - Client callers can no longer read another user's legacy secrets or attach their Firebase UID to an unlinked legacy profile.

---

### 2. Non-Public Timeline Post Disclosure

#### Summary
| Field | Value |
|---|---|
| Issue Type | Excessive Collection Read Access |
| Impact | High |
| Affected File | `firestore.rules:76-82,825-827`, `src/App.tsx:2897-2935` |
| Test Scenario | Non-author `bob_uid` attempts `get` on `timeline/tweet_mutual` (`visibility: 'mutual'`) or an unfiltered `collection('timeline').get()` query. |

#### How It Was Fixed
Added `isReadableTweet(appId, data)` enforcing `visibility == 'public'` (or absent/null legacy visibility), author ownership (`ownsCustomId(appId, data.u)`), or admin access, and updated the frontend timeline subscription to run separate index-free `visibility == 'public'` and `u == loginUser.id` queries.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `bob_uid` requests `timeline/tweet_mutual` (`visibility: 'mutual'`, `u: 'alice'`) or lists `timeline` without `where('visibility', '==', 'public')`. | Request enters `timeline/{tweetId}` rule |
| 2 | `firestore.rules:826-827` evaluates `isReadableTweet(appId, data)` at `firestore.rules:76-82`. | Visibility is `'mutual'` (not `'public'`), `ownsCustomId(appId, 'alice')` is false for `bob_uid`, and `isAdmin(appId)` is false. |
| 3 | Rule rejects the `get` and blanket `list`; legitimate clients (`src/App.tsx:2903-2920`) receive public posts via `where('visibility', '==', 'public')` and own restricted posts via `where('u', '==', loginUser.id)`. | **Blocked Safely** |

#### Conclusion
**Fix Verified** - Non-public timeline posts are unreadable by other signed-in users while public and author queries continue working without composite indexes.

---

### 3. Arbitrary Private Room Self-Join, `passHash` Exposure & DM Fallback Bypass

#### Summary
| Field | Value |
|---|---|
| Issue Type | Broken Room Access Control & DM Participant Check |
| Impact | High |
| Affected File | `firestore.rules:64-90,731-781,880-907`, `src/App.tsx:2699-2750,5425-5454,7966,14316` |
| Test Scenario | Outsider `eve_uid` attempts to read `rooms/pri_secret` (containing `passHash`), self-append to `members`/`memberUids`, or inject a DM message lacking `participantUids`. |

#### How It Was Fixed
Restricted private room metadata reads via `isReadableRoom`, removed client self-join from `rooms` `update` rules (restricting joins to creator invites in `App.tsx`, allowing self-leave only), tightened `isPrivateRoomMember` to check `memberUids` or creator ownership, and required `participantUids` on `dm_*` and `pri_*` `messages`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `eve_uid` reads `rooms/pri_secret` (`isPrivate: true`, `passHash: '...'`) or sends `update({ members: ['alice', 'eve'], memberUids: ['alice_uid', 'eve_uid'] })`. | Request enters `rooms/{roomId}` rule |
| 2 | `rooms` `get`/`list` (`firestore.rules:881-882`) calls `isReadableRoom` (`firestore.rules:84-90`), rejecting non-members (`eve_uid` not in `memberUids` and not `creator`). | **Denied (permission-denied)** |
| 3 | `rooms` `update` (`firestore.rules:893-907`) only permits `creator`, admin, or existing `memberUids` shrinking `memberUids` (self-leave). Appending an outsider UID fails. | **Denied (permission-denied)** |
| 4 | `alice_uid` or an attacker creates a `dm_*` message omitting `participantUids`: `messages` `create` (`firestore.rules:763-773`) requires `'participantUids' in incoming()` and `request.auth.uid in incoming().participantUids`. Client senders populate `participantUids` via `resolveDmParticipantsAsync` (`src/App.tsx:7966`). | **Blocked Safely** |

#### Conclusion
**Fix Verified** - Outsiders cannot read private room passcodes, self-join private rooms, or send/query DM messages without validated `participantUids`.

---

### 4. Unauthenticated Push Notification Relay & Cross-Origin Notification URL Redirect

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Server Authorization & Open Redirect in Notification Handler |
| Impact | Medium |
| Affected File | `server.ts:148-260`, `public/sw.js:121-243`, `src/lib/security/pushValidation.ts:1-84`, `src/App.tsx:7354-7357,7710` |
| Test Scenario | Attacker sends `POST /api/send-push` with `{ subscription: { endpoint: 'https://fcm.googleapis.com/...' }, targetUserId: 'victim', url: 'https://evil.example.com/phish', roomId: 'dm_attacker_victim' }` without owning a recent verified message in that room. |

#### How It Was Fixed
Removed the external push Worker URL and fallback domain from `src/App.tsx`, enforced Firebase ID token authentication and full Firestore sender/message/subscription/mute verification in `server.ts`, and applied strict relative-path URL sanitization in both `server.ts` and `public/sw.js`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Client sends `POST /api/send-push` with spoofed `url: 'https://evil.example.com/phish'` or unowned `subscription.endpoint`. | Request enters `server.ts:148` |
| 2 | `server.ts:153-163` verifies `Authorization: Bearer <idToken>` via `verifyFirebaseIdToken`. Missing/invalid tokens return `401`. | **Token Validated** |
| 3 | `server.ts:169-186` calls `isSafePushEndpoint`, `sanitizePushRoomId`, and `sanitizePushUrl` (`src/lib/security/pushValidation.ts:5-51`). `'https://evil.example.com/phish'` fails `SAFE_PUSH_URL_REGEX`, returning `400`. | **URL Rejected (`400`)** |
| 4 | Even with a valid relative URL (`'/?room=dm_attacker_victim'`), `server.ts:204-210` verifies `subscription.endpoint` is registered on `users/{targetUserId}` and not muted (`mutedRooms`), and `server.ts:212-259` confirms `senderUserId` ownership, non-banned status, a matching `messages/{messageId}` created within 5 minutes, and room membership. | **Blocked (`403`)** |
| 5 | In the browser, `public/sw.js:127-142,162-163,227-242` independently re-sanitizes `notification.data.url` and `roomId` so only same-origin `/` or `/?room=<id>` targets can be opened. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Same-origin `/api/send-push` and `public/sw.js` block unauthorized third-party push relays, endpoint spoofing, muted-room spam, and cross-origin notification redirects (subject to disabling the external Cloudflare push Worker outside this repo).

---

### 5. E2EE Key Loss Across Updates & Decryption Cache Desync

#### Summary
| Field | Value |
|---|---|
| Issue Type | Race Condition & Key/Cache Consistency Failure |
| Impact | High |
| Affected File | `src/lib/security/localKeyVault.ts:45-57,192-215`, `src/lib/security/e2ee.ts:248-340,860-1084`, `src/App.tsx:2549,4505-4695,4982-5025,5137-5280` |
| Test Scenario | User reloads after a service worker update or Safari idle session where IndexedDB responds slowly (`blobPresent && !value`) while `e2ee_key_vaults/{userId}` also exists in Firestore. |

#### How It Was Fixed
Added storage persistence requests, IDB retry + anti-overwrite master-key guards, non-destructive ephemeral fallbacks when existing IDB blobs fail transiently, ciphertext-signature-based decryption cache invalidation, and `pubB64`-scoped vault sync gating so public keys are never overwritten before cloud vault unsealing settles.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | App boots after SW update; `localKeyVault.ts:57` requests `navigator.storage.persist()` (`localKeyVault.ts:45-53`). | Browser reduces storage eviction |
| 2 | `getPersistentDeviceMasterKey` (`localKeyVault.ts:192-213`) retries after 120ms on transient WebKit lock contention and refuses to overwrite master keys if `STORE_BLOBS` or `STORE_KEYS` already contain data. | Existing encrypted vault preserved |
| 3 | `getOrCreateUserE2eeKeyPair` (`e2ee.ts:248-340`) retries once if `blobPresent && !value`, and on persistent unseal failure sets `ephemeral: true, vaultUnsealFailed: true` without clobbering the stored vault blob. | Existing local keys preserved |
| 4 | `src/App.tsx:4505-4605` keeps `e2eeAutoSyncedUserRef` unset until vault resolution succeeds, and `e2eePubSyncedRef` (`src/App.tsx:4630-4695`) blocks publishing an ephemeral/unsettled public key to `users/{userId}` while cloud vault restoration (`needs_passphrase`) is pending. `clearE2eeRuntimeCaches` (`e2ee.ts` + `src/App.tsx:5137-5280`) invalidates stale decryption entries after key restore or message edits. | **Handled Safely** |

#### Conclusion
**Fix Verified** - App updates and transient storage stalls no longer silently overwrite user E2EE keys or trap decrypted messages behind stale caches.
