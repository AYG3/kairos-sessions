# Kairos Sessions

Kairos Sessions gives mentors a shareable booking page and a Studio calendar of confirmed learners. The local implementation tracker lives at `plans/IMPLEMENTATION_PLAN.md`.

## Run the prototype

Use Node 24 LTS or newer. In a clean checkout run `npm ci`, `npm run typecheck` (generates Prisma Client and Next route types), then `npm run dev`. Open http://localhost:3000 for the product homepage. Choose **Try a sample booking** to visit `/booking/demo` without a database or provider account. The first slot simulates a conflict and the second reaches review.

Keep your existing `.env.local`. On a new machine copy `.env.example` to `.env.local` and fill only the integrations in use. Run `npm run env:check` for a value-free configuration report. Supabase URL and publishable key are browser-safe inputs. Keep the Supabase secret, Better Auth secrets, Brevo key and Paystack test secret server-side. Live integrations begin in later phases.

## Publish a mentoring session

Connect the local database described below and run `npm run db:deploy`. Set `BETTER_AUTH_SECRET` to a random secret of at least 32 characters and `BETTER_AUTH_URL` to the exact browser origin (for example, `http://localhost:3000`). Start with `npm run dev`, which regenerates Prisma Client before Next.js starts. After pulling or editing a Prisma schema change, apply its migrations to the development database and restart `npm run dev`.

1. Open `/studio`, create a mentor account, and choose an organization name, public address and schedule time zone.
2. In **Availability**, add weekly hours and save availability. Breaks repeat weekly. Time off covers both selected dates in the organization's time zone. Intervals can cross midnight.
3. In **Session offers**, publish a session with its price in the workspace currency. Owners can choose NGN or USD under **Workspace settings** for future offers. Existing offers, packages and payments retain their currency. Set its seat count, duration, buffers, minimum notice and horizon. One seat creates a private offer. For a group, choose a capacity above one and schedule each occurrence under **Manage session reservations**. The studio asks for occurrence and manual booking times in UTC.
4. To add a teammate, ask them to create their own account and share the account ID shown in the studio. The owner adds that ID to the workspace. Each mentor manages their own schedule and offers.

The production-mode browser suite creates test users, memberships and offers. Set `REQUIRE_DATABASE=1` only with a disposable migrated test database.

## Reserve a time or seat

Open the public organization link, select a session and time, and enter a learner name and email. The hold lasts up to ten minutes and ends by session start. Reloading the same tab recovers the countdown. A learner can release their hold immediately. Mentors can confirm a booking from the studio. Paid offers with a configured test subaccount can open Paystack test checkout.

Private reservations and scheduled groups share a database exclusion constraint on each mentor's buffered UTC time range. Each group has one block. A transaction claims a seat, creates the booking and appends its state event. Expired holds are reclaimed during claims, even before a background sweep runs.

To reproduce the concurrency check, export the disposable database's `DATABASE_URL`, migrate it with `npm run db:deploy`, build the app, then run `REQUIRE_DATABASE=1 npm run test:e2e -- reservations.spec.ts`. The test sends 50 simultaneous HTTP requests for a single private slot and another 50 for a ten-seat occurrence.

## Database and preview setup

1. For local development, start a disposable PostgreSQL instance. For example, run `docker run --name kairos-dev -e POSTGRES_PASSWORD=localonly -e POSTGRES_DB=kairos -p 127.0.0.1:55432:5432 -d postgres:17`. Set both database URLs in the local env file to `postgresql://postgres:localonly@127.0.0.1:55432/kairos`.
2. For hosted staging, the account owner obtains the runtime pool URL and the direct or session-pool migration URL from the Supabase Connect panel. Set `DATABASE_URL` in the Vercel Preview scope and supply `DIRECT_URL` to the migration runner. Review the initial SQL before running `npm run db:deploy` against the chosen staging project. The migration command uses `DIRECT_URL`. Reserve separate credentials and a separate database for production.
3. Import the repository into Vercel with the Next.js preset and Node 24. Set the Preview auth origin to the staging origin, and add the Sentry project's server DSN. Redeploy after changing host variables. Visit `/api/ready` on that preview. HTTP 200 and `{"ready":true}` verify a read of the migrated table. HTTP 503 means the database is unconfigured or the read failed.
4. Verify monitoring in an isolated staging preview using an unreachable test database URL. Hit readiness once, confirm the fixed “Kairos database readiness check failed” event in Sentry, restore the staging URL and redeploy. Keep credentials, DSNs and learner details out of test evidence.

