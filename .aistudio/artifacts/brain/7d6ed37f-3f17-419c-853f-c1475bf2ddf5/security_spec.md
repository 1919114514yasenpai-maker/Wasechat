# Wasechat Security Specification

This document defines the security invariants and "Dirty Dozen" test payloads for Wasechat to ensure a zero-trust architecture.

## Data Invariants

1.  **Identity Integrity**: A user can only create or update documents where the `u` (user) or `creator` field matches their own registered ID.
2.  **Immutability**: Once created, `id`, `u`, `creator`, and `time` fields cannot be changed.
3.  **Relational Sync**:
    *   A message or tweet can only be created if the authoring user document exists.
    *   A message can only be sent to a room that exists.
    *   A reply can only be created if the parent tweet exists.
4.  **Admin Privileges**: Only verified administrators can write to `news`, `bans`, `policy`, `shop_themes`, and `shop_stickers`.
5.  **PII Isolation**: Users can only `get` their own `users_secrets` document. `list` is forbidden.
6.  **Friendship Privacy**: A user can only see friendship status documents where they are either the `user` or the `friend`.
7.  **Message Privacy**: Private room messages can only be read by members of that room.
8.  **Ban Enforcement**: Users present in the `bans` collection with `banned: true` are blocked from all write operations.

## The "Dirty Dozen" Payloads (Unauthorized Attempts)

| ID | Payload Target | Action | Malicious Intent |
| :--- | :--- | :--- | :--- |
| D1 | `/users/victim` | `update` | Spoofing: Overwriting someone else's profile. |
| D2 | `/users/me` | `update` | Escalation: Setting `isAdmin: true` or `role: 'admin'`. |
| D3 | `/users_secrets/victim` | `get` | PII Leak: Reading another user's password or master key. |
| D4 | `/timeline/t1` | `create` | Identity Spoofing: Posting as another user ID. |
| D5 | `/messages/m1` | `create` | Ghost Message: Sending a message with a 1MB junk content string. |
| D6 | `/news/n1" | `create` | Admin Spoofing: Posting fake official news as a regular user. |
| D7 | `/bans/victim` | `update` | Unbanning: Self-unbanning by setting `banned: false`. |
| D8 | `/friends/f1` | `list` | Social Scraping: Listing all friendships in the system. |
| D9 | `/rooms/r1` | `update` | Hijacking: Changing the room `creator` or `pass`. |
| D10 | `/replies/r1` | `create` | Orphaned Reply: Replying to a non-existent tweet ID. |
| D11 | `/timeline/t1` | `update` | Shadow Update: Adding `isVerified: true` to a tweet. |
| D12 | `/messages/m1` | `create` | Temporal Forge: Setting a fake `time` from the future. |

## Verification Plan

A complete `firestore.rules.test.ts` will be implemented (conceptually) to verify that:
1.  All "Dirty Dozen" payloads return `PERMISSION_DENIED`.
2.  Legitimate operations by authenticated users are allowed.
3.  Admin-only collections are strictly protected.
