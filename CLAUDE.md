# Your Pool Mate — Project Context
**For Claude · Loaded at the start of every session**
**Last updated: October 2026 (v3 — staging features ported to live)**

---

## WHO JAMES IS

James is the solo founder of **Your Pool Mate** — a mobile-first pool water management PWA targeting Australian residential pool owners. He works across all domains simultaneously: product development, UX, marketing, business strategy, and operations.

He is not a developer by trade. He deploys code exclusively via the **GitHub web UI** (open file → select all → paste → commit to main). Cloudflare Pages auto-deploys on every commit. Never suggest CLI commands as the primary method — always provide copy-paste-ready complete files.

He arrives with formed strategic positions and uses Claude to produce **deployable outputs** — complete files, not diffs, not recommendations, not pseudocode.

---

## THE PRODUCT

**Your Pool Mate** is a PWA that helps Australian residential pool owners:
- Know their pool's health at a glance (Pool Health Score — a number out of 100)
- Know exactly what chemicals to add and how much (guided dosing)
- Scan their pool shop water test printout to auto-fill readings (OCR via Claude Vision)
- Keep a timestamped water history (warranty protection + asset record)
- Find pool shops near them (Shop Near Me — future B2B monetisation surface)

**Tagline:** "Your pool. Your mate. Your water, sorted."

**Core positioning:** The app that puts pool owners back in control of their pool — and keeps a record to prove it.

**Previous name:** PoolConnection (retired May 2026). Do not use this name in any output.

---

## THE CUSTOMER

**Primary:** Australian residential pool owner, **35 and over** (was 55–70; changed Nov 2026)
- Pain: confused by pool chemistry, over-reliant on pool shop, quietly anxious their pool isn't safe, worried they're wasting money on chemicals they don't need
- Deeper motivations (in order of emotional power):
  1. **Independence from the pool shop** — resentment at dependency and cost
  2. **Warranty protection** — Australian pool warranties require documented water chemistry records; without logs, claims get denied
  3. **Safe water confidence** — grandchildren swim in this pool
  4. **Asset preservation** — documented history transfers at home sale
- Behaviour: Facebook Groups (AUS Pool Owners, state-based groups), Google searches for pool problems
- Less tech-savvy: all UX must use 44px tap targets, 4.5:1 contrast, system font scaling
- Price sensitivity: willing to pay for clear value; $79 lifetime (founding) or $49/yr feels like a bargain vs ongoing shop visits

**Secondary:** New pool owner (first 12 months) — high anxiety, high conversion potential

---

## THE WARRANTY ANGLE (use this — no competitor has claimed it)

Australian pool warranties require documented water chemistry records to make claims:
- Builders Installation Warranty: 6–7 years structural, 2 years non-structural
- Equipment manufacturers (Pentair, Zodiac, Astral) explicitly require chemistry logs
- Pool shops don't give owners a copy of their results in a useful format
- **This app does.** Timestamped, exportable water test history.

This is a blue-ocean positioning claim for Facebook posts, landing page copy, and trial conversion. Lead with it.

---

## THE BUSINESS MODEL

**Two-sided local marketplace, built in sequence — never collapse or reorder:**

```
Phase 1: B2C consumer adoption (now)
Phase 2: B2B paid shop directory listings (after ~50 local users per postcode cluster)
Phase 3: B2B data intelligence upsell (after 30+ days of shop listing retention)
Phase 4: Closed-loop marketplace (in-app bookings / purchases)
```

### B2C Pricing — in-app paywall model (updated Sep 2026)
**No payment up front.** Everyone signs up and gets the 30-day free trial. When the
trial ends, an in-app paywall (`TrialExpiredScreen` in `src/app/screens/TrialExpiredScreen.jsx`) takes payment —
the user is authenticated at that point, so fulfilment grants premium straight to their
account via the Stripe webhook.

| Cohort | Offer | Price | Stripe mode |
|--------|-------|-------|-------------|
| Everyone | 30-day hard-countdown free trial | Free | — |
| First 300 users (by signup order) | Founding — lifetime | $79 AUD once | payment |
| Users 301+ | Standard — annual | $49 AUD/year | subscription |

Founding eligibility is stamped at signup (`user_profiles.founding_member`, `signup_rank`)
and never shifts. Price is decided **server-side** in the `stripe-checkout` Edge Function —
never trusted from the client.