## Verification

### Netlify runtime

Use `npm run build` and the Netlify Next.js runtime. Set `DATABASE_URL`, `BETTER_AUTH_SECRET`, and `BETTER_AUTH_URL` in the Netlify deploy context that will serve the site. If scoping variables, include **Functions**. Use the deployed HTTPS origin for `BETTER_AUTH_URL`.

Use the Supabase runtime pooler URL for `DATABASE_URL`. For a Supabase connection that uses the project CA, paste the PEM contents of `certs/supabase-prod-ca-2021.crt` as `DATABASE_SSL_CA` and omit the local `sslrootcert` file path from the URL. The app verifies the database certificate using that CA. Supply `DIRECT_URL` to the separate migration runner. After redeploying, verify that `/api/ready` returns `{"ready":true}`, then test Studio sign-in.

### Reminder queue

Apply the reminder outbox migration to a disposable database. Set `REMINDER_MODE=capture` and a server-only `CRON_SECRET` of at least 32 characters, then restart the app. Confirm a manual booking in Studio and POST to `/api/jobs/drain-reminders` with `Authorization: Bearer <CRON_SECRET>`. Open **Studio → Reminders → Confirmation and reminder log → Load latest reminders** to inspect the captured text. Capture mode stores previews locally in the configured database.

A confirmation schedules reminders whose 24-hour or one-hour deadline is still ahead. A move replaces the pending schedule. Cancellation suppresses outstanding messages. The drain processes up to 20 jobs per call with two-minute leases and exponential retry delays starting at 30 seconds. After five unsuccessful attempts, the log flags the job as dead. The migration schedules future reminders for existing confirmed bookings and skips historical confirmations.

### Booking email and Google Calendar setup

