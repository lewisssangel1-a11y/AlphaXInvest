# AlphaXInvest

Luxury Philippine Peso (₱) fixed-tier investment platform built with React, TypeScript, Tailwind CSS, Express, and Supabase (PostgreSQL, atomic RPCs, and Storage).

## Architecture Overview

### 1. Supabase PostgreSQL & Atomic RPC Layer
All wallet balances, investment plans, deposits, withdrawals, coupons, community settings, and roulette spins persist strictly in Supabase PostgreSQL via `server.ts` using `@supabase/supabase-js` with the server-side `SUPABASE_SECRET_KEY`.

- **Schema & RLS (`supabase/schema.sql`)**: Creates `users`, `referral_codes`, `investments`, `deposits`, `withdrawals`, `coupons`, `app_config` (seeded with `'appConfig'`), and `roulette_logs`, plus the public Storage bucket `admin-qr`. Row Level Security is enabled on every table so direct anonymous/client access is blocked; only the Express backend (service role) performs reads and mutations.
- **Atomic `FOR UPDATE` RPC Functions**: `purchase_investment`, `settle_matured_investments`, `submit_withdrawal`, `redeem_coupon`, `record_roulette_spin`, `admin_approve_deposit`, `admin_reject_deposit`, `admin_approve_withdrawal`, `admin_reject_withdrawal`, and `admin_mark_withdrawal_paid` execute inside PostgreSQL row-level transactions so concurrent requests can never double-credit or double-refund balances. Execution is revoked from `PUBLIC`, `anon`, and `authenticated` and granted solely to `service_role`.
- **Resilient Storage Uploads (`admin-qr/`)**: QR assets are uploaded via authenticated Express multipart upload (`POST /api/admin/upload-qr`, 5 MB limit) to Supabase Storage `admin-qr/`, wrapped in explicit `try/catch/finally` blocks with loading state resets in `finally`.

### 2. Direct `users` Table Authentication
Investor signup and sign-in authenticate directly against the PostgreSQL `users` table using `mobileNumber` and `password`:

- **Signup (`POST /api/auth/signup`)**: Normalizes `mobileNumber`, prevents duplicates, hashes passwords with salted `scrypt`, inserts into `users` and non-PII `referral_codes`, and grants `₱30` opening balance when a valid referral code is supplied (`₱0` otherwise).
- **Sign In (`POST /api/auth/login`)**: Verifies passwords with constant-time comparison and issues an `HttpOnly; Secure; SameSite=None; Partitioned` session cookie (`alphax_session`) signed with `SESSION_SECRET`.
- **Session & Sign Out**: Verified via `GET /api/auth/session` and cleared via `POST /api/auth/logout`. No credentials, tokens, or balances are cached in `localStorage` or `sessionStorage`.

### 3. Hidden Admin Portal (`/admin2026`) & Isolated Admin Session
The unlisted `/admin2026` route (and `/admin2026/*`) loads directly with no public links pointing to it from the investor UI and no credential hints displayed on the login form.

- **Isolated Admin Cookie (`alphax_admin_session`)**: Admin login (`POST /api/admin/login`) validates strictly against server-side `ADMIN_USERNAME` and `ADMIN_PASSWORD` environment variables (defaulting cleanly on the server when unset until overridden in Secrets) and sets a separate `HttpOnly; Secure; SameSite=None; Partitioned` cookie signed with `SESSION_SECRET`.
- **Live Queues & Settlement**: Loads live Supabase data via `GET /api/admin/overview` with reference-number search, status filters, manual Refresh, and confirmation-gated Approve/Reject/Mark as Paid actions, coupon creation/deletion, roulette profit audit logs, and independent `activeDepositQrUrl`, `communityQrUrl`, and `communityChatLink` controls.