**Retired (Sep 2026):** the old "$79 LTD sold via marketing page, 200 spots, $99 FOMO bump,
$39/yr after" model. The marketing site no longer takes payment — its CTA is "Start free"
→ app signup.

### B2B Pricing (future)
| Position | Price | Notes |
|----------|-------|-------|
| Position 1 — Shop Near Me | $149 AUD/month | Exclusive per postcode cluster |
| Position 2 | $99 AUD/month | Exclusive per postcode cluster |
| Position 3 | $69 AUD/month | Exclusive per postcode cluster |
| Data Intelligence add-on | $49 AUD/month | Only offered after 30+ days of listing |

B2B pitch threshold: **≥ 50 active users in the shop's postcode cluster.** Do not pitch earlier.

---

## THE TECH STACK (locked — do not suggest alternatives)

| Layer | Technology | Critical notes |
|-------|-----------|----------------|
| Frontend | Vite + React (PWA) | Mobile-first, light mode default |
| Auth + DB | Supabase | Postgres, RLS required on ALL tables |
| Edge Functions | Supabase Edge Functions | **Deno runtime — NOT Node.js** |
| OCR | Claude Vision API via Edge Function | rate-limited, auth-required |
| Payments | Stripe-hosted Checkout via Edge Function (`stripe-checkout`) + webhook (`stripe-webhook`) | In-app paywall at trial end. Currently test mode |
| Deployment | Cloudflare Pages | Auto-deploy on push to main branch |
| Version control | Git push via Claude (Cowork sessions) | GitHub web UI as fallback only — folder is a real clone |
| Storage | Supabase Storage | For test strip images |

**Two separate Cloudflare Pages projects:**
- `poolconnection-app.pages.dev` — the PWA app
- `poolconnection.pages.dev` — the marketing/checkout site

**Domains:**
- `yourpoolmate.com.au` — ✅ REGISTERED (June 2026) — marketing site (root domain, for SEO authority)
- `app.yourpoolmate.com.au` — the PWA app (subdomain of the registered domain)
- Still to register: `yourpoolmate.app` and `yourpoolmate.com`

---

## BRAND & DESIGN SYSTEM

**Full rules: `docs/DESIGN_SPEC.md`.** In short:

- **Typography:** Albert Sans only, with tabular numerals. Amounts are the biggest thing on the card.
- **Colour:** flat ocean #0B7799, depth #063B4C, mist #EAF6FA, sand #F5F1EA, ink #13262E, mid #4E6671. Yellow #FFD166 is for start buttons, the highlighted phrase in headings on blue, and undo. Green, amber and red are only for water status. No gradients.
- **Signature:** the waterline tile band (`marketing/img/waterline.svg`) and the pebble floor on dark sections (`marketing/img/pebble.svg`). Always a home pool: no lane lines or competition-pool tiles. Headings highlight one phrase (`.hl`).
- **Logo:** the ring with a waterline (`public/logo.svg`, `WaveMark`)
- **Never:** emoji as icons, capsule-shaped labels, em or en dashes in site copy, #0E7490 (a competitor's teal)
- **Mode:** Light mode is the consumer default (outdoor Australian sunlight usability)
- **Accessibility:** 48px tap targets (44px is the floor), 4.5:1 contrast ratio, system font scaling — non-negotiable

**Tone of voice:**
- Knowledgeable mate who owns a pool. Not a brand. Not a corporate.
- Warm, direct, specific, Australian vernacular where natural
- Never: wishy-washy, corporate jargon, vague, overpromising

---

## WHAT IS BUILT (do not rebuild)

