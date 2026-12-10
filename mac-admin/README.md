# Your Pool Mate Admin (Mac app)

A native SwiftUI app for running Your Pool Mate from the desktop. It is separate
from the PWA: nothing in this folder is part of the Vite build or Cloudflare deploy.

## What it does

| Screen | Shows |
|---|---|
| Dashboard | Members, paying, in trial, trial-to-paid, 30-day revenue, emails sent, water tests, open feedback, sign-up chart, anything failing, security status |
| Sign-ups | Every member with sign-up date, status, postcode, last seen (searchable, sortable) |
| Revenue | Stripe gross/net/fees/refunds (30 and 90 days), net by month, recent payments. Says clearly when Stripe is in test mode |
| Emails sent | Lifecycle, weekly reminder, monthly report and news sends from the app's records, plus Resend's own log when the key allows it |
| Security | Live database check (RLS off, definer functions without search_path, owner-rights views) and saved runs, including the monthly re-check |
| EDM composer | Describe the email, Claude writes it, edit any part, see the real branded preview, send a test to yourself, then send to all members / trial / paying / trial ended |
| Feedback | Everything from the feedback form, the feedback panel and pinned notes, with New / In progress / Done / Won't do and a note |
| Ideas | A Claude chat that knows the product, pricing, customer and today's numbers. Save any answer as an idea and track it |

## How it stays secure

- No secret is in the app. Stripe, Resend, Anthropic and the Supabase service role
  are only used inside the `admin-console` edge function, with the secrets already
  set in Supabase.
- The app makes a random key on first run and keeps it in the macOS Keychain.
  Only its SHA-256 hash is stored in `public.admin_devices`.
- Pairing: press **Pair this Mac**. An 8-digit code is emailed to the owner
  inbox. Type it into the app and press **Approve this Mac**. One wrong code
  cancels it; press **Send a new code** to try again.
- Turn a Mac off: in Supabase SQL, `update admin_devices set status = 'revoked' where name = '<Mac name>';`
- News emails obey the same `EMAIL_ALLOWLIST` hard stop as the lifecycle mail: until it is `*`,
  only the owner inbox (and any listed addresses) receive them. Every news email has a
  one-click unsubscribe, recorded in `email_marketing_optouts`.
- Claude calls from the admin app are capped at 150 a day.

## Build and install

Needs the Xcode Command Line Tools (or Xcode). From this folder:

```bash
./build-app.sh --install
```

That builds `build/Your Pool Mate Admin.app` and copies it to /Applications.
You can also open this folder in Xcode and press Run.

## Back end pieces

- `supabase/functions/admin-console/` — the one endpoint the app calls
- `supabase/functions/_shared/admin-*.js` — rules, email rendering, Claude context (tested by `admin.test.js`)
- `supabase/migrations/032_admin_console.sql` — admin tables, all service-role only