### 4. 3-Level First-Plan Referral Bonuses & Downline Investment Milestones
- **Migration (`supabase/migrations/20261229_referral_and_milestones.sql`)**: Creates `public.referral_bonuses` (`UNIQUE (downline_user_id, level)`) and `public.milestone_claims` (`UNIQUE (user_id, milestone_threshold)`) with RLS enabled, `GRANT ALL PRIVILEGES` to `service_role`, `get_downline_plan_volume`, updated `purchase_investment`, and `claim_milestone_reward` atomic RPCs.
- **3-Level First-Plan Referral Bonus**: Triggered atomically inside `purchase_investment` **only when the buyer has zero prior records in `investments`**:
  - Level 1 (Direct Invite): **25%** of plan cost
  - Level 2 (Inviter of Level 1): **2%** of plan cost
  - Level 3 (Inviter of Level 2): **1%** of plan cost
  - Subsequent plan purchases by the same user award **no** referral bonuses.
- **Downline Investment Milestones (Dedicated `Milestones` Tab — Levels 1 & 2 Only)**:
  - Placed in its own top-level navigation item (**Milestones**) directly below **Team & MLM** (moved out of Team & MLM so Team & MLM stays focused on the 3-level referral network and per-member breakdown).
  - **Migration (`supabase/migrations/20261229_milestones_l1_l2_only.sql`)**: Updates `public.get_downline_plan_volume` (and therefore `claim_milestone_reward`) so milestone plan volume and paying/total member counts include **Levels 1 and 2 only** (all Level 3 plans are excluded from milestones, while 3-level first-plan referral bonuses L1: 25%, L2: 2%, L3: 1% remain unchanged).
  - `₱3,000` → `₱100` | `₱6,000` → `₱200` | `₱10,000` → `₱500` | `₱15,000` → `₱700` | `₱30,000` → `₱1,000` | `₱50,000` → `₱3,000` | `₱100,000` → `₱6,000`
  - Unfunded signups contribute `₱0.00`. Each threshold can only be claimed once per user (`milestone_claims` unique constraint).
- **Team & Referral Network UI**:
  - Displays a reminder note confirming rewards (`L1: 25% · L2: 2% · L3: 1%`) apply strictly to each downline member's very first plan purchase.
  - Level filter tabs (`All`, `Level 1 · 25%`, `Level 2 · 2%`, `Level 3 · 1%`) with live member counts and reward subtotals per tab.
  - Mobile-friendly per-member rows showing masked phone number, referral code, level badge (`L1 · 25%` / `L2 · 2%` / `L3 · 1%`), plan status badge (`First Plan Paid` vs `No Plan Yet`), first plan amount/name, join date, and exact reward earned highlighted in gold (`+₱...` or `₱0.00`).
- **API Endpoints**:
  - `GET /api/referrals` (returns `networkSummary` with L1–L3 counts and bonus subtotals, `downlineMembers` across Levels 1–3 joined with `users`, `investments`, and `referral_bonuses` using masked mobile numbers, legacy `referrals`, live `bonuses` history, `totalBonusEarned`, `teamVolume` restricted strictly to **Levels 1 & 2** for milestones, and `milestoneClaims`)
  - `POST /api/milestones/claim` (server-side **Levels 1 & 2** volume validation + atomic balance credit)
  - `GET /api/admin/overview` (includes read visibility for `referralBonuses` and `milestoneClaims` in `/admin2026`)

### 5. Withdrawal Rules, 5% Additive Fee & Negative-Balance Safeguards
- **Migration (`supabase/migrations/20261229_withdrawal_fee_and_guards.sql`)**: Updates `public.withdrawals`, enforces `chk_users_balance_non_negative CHECK (balance >= 0)` on `public.users.balance`, recreates `public.submit_withdrawal`, and updates `public.admin_reject_withdrawal`.
- **Minimum Withdrawal**: `₱150.00` minimum enforced on the client, Express/Vercel API (`POST /api/withdrawals`), SQL RPC (`submit_withdrawal`), and table check constraint (`chk_withdrawals_amount_min CHECK (amount >= 150 AND amount <= 10000000) NOT VALID` so historical records stay intact).
- **5% Additive Processing Fee**: Recomputed strictly server-side inside both `/api/withdrawals` and PostgreSQL (never trusting client-submitted fee or total values):
  - `fee_amount = ROUND(amount * 0.05, 2)`
  - `total_deducted = ROUND(amount + fee_amount, 2)`
  - Example: Withdrawing `₱150.00` requires at least `₱157.50` (`₱150.00` net payout + `₱7.50` fee). Net payout to GCash/Maya remains `₱150.00`.