| Feature | Status |
|---------|--------|
| Six-step guest onboarding modal | ✅ Built |
| OCR water test scanner — edge function (`ocr-water-test`) + in-app scanner (`WaterTestScanner.jsx`: printouts, test strips, receipts) | ✅ Built. Members and live trials only (checked server-side, Dec 2026) |
| Pool Health Score ring gauge | ✅ Built |
| Smart insight cards | ✅ Built |
| Seasonal task checklist | ✅ Built |
| Chemical addition log | ✅ Built |
| Premium tier gating | ✅ Built |
| Floating feedback widget | ✅ Built. Dec 2026: each round is emailed to OWNER_ALERT_EMAIL by the `feedback-alert` edge function (reply-to = the member). Triage with status/action_note on `feedback_rounds` and the `feedback_inbox` view (migration 031) |
| 30-day hard-countdown free trial logic | ✅ Built (migration 004) |
| Marketing site (HTML) — "Start free" CTA, no payment | ✅ Built (checkout moved in-app Sep 2026) |
| Stripe payment processing — checkout + webhook Edge Functions, paywall wired | ✅ Built (Sep 2026, migration 014) — needs Stripe keys/secrets + webhook endpoint set |
| Ask Mate (Oct 2026): in-app AI chat, `pool-chat` Edge Function + migration 022. 5 chats/month × 10 questions each (secrets `CHAT_SESSIONS_PER_MONTH`, `CHAT_QUESTIONS_PER_SESSION`; model `CHAT_MODEL`, default claude-haiku-5-5). Owner-chosen bottom bar (3 slots, Test fixed middle, More fixed right), saved in `user_profiles.app_prefs.nav` | ✅ Built |
| v3 (Oct 2026): Plan tab, safe-to-swim call, one-tap next dose, My Shed, receipt scan, shopping list, Costs, share-a-report link, pinned shortcuts, pump/chlorinator settings | ✅ Built — ported from the staging Worker into the live stack. Needs migration 021 applied (Deploy Supabase → Run workflow). See `docs/V3_RELEASE.md` |

**UI refresh (Dec 2026):** bottom bar Today · History · Test (test tube) · Ask Mate · More; Test opens the Test page with "Read my test strip" as the first button (a connected iAquaLink card sits under the ways in); the logo wave (`WaveMark`/`WaveLoader` in `src/app/visuals.jsx`) is the only loader; Home sections minimise with a "−" (`src/app/collapse.jsx`, remembered per device; the swim call never minimises). App text colours are the email palette: ink #13262E, mid #4E6671, depth #063B4C, ocean #0B7799.

**Outdoor upgrade (Dec 2026):** the next dose reads "Add 2.1 kg bicarb soda" with a "Done, I added it" button. "Had heavy rain?" on Home saves a `heavy_rain` pool event and puts the old swim call and plan on hold until a new test (`src/lib/rain.js`; it never softens a no-swim). "Around the pool" checks for gate, fence line, basket and water level, saved as `care_*` events, with Victoria's 4-year certificate reminder (`src/lib/yardChecks.js`). Litres typos are caught with a one-tap fix (`src/lib/volumeCheck.js`). Removing equipment or a log entry has Undo. The homepage dose check runs `plan.js` through `src/lib/doseCheck.js`: after changing any file in `scripts/tool-modules.js`, copy it to `marketing/tools/lib/` (a test fails if they differ). Its button opens sign-up with `?litres=&pool=` filled in. No migration needed.

**Local weather (Dec 2026):** `pool-weather` edge function, free sources only, no key. Past 7 days from SILO (Queensland Government, Bureau of Meteorology station readings, CC BY 4.0; needs the secret `SILO_CONTACT_EMAIL`, a business email SILO asks for). Today and the next 6 from MET Norway (`api.met.no`, CC BY 4.0; needs our User-Agent and caching). **Never the Bureau's own free feed or website: its terms rule out commercial use. Not Open-Meteo: its free tier is non-commercial (James, 15 Dec 2026: no paid weather).** Postcode points are bundled in `_shared/postcode-points.js`. Cached per postcode for 3 hours in `weather_cache`; weather stays off until migration 035 is run. Drawn by `src/app/weather/WeatherCard.jsx`; wording and the UNSOURCED thresholds in `src/lib/weather.js`. Weather never changes a dose or a swim call by itself: it only asks. The card must keep both credits and the licence link. Once it is live, update the homepage FAQ "Does it know what the weather's doing here?".

**Connect my iAquaLink (beta, Dec 2026):** Zodiac eXO / iAqua chlorinators. Setup page card (salt pools) → in-app iAquaLink sign-in → `iaqualink` edge function keeps an AES-GCM encrypted token (secret `IAQUALINK_TOKEN_KEY`, never the password) in `equipment_connection_secrets` (service role only). Water Tests page reads the chlorinator on open (`src/app/iaqualink/`), "Use in my test" fills empty pH/salt; tests link the pull via `water_tests.device_reading_id`. Unofficial API (same calls as the iAquaLink app, per iaqualink-py): read-only, rate limited, may break if Zodiac changes it. Migration 033.