1. Deploy the reviewed database migrations to the intended staging database. In Brevo, authenticate your sender domain, activate transactional email, and choose a verified From address. Set `BREVO_API_KEY`, `BREVO_FROM_EMAIL`, `REMINDER_MODE=send`, and a server-only `CRON_SECRET` of at least 32 characters. Keep `REMINDER_MODE=capture` in development when using sample recipients.
2. Schedule `POST /api/jobs/drain-reminders` every minute using `Authorization: Bearer <CRON_SECRET>`. For delivery and bounce status, configure Brevo's transactional webhook at `/api/jobs/email-events` with `Authorization: Bearer <BREVO_WEBHOOK_SECRET>` and set that separate server secret to at least 32 characters. Use an approved test recipient to confirm actual inbox delivery and inspect **Studio → Reminders**. For an upcoming booking from before the migration, use **Queue confirmation now** after checking the address and delivery history. A job in review may already have been accepted by Brevo. Check the provider dashboard before re-sending.
3. Create a Google OAuth web client, enable Google Calendar API, configure the external consent screen and add pilot test users. Register `/api/auth/callback/google` and `/api/studio/google-calendar/callback` on each exact app origin. For local development the usual origin is `http://localhost:3000`. Set `BETTER_AUTH_URL` to the matching origin and supply `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Set `GOOGLE_CALENDAR_KEY` to the 64 hexadecimal characters produced by `openssl rand -hex 32`. Keep this key stable so existing grants remain readable.
4. Schedule `POST /api/jobs/sync-calendar` every minute with the cron bearer secret. Mentors can use **Continue with Google** to sign in and **Workspace settings → Connect Google Calendar** to enable Meet links. Connect the calendar that should host your sessions. Connection also queues upcoming confirmed private bookings and scheduled groups for that mentor. Disconnecting stops further updates. Use Google Calendar to manage events already there. External Google apps in Testing mode must plan for expiring Calendar grants.
5. Confirm a private test booking. Check that the mentor's Google Calendar has one event and a Meet link and that the learner receives the link by email. Reschedule and cancel, then verify the calendar and emails follow the new state. Group learners receive separate emails. Keep the pilot scheduled workers running before using delivery for real recipients.

### Paystack test checkout

1. The account owner creates a test subaccount in Paystack and saves its `ACCT_…` code under **Studio → Payments & policies → Test checkout settings**. Set the server's `PAYSTACK_TEST_SECRET_KEY` and the canonical preview origin in `BETTER_AUTH_URL`.
2. Apply the checkout migrations to the staging database and register the stable HTTPS preview URL ending in `/api/payments/webhook` in the Paystack test dashboard. Use test payment details on a paid hold. Verify the receipt, the subaccount on the provider transaction, and a signed webhook delivery.
3. For recovery, set a random server-only `CRON_SECRET` of at least 32 characters. Configure a scheduler to POST to `/api/jobs/reconcile-payments` with `Authorization: Bearer <secret>` nightly. Each call checks up to ten due pending references. Repeat bounded calls to cover a larger backlog. Owners can inspect mismatches and refunds owed in **Studio → Payments & policies → Payments needing attention**.

Verification checks the provider's test domain, reference, amount and currency. The receipt uses the learner's private booking key in the originating tab. A verified late payment reclaims available capacity under the mentor lock or creates a single refund obligation. A cancellation displays the exact refund or credit before confirmation. The app submits each new cash refund once with the Paystack test key. Signed notifications, receipt checks and the reconciliation job verify the outcome. Owners should inspect failed refunds and unresolved submissions in Studio and compare the reference, amount and merchant note with the Paystack test dashboard before intervening.

Owners can change the cancellation policy in Studio. Each hold keeps the terms in effect when it was created. The default allows a full cash refund at least 24 hours before the session, 50% at least two hours before, and one free move with at least 24 hours' notice. Mentor cancellation returns the full cash amount or restores a redeemed credit. Cash refunds round to the nearest minor unit, with halves rounded up.

An owner can enable a package for a paid offer. The displayed price buys the listed number of sessions, including the first booking. Learners use the private package code from their receipt to redeem remaining sessions for the same email and offer. Credits have no expiry and return on mentor cancellation or learner cancellation in the full-refund window. Purchases, redemptions and reversals are recorded in an append-only ledger.

For a local replay, export a disposable migrated `DATABASE_URL`, build the app and run `REQUIRE_DATABASE=1 npm run test:e2e -- payments.spec.ts`. Playwright substitutes a local Paystack HTTP fixture and a disposable secret. The server adapter and webhook verification run normally.

### Project checks

Run `npm run lint`, `npm run typecheck`, `npm test` and `npm run build`. Install Chromium once with `npx playwright install chromium`, then run `npm run test:e2e`. If Chrome is already installed, use `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e`. Set `REQUIRE_DATABASE=1` for the migrated-database check. CI provisions disposable PostgreSQL for this check on every push and pull request.

## Discovery session

Ask a mentor to walk through their last paid booking and identify where they checked price, payment and availability. On a learner's phone, ask them to find the final price, switch to London time, select the earlier slot and recover after it is taken. Record assistance, confusing wording and the time to find the alternative. Then review the proposed desktop agenda below with the mentor. Record feedback and the resulting UI patch beside Phase 0 in the tracker.

| Today · mentor's zone | Session | Learner | Payment | Action |
|---|---|---|---|---|
| 10:00–10:45 | Portfolio review | Sample learner | Confirmed | Open session details |

The proposed detail view groups meeting link, delivery history and reschedule/cancel actions. Validate what the mentor needs first before implementing the agenda.