- **Schema Columns (`public.withdrawals`)**: `amount` (requested/net payout), `fee_amount` (5% fee, `>= 0`), and `total_deducted` (`>= amount`).
- **Atomic Conditional Debit & Double-Spend Protection**: `submit_withdrawal` deducts `total_deducted` using a single atomic conditional update (`UPDATE public.users SET balance = ROUND(balance - v_total, 2) WHERE id = p_user_id AND balance >= v_total`). Zero updated rows immediately abort with `INSUFFICIENT_BALANCE` without creating a withdrawal record, backed by PostgreSQL `CHECK (balance >= 0)`.
- **Full Refund on Rejection (`/admin2026`)**: Rejecting a pending withdrawal calls `admin_reject_withdrawal`, which atomically refunds the full `total_deducted` (`amount + fee_amount`) back to `public.users.balance`.

### 6. Admin User Deletion (`/admin2026`)
- **Migration (`supabase/migrations/20261229_admin_delete_user.sql`)**: Verifies/normalizes foreign keys (`ON DELETE CASCADE` on user-owned records in `referral_codes`, `investments`, `deposits`, `withdrawals`, `roulette_logs`, `referral_bonuses`, and `milestone_claims`; `ON DELETE SET NULL` on `coupons.used_by`) and adds the atomic `public.admin_delete_user(p_user_id TEXT)` RPC (`service_role` only).
- **Endpoint (`DELETE /api/admin/users/:id`)**: Secured by the isolated admin session cookie (`requireAdminSession`) + CSRF verification and powered by `SUPABASE_SECRET_KEY`. Validates the user ID, confirms the target exists, blocks deleting administrator accounts/sessions, and surfaces real Postgres errors instead of swallowing them.
- **Downline Preservation & Auth Scope**: Before deleting the account, `admin_delete_user` sets `referred_by = NULL` on all downline accounts in `public.users` and `public.referral_codes` so innocent downline members remain intact. AlphaXInvest authenticates investors directly against `public.users` (not Supabase `auth.users`), so no separate Auth API deletion is required.
- **UI**: The Investors (Registered Users) tab in `/admin2026` includes a responsive search bar (with a Clear button and dynamic `X of Y accounts` counter) that filters live Supabase accounts **strictly by Mobile Number** (ignoring spaces/dashes) **and Referral ID** (case-insensitive)—never by internal `user_id`, balance, or join date—alongside a confirmation-gated **Delete** action per row showing mobile number, user ID, permanent removal warning, inline server error display inside the modal on failure, immediate row removal, and refreshed summary counts on success.

