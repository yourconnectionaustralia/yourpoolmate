# Your Pool Mate Admin (Mac app)

A native SwiftUI app for running Your Pool Mate from the desktop. It is separate
from the PWA: nothing in this folder is part of the Vite build or Cloudflare deploy.

## What it does

| Screen | Shows |
|---|---|
| Dashboard | The one thing to do this week (same rule as the Monday email), the steps from a post to a payment, members, revenue, water tests, what needs a look, trials ending in 7 days, best posts |
| Website | Google Analytics: visitors, how many are in Australia, Start free presses, a day-by-day chart against the period before, where visits came from, pages, tagged links, app screens |
| Social | Facebook and Instagram through Buffer: times seen, reactions, clicks, each post's numbers and the website visits it brought, what's scheduled, drafts, posts that failed |
| Ads | Paid Facebook and Instagram ads from Meta: spend, times shown, link clicks, cost a click, the website visits and sign-ups each ad brought, whether it is running, budget and dates |
| Sign-ups | Every member with sign-up date, status, trial end, where they came from, postcode, last seen (searchable, sortable) |
| Revenue | Stripe gross/net/fees/refunds (30 and 90 days), net by month, recent payments. Says clearly when Stripe is in test mode |
| Emails sent | Lifecycle, weekly reminder, monthly report and news sends from the app's records, plus Resend's own log when the key allows it |
| Security | Live database check (RLS off, definer functions without search_path, owner-rights views) and saved runs, including the monthly re-check |
| EDM composer | Describe the email, Claude writes it, edit any part, see the real branded preview, send a test to yourself, then send to all members / trial / paying / trial ended |
| Feedback | Everything from the feedback form, the feedback panel and pinned notes, with New / In progress / Done / Won't do and a note |
| Ideas | A Claude chat that knows the product, pricing, customer and today's numbers. Save any answer as an idea and track it |

Your own accounts, guests and unconfirmed emails are left out of every count. Sign-ups has a switch to show them.
The app refreshes itself every 15 minutes (website, social and ads every 3 hours). ⌘R refreshes now, ⌘1 to ⌘0 jump between screens.

## Connecting the website, social and ad numbers

Until a key is in, the Website, Social and Ads screens show the steps, with links. The keys are
Supabase edge function secrets, and they work as soon as they are saved (no redeploy):

| Secret | What it is |
|---|---|
| `GA4_SERVICE_ACCOUNT` | The whole JSON key file of a Google service account that is a Viewer on the Analytics property |
| `BUFFER_API_KEY` | A personal key from Buffer, Settings, API |
| `META_ADS_TOKEN` | A Meta system user token with `ads_read` only, on a system user that has View performance on the ad account |
| `GA4_PROPERTY_ID` | Only if the Analytics property changes. The default is in `admin-marketing.js` |

All are only ever read from. Each ad needs its own `utm_campaign` in its URL parameters for visits and sign-ups to be matched to it. Buffer has no follower counts, and it allows about 2,000 requests a
month on the free plan, so answers are kept for 15 minutes.

## How it stays secure

- No secret is in the app. Stripe, Resend, Anthropic and the Supabase service role
  are only used inside the `admin-console` edge function, with the secrets already
  set in Supabase.
- The app makes a random key on first run and keeps it in the macOS Keychain.
  Only its SHA-256 hash is stored in `public.admin_devices`.
  The key is read once per launch and never replaced by itself: if macOS won't
  hand it over, the app says so and offers **Try again** or **Pair again**.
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

Check every screen without signing in: run the built program with `YPM_SELFTEST_LOG=<file>`. It opens each
screen, saves a picture beside the log and quits. `YPM_SELFTEST_DATA=<folder>` fills the screens from
`overview.json` and `marketing.json`; `YPM_SELFTEST_HEIGHT=2300` and `YPM_SELFTEST_DARK=1` change the picture.

## Back end pieces

- `supabase/functions/admin-console/` — the one endpoint the app calls
- `supabase/functions/_shared/admin-*.js` — rules, email rendering, Claude context (tested by `admin.test.js`)
- `supabase/functions/_shared/admin-marketing.js` — Google Analytics, Buffer and Meta ads (tested by `admin-marketing.test.js`)
- `supabase/migrations/032_admin_console.sql` — admin tables, all service-role only
