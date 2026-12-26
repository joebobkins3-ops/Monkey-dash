# Canopy Rush — Security Specification

## Data Invariants
1. A `players/{userId}` document can only be read, created, or updated by its authenticated owner (`request.auth.uid == userId`), and `userId` / `createdAt` are immutable.
2. No PII (email, phone, address) is stored in either `players` or `leaderboard`.
3. `leaderboard/{entryId}` is publicly readable (`get`, `list`) with strict key/type/size bounds so rankings and ghost races work even for guests, while writes require a verified signed-in user matching `userId`.
4. All strings enforce `.size()` bounds; all IDs match `^[a-zA-Z0-9_\-]+$`; all arrays (`ownedSkins`, `ownedTrails`, `ghostSamples`) enforce hard `.size()` limits; all timestamps match `request.time`.
5. No shadow/ghost fields are allowed (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update).

## Dirty Dozen Adversarial Payloads
1. Unauthenticated read of `/players/user1` -> `PERMISSION_DENIED`.
2. Cross-user read of `/players/user2` while signed in as `user1` -> `PERMISSION_DENIED`.
3. Identity spoofing on create `/players/user1` with `{ userId: "user2", ... }` -> `PERMISSION_DENIED`.
4. Shadow field injection `{ ..., isAdmin: true }` on `/players/user1` -> `PERMISSION_DENIED`.
5. Negative `bananaBank: -50` or absurd `bananaBank: 99999999` -> `PERMISSION_DENIED`.
6. Oversized `displayName` (> 24 chars) on `/leaderboard/{entryId}` -> `PERMISSION_DENIED`.
7. Ghost array flooding (`ghostSamples.size() == 200`) on `/leaderboard/{entryId}` -> `PERMISSION_DENIED`.
8. Unverified email (`email_verified == false`) attempting to post to `/leaderboard/{entryId}` -> `PERMISSION_DENIED`.
9. Spoofed `createdAt` timestamp != `request.time` -> `PERMISSION_DENIED`.
10. Cross-user overwrite of someone else's `/leaderboard/{entryId}` -> `PERMISSION_DENIED`.
11. Invalid ID poisoning (`/players/bad$id...`) -> `PERMISSION_DENIED`.
12. Mutating immutable `userId` or `createdAt` during update -> `PERMISSION_DENIED`.