### 7. Dual Deposit QR Slots (GCash & Maya), Deposit Type Tracking & Download QR Code
- **Migration (`supabase/migrations/20261229_dual_deposit_qr.sql`)**: Adds independent `gcash_qr_url` and `maya_qr_url` columns to `public.app_config` and automatically preserves any existing live `active_deposit_qr_url` by migrating it into `gcash_qr_url`.
- **Deposit Type Migration (`supabase/migrations/20261229_deposit_payment_method.sql`)**: Adds a nullable `payment_method` column to `public.deposits` constrained to `'gcash'` or `'maya'` (with an index and intact RLS / `service_role` privileges). Historical rows remain `NULL` and render cleanly as **`N/A`** without fabricating data.
- **Deposit API Validation (`POST /api/deposits`)**: Requires and normalizes `paymentMethod` (`'gcash'` or `'maya'`, also accepting `payment_method`/`depositType`/`deposit_type`), persists it directly to `public.deposits.payment_method`, and returns HTTP `400` if omitted or invalid.
- **Admin Controls (`/admin2026`)**: Two independent side-by-side QR cards (**GCash QR** and **Maya QR**, stacked on mobile) with live preview, upload/replace to `admin-qr/` via `POST /api/admin/upload-qr` (`kind`: `gcash` / `maya`), direct HTTPS URL save, and remove controls via `PATCH /api/admin/config`. Updating or clearing one slot never overwrites the other.
- **Color-Coded Badges (`/admin2026 → Deposits` & User Deposit History)**: Displays a clearly labeled **Deposit Type** column using pill badges—**Blue** for `GCash`, **Green** for `Maya`, and neutral `N/A` for pre-migration records—plus the selected method in the Approve/Reject deposit confirmation dialogs.
- **Public API (`GET /api/config`)**: Returns both live fields (`gcashQrUrl` / `gcash_qr_url` and `mayaQrUrl` / `maya_qr_url`) along with independent community fields.
- **Deposit Page UI & Download Filenames**: Clean **GCash** / **Maya** toggle tabs stay synchronized with the form's **Deposit Type** selector and live **Submission Summary** / receipt confirmation. Empty QR slots display `"Not yet configured"` with no placeholder images. The gold-accented **Download QR Code** button downloads the exact unaltered image via CORS `Blob` as `alphaxinvest-gcash-qr.<ext>` or `alphaxinvest-maya-qr.<ext>` (preserving `.png`, `.jpg`, `.webp`, `.gif`, or `.svg`), showing `Downloading...` → `QR Saved`, with a safe new-tab + `"Long-press the QR image to save it to your device."` fallback if cross-origin downloads are blocked.

## Setup Instructions
1. Open your Supabase project → **SQL Editor**:
   - Fresh setup: paste and run `supabase/schema.sql`.
   - Existing database upgrade: run `supabase/migrations/20261229_referral_and_milestones.sql`, `supabase/migrations/20261229_withdrawal_fee_and_guards.sql`, `supabase/migrations/20261229_admin_delete_user.sql`, `supabase/migrations/20261229_milestones_l1_l2_only.sql`, `supabase/migrations/20261229_dual_deposit_qr.sql`, and `supabase/migrations/20261229_deposit_payment_method.sql`.
2. Add the following environment variables in **Settings → Secrets** (never commit literal keys; see `.env.example`):
   - `SUPABASE_URL`
   - `SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SECRET_KEY`
   - `SUPABASE_JWKS_URL`
   - `SESSION_SECRET`
   - `ADMIN_USERNAME` / `ADMIN_PASSWORD` (optional overrides for `/admin2026`)

## Deploying to Vercel
This repository includes `vercel.json` and a Vercel Serverless Function entry point (`api/index.ts`) wrapping the shared Express API (`api/_app.ts`).

1. Push the latest code to your Git repository connected to Vercel (Framework Preset: **Vite**, Build Command: `npm run build`, Output Directory: `dist`).
2. In **Vercel → Project Settings → Environment Variables**, add:
   - `SUPABASE_URL`
   - `SUPABASE_SECRET_KEY` (or `SUPABASE_SERVICE_ROLE_KEY`)
   - `SESSION_SECRET` (required on serverless so session cookies persist across cold starts)
   - `SUPABASE_PUBLISHABLE_KEY` / `SUPABASE_JWKS_URL` (optional)
   - `ADMIN_USERNAME` / `ADMIN_PASSWORD` (optional overrides for `/admin2026`)
3. Redeploy after adding environment variables, then open `https://<your-domain>/api/health` to confirm `"supabaseConfigured": true` and `"sessionSecretConfigured": true`.

## Running Locally
```bash
npm install
npm run dev
```
