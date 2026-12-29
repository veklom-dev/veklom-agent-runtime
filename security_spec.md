# Security Specification — Veklom Autonomous Runtime

## 1. Data Invariants
1. Every document under `/users/{userId}/...` belongs strictly to `userId` (`ownerId == request.auth.uid && request.auth.uid == userId`).
2. Writes require an authenticated user with `request.auth.token.email_verified == true`.
3. Every document ID path variable matches `^[a-zA-Z0-9_\-]+$` and has length `<= 128`.
4. All strings enforce strict min/max lengths matching `firebase-blueprint.json` verbatim.
5. `ownerId` and `createdAt` are immutable on update; `createdAt` and `updatedAt` must equal `request.time`.
6. Audit records in `/users/{userId}/ledger/{entryId}` are strictly append-only (no client `update` or `delete`).
7. Incidents in `/users/{userId}/incidents/{incidentId}` enforce terminal state locking once `status == 'resolved'`.
8. PII (`name`, `contact`, `channelType`) is isolated in `/users/{userId}/private/{docId}`, strictly readable and writable only by the owner.
9. No blanket `isSignedIn()` reads or unbounded client-delegated `list` rules: every `allow list` validates `userId == request.auth.uid` and `resource.data.ownerId == request.auth.uid`.

## 2. Dirty Dozen Attack Payloads (must return PERMISSION_DENIED)
1. **Cross-user read**: User B reads `/users/userA/workers/AGT-001`.
2. **Cross-user list**: User B lists `/users/userA/ledger`.
3. **Identity spoofing**: User A creates worker with `ownerId: "userB"`.
4. **Unverified email write**: User A with `email_verified: false` writes settings.
5. **Shadow / ghost field**: User A creates policy with extra field `isAdmin: true`.
6. **ID poisoning**: User A creates metric with 200-char ID or invalid chars `../../bad`.
7. **Timestamp forgery**: User A creates ledger entry with backdated `createdAt: "2020-01-01T00:00:00Z"`.
8. **Ledger tampering**: User A attempts `update` or `delete` on an existing ledger entry.
9. **Terminal incident reopen**: User A updates an incident whose `existing().status == "resolved"`.
10. **Immutable owner swap**: User A updates policy changing `ownerId` to `"userB"`.
11. **Value poisoning**: User A updates worker `progress` to a string or `name` to a 10KB string.
12. **PII leak**: User B attempts `get` on `/users/userA/private/contact`.