**Guest onboarding trigger:** wired. `App.jsx` shows `GuestOnboarding` to any signed-in user with no pool profile, then hands off to the app tour.

**Pool-first sign-up (Dec 2026):** "Start free trial" now asks pool basics BEFORE the login: size/type/shape, chlorination type, surface + cover (`src/components/PoolFirstSetup.jsx`, no equipment). Answers wait in localStorage AND, for email sign-ups, in the account's `user_metadata.signup_pool` (so a confirm link opened in another browser still finds them; `src/lib/pendingPool.js`, 14-day expiry). `App.jsx` saves them as the pool profile on first sign-in, then starts the tour. `GuestOnboarding` is now only the fallback (e.g. email confirmed on another device, or save failed).

---

## DEPLOYMENT

- Cloudflare Pages auto-deploys the frontend on every push to `main`.
- `.github/workflows/supabase-deploy.yml`: edge functions redeploy on push to `main` when `supabase/**` changes. **Migrations never run on push**: James runs them from the workflow's manual "Run workflow" button.
- Edge functions answer CORS only for our own sites (`supabase/functions/_shared/cors.js`). Add a preview or localhost origin with the `ALLOWED_ORIGINS` edge function secret (comma-separated). The app CSP in `public/_headers` is enforced (Dec 2026).
- Secrets are set in Supabase (edge function secrets), Cloudflare Pages (`VITE_*`) and GitHub Actions secrets. Never put keys in the repo or in project or chat files.

---

## WHAT IS NOT YET DONE (current priorities in order)

1. ~~Wire guest onboarding trigger~~ — done (see above)
2. **Update all branding from PoolConnection → Your Pool Mate** — name, domains, Supabase Site URL, Stripe account name, GitHub repo description
3. **Register yourpoolmate.com.au + .app + .com** — via VentraIP (Australian-owned registrar)
4. **Register ASIC business name "Your Pool Mate"** — abr.gov.au
5. **Check IP Australia trademark** — search.ipaustralia.gov.au, Class 42
6. **Supabase Site URL fix** — update Site URL in Supabase dashboard + update `signInWithOAuth` to use `redirectTo: window.location.origin`
7. **Live Stripe account** — currently test mode only
8. **Facebook Page** — reserve "Your Pool Mate" handle before launch
9. **Facebook Group warm-up** — 2-week value-posting phase before founder story post
10. **Founding member launch** — Facebook Group soft launch; first 300 users lock in $79 lifetime (then $49/yr)

---

## CODE MAP

- `src/App.jsx`: app root only (auth/session, all state and handlers, view switching). Everything else it used to hold now lives in `src/app/`, moved verbatim in a structure-only refactor (Nov 2026).
- `src/app/`: `pages/` (HealthScorePage, WaterTestsPage, ChemistryLogPage, SetupPage, SeasonalTipsPage, EquipmentPage, EquipmentForm), `nav/` (Sidebar, MobileNav, MobileMoreDrawer), `overlays/` (VolumeGateModal, HelpSheet), `screens/TrialExpiredScreen`, `checkout/Checkout.jsx` (in-app Stripe button and return note), `data/` (equipment lists, pool options and DEFAULT_POOL, seasonal tips), `icons.jsx`, `visuals.jsx` (LogoMark and the home-screen HealthScoreRing), `helpers.js`.
- `src/components/` holds the larger screens and widgets. `components/HealthScoreRing.jsx` (used by ReportView) is a different component from the one in `src/app/visuals.jsx`.
- Source-shape tests read App.jsx plus `src/app/**` through `src/testing/appSource.js`. Add new UI files under `src/app/` so those tests still see them.
- Screens not needed to open the app load on demand: declare them in `src/app/lazy/screens.js` (and in its `ALL_SCREENS` list, which fetches them in the background) and show each inside `ScreenBoundary`. Don't also import one of those files directly, or it goes back into the first download. Home, Water Tests and sign-in stay in the first download.

