# AlphaXInvest

Luxury Philippine Peso (₱) fixed-tier investment platform built with React, TypeScript, Tailwind CSS, Express, Cloud Firestore, and Firebase Storage.

## Authentication Architecture Change Log

### Direct Cloud Firestore `users` Collection Authentication
Investor signup and sign-in no longer depend on Firebase Authentication (`createUserWithEmailAndPassword`, `signInWithEmailAndPassword`, or Google Sign-In).

**What changed:**
- **Removed Firebase Auth from investor flows**: Removed `createUserWithEmailAndPassword`, `signInWithEmailAndPassword`, `onAuthStateChanged` (in `InvestorApp`), Google Sign-In fallback buttons, and Firebase Console sign-in error prompts from `AuthScreen`, `App.tsx`, and `src/lib/services.ts`.
- **Server-side Signup (`POST /api/auth/signup`)**:
  - Normalizes `mobileNumber` and queries Cloud Firestore `users` (`limit(1)`) to prevent duplicate mobile registrations.
  - Generates a unique user ID (`u_<random>`), hashes the password with salted `crypto.scrypt` (`scrypt$<salt>$<hash>`), and atomically creates `users/{uid}` and non-PII `referral_codes/{code}` in a Firestore transaction.
  - Grants an opening balance of **₱30** when a valid sponsor code exists in `referral_codes/{code}` (storing `referredBy`), or **₱0** with `referredBy: null` otherwise.
  - Sets `withdrawalMethod: null`, `accountName: null`, `accountNumber: null`, and `createdAt: serverTimestamp()`.
- **Server-side Sign In (`POST /api/auth/login`)**:
  - Queries Firestore `users` by `mobileNumber`, verifies the password hash with constant-time comparison (`scrypt` and legacy `pbkdf2` supported), and returns the sanitized user profile without the `password` field.
- **Session Cookies (`SESSION_SECRET`)**:
  - Issues an HMAC-SHA256 signed `alphax_session` cookie (`HttpOnly; Secure; SameSite=None; Partitioned`) verified via `GET /api/auth/session` and cleared via `POST /api/auth/logout`.
  - No user credentials, tokens, or balances are stored in `localStorage` or `sessionStorage`.
- **Firestore Security Rules (`firestore.rules`)**:
  - Updated to permit direct `users`-collection signup, referral lookups, investments, deposits, withdrawals, coupons, and roulette logs while keeping strict schema blueprints, fixed investment tier checks, state-machine transitions, terminal state locks, and immutability guards.
  - Privileged operator actions inside the unlisted `/admin2026` console remain gated by `isAdmin()`.

## Environment Variables
Configure secrets via `.env` or Settings → Secrets (see `.env.example`):
- `SESSION_SECRET`: Secret key used to sign investor and operator sessions.
- `ADMIN_USERNAME` / `ADMIN_PASSWORD`: Credentials for `/admin2026` operator access.

## Running Locally
```bash
npm install
npm run dev
```
