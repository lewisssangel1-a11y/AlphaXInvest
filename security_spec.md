# AlphaXInvest Security Specification

## 1. Data Invariants
1. **Identity Isolation**: Users can only read their own `users/{userId}` document containing PII (`mobileNumber`, `password` hash, payout account details). No non-admin user can `list` `users`, `deposits`, `withdrawals`, `investments`, or `roulette_logs` belonging to another UID.
2. **Referral Signup Integrity**: Opening balance on signup is strictly `0` when `referredBy == null`, or `30` ONLY when `referredBy` matches an existing `referral_codes/{code}` document.
3. **Immutable Audit Fields**: `createdAt`, `userId`, `mobileNumber`, `referralCode`, `referredBy`, `planName`, `cost`, `dailyReturn`, `referenceNumber`, and `code` are immutable after creation.
4. **Fixed Investment Tiers**: Only the six approved tiers (`Spark 150`, `Vertex 300`, `Apex 600`, `Zenith 1200`, `Sovereign 2400`, `Obsidian 4800`) with exact `(cost, dailyReturn, daysRemaining)` values can be created.
5. **Deposit Terminal State**: Deposits are always created with `status: 'pending'`. Only admins can transition `'pending' -> 'approved' | 'rejected'`. Approved/rejected deposits are terminal.
6. **Withdrawal Lifecycle**: Withdrawals are created with `status: 'pending'` by the owner. Only admins can transition `'pending' -> 'approved' | 'rejected'` and `'approved' -> 'paid'`. Rejected and paid withdrawals are terminal.
7. **Single-Use Coupons**: Only admins create or delete coupons. Authenticated users may redeem an unused coupon (`isUsed == false`) exactly once, setting `isUsed: true`, `usedBy: request.auth.uid`, `usedAt: request.time`.
8. **Independent Config Assets**: Only admins modify `settings/appConfig`. Fields `activeDepositQrUrl`, `communityChatLink`, and `communityQrUrl` are strictly independent strings.
9. **Immutable Roulette Logs**: Logs are append-only (`update` and `delete` denied for non-admins) and must satisfy `payout == betAmount * multiplier`, `playerProfit == payout - betAmount`, `houseProfit == betAmount - payout`.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Forged Opening Balance**: `POST /users/{uid}` with `{ balance: 50000, referredBy: null }`.
2. **Fake Referral Bonus**: `POST /users/{uid}` with `{ balance: 30, referredBy: "NONEXISTENT999" }`.
3. **Shadow Field Injection**: `POST /deposits/{id}` with `{ userId: uid, amount: 500, referenceNumber: "REF123", status: "pending", isAdmin: true }`.
4. **Self-Approved Deposit**: `POST /deposits/{id}` with `{ status: "approved" }`.
5. **Non-Admin Deposit Approval**: `PATCH /deposits/{id}` by regular user setting `status: "approved"`.
6. **Cross-User PII Read**: `GET /users/{otherUid}` by regular user.
7. **Unscoped Deposit List**: `LIST /deposits` without `where('userId', '==', uid)` by regular user.
8. **Tampered Investment Plan**: `POST /investments/{id}` with `{ planName: "Spark 150", cost: 1, dailyReturn: 9999 }`.
9. **Double-Spend Coupon**: `PATCH /coupons/{code}` where existing `isUsed == true`.
10. **Non-Admin Coupon Creation**: `POST /coupons/{code}` by regular user.
11. **Withdrawal State Shortcut**: `PATCH /withdrawals/{id}` skipping `'approved'` from `'pending'` to `'paid'`, or mutating `'rejected'` back to `'pending'`.
12. **Oversized ID Poisoning**: `GET /deposits/{150-char-id}` violating `isValidId()`.