- Dose plan logic: `src/lib/plan.js` (order, amounts, swim call, chlorine aim by state/month, chlorinator estimate, LSI). Dose factors stay in `src/lib/dosing.js` only.
- Shed / shopping list / costs logic: `src/lib/shed.js`. Stock left is always computed (bought − dose draws), never stored.
- Share link: `src/lib/reportLink.js` + `/report` route in `src/main.jsx` (report data after `#`, never sent to a server).
- Screens: `PlanPage`, `ShedPage`, `ShopPage`, `CostsPage`, `HomeCards`, `ReportView`, `ShareReport` in `src/components/`.
- Analytics: GA4 `G-ETWSG20K0R` on site and app. App page views and allowlisted conversion events in `src/lib/analytics.js` (`trackEvent`); site "Start free" clicks in `marketing/site-analytics.js`. Never send personal data or free text.
- SEO/GEO: guides live in `marketing/guides/<slug>/index.html` (hub at `/guides/`). A new guide must be added to `marketing/sitemap.xml`, `marketing/llms.txt` and the hub; `src/lib/marketingGuides.test.js` checks this. Strategy, setup steps and Facebook Group routine: `docs/SEO_GEO_STRATEGY.md`.
- The staging Worker (`yourpoolmate-x-staging`) is a separate Next.js prototype with browser storage. Do not deploy it as the live app.

## KNOWN RESOLVED BUGS (do not re-introduce)

- **Supabase auth redirect bug:** was pointing to marketing domain. Fix = `redirectTo: window.location.origin` in `signInWithOAuth` + correct Site URL in Supabase dashboard + explicit `SIGNED_IN` handler in `onAuthStateChange`
- **Indefinite guest mode:** removed. Hard-countdown trial replaces it (now 30 days, June 2026). Never re-introduce indefinite guest access.
- **AppSumo as a channel:** explicitly rejected — wrong audience for a vertical consumer app

---

## HOW JAMES WORKS WITH CLAUDE

- Provides strategic direction; Claude produces complete, deployable outputs
- All code must be **complete files** — never diffs, never partial components, never "add this section"
- Always format code for **GitHub web UI paste** (full file content, clearly labelled with the file path)
- When a major decision changes (name, model, stack, pricing), update this CLAUDE.md and the relevant skill files

---

## PRIVACY POLICY

Any change that sends data to a new outside service, or stores something new about a member, updates `marketing/privacy.html` in the same pull request: what is collected, how it is used, who gets it, how long it stays, and the date at the top. Keep `loadMyData` (the download) and account deletion in step with it.

---

## INVIOLABLE PRINCIPLES

These are never up for debate within a session:

1. **B2B never before B2C traction** — don't build B2B features until local consumer density exists
2. **Guest trial is 30-day hard countdown** — no indefinite free access, no soft gates (changed from 7 days, June 2026: weekly testing cadence meant a 7-day trial showed users one test and zero trend value)
3. **Light mode is the consumer default** — outdoor Australian usability
4. **RLS on every Supabase table** — no exceptions. Since migration 025 new tables get **no automatic grants**: beside the policies, add `grant select, insert, update, delete on public.<table> to authenticated;` (only the verbs the app needs). Without it the app fails with "permission denied for table". The Deploy Supabase preflight fails the build if any public table has RLS off.
5. **Deno, not Node** — all Edge Functions use Deno runtime
6. **Accessibility is pre-launch non-negotiable** — 44px taps, 4.5:1 contrast
7. **Value-led conversion, not urgency-led** — scarcity is real (first 300 users get the $79 lifetime founding rate), never manufactured panic
8. **Clear water is the outcome, not the motivation** — copy must speak to independence, warranty protection, safety confidence, and asset value — not "keep your pool clean"
9. **Every Supabase sign-in call carries a captcha token** — `signInWithPassword`, `signUp`, `signInWithOtp`, `resetPasswordForEmail`, `resend` and `signInAnonymously` must pass `captchaToken` from `getCaptchaToken()` (`src/lib/captcha.js`). Supabase Captcha (Cloudflare Turnstile) rejects them without it. A test in `src/lib/captcha.test.js` fails if one is missing.

---

## SKILL FILES

Domain-specific skills live in the installed plugin. If a skill triggers, read it before producing domain-specific output.

| Skill | Use for |
|-------|---------|
| `poolconnection-app-development` | Any code, components, Edge Functions, DB schema, deployment |
| `poolconnection-business-operations` | Strategy, pricing, model, prioritisation |
| `poolconnection-marketing-growth` | Copy, Facebook posts, SEO content, launch campaign |
| `poolconnection-ux-product` | Screen design, flows, in-app copy, Health Score |
| `poolconnection-master` | Cross-domain decisions, roadmap, project overview |

Updated versions of all skill files are in `/_skill-updates/` in this folder, ready to paste into the skill-creator.
