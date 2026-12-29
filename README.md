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

## Setup Instructions
1. Open your Supabase project → **SQL Editor**, paste the contents of `supabase/schema.sql`, and run it once to create all tables, RLS policies, atomic RPC functions, and the `admin-qr` storage bucket.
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
