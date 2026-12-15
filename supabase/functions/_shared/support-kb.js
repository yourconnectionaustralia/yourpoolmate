// File: supabase/functions/_shared/support-kb.js
// GENERATED COPY of docs/support/KNOWLEDGE_BASE.md, so the support-inbound
// edge function can read it. Edit the .md, then paste its full text here
// between the backticks (escape ` and ${ ). support-answer.test.js fails if
// the two drift apart.

export const KNOWLEDGE_BASE = `# Your Pool Mate — support knowledge base

What support replies can rely on. Keep it short and true. When the app
changes, change this file in the same PR. Anything marked **(check)** should be
confirmed in the app before quoting it to a customer.

## Voice

- A knowledgeable mate who owns a pool. Warm, direct, specific, plain English.
- Lead with the answer, then the why in a sentence. Usually under 150 words.
- Australian spelling and units: litres, grams, millilitres, ppm. Dates DD/MM/YYYY.
- Say "join" or "get access", never "purchase". Founding members "become a founding member", never "subscribe".
- No corny openers. Sign off "Your Pool Mate" (James signs his own when he writes one).
- Don't promise that records guarantee a warranty claim. Say the app "keeps the records warranties ask for"; the warranty terms decide.
- Never blame the customer. If we broke something, say so and say what happens next.

## Safety (always first)

- Someone swallowed a chemical, has it in their eyes or can't breathe: Poisons Information Centre **13 11 26**, or **000**. Say it before anything else.
- Never mix pool chemicals, never in the same bucket. Chemical into water, never water into chemical. Acid and chlorine hours apart, pump running.
- Not sure the water is safe: stay out until it's retested.
- Don't give a dose without knowing their pool volume. Point them to the Plan tab, which works it out for their litres.

## What the app is

A mobile-first web app (PWA) at https://app.yourpoolmate.com.au that helps
Australian home pool owners look after their water:

- **Pool Health Score**: one number out of 100 with green / amber / red, what's wrong and what to do.
- **Water tests**: type them in, speak them, or scan a pool shop printout, test strip or receipt (photo reader).
- **Plan tab**: what to add, how much for their litres, in what order, and a safe-to-swim call.
- **History**: every test timestamped, a water record they can export or share as a report.
- **My Shed / Shop / Costs**: what chemicals they have, a shopping list, what they've spent.
- **Ask Mate**: in-app pool chat. 5 chats a month, 10 questions each.
- **Reminders**: weekly test reminder and a monthly pool report by email (they can switch these off).
- **iAquaLink (beta)**: Zodiac eXO / iAqua chlorinator owners on salt pools can link their account to pre-fill pH and salt. Read-only. Unofficial connection, so it can stop working if Zodiac changes things.
- Bottom bar: Today · History · Test · Ask Mate · More. Owners can choose some slots.

## Plans and pricing

- Everyone starts with a **30-day free trial**. No card up front.
- When the trial ends the app stops until they join. There is no "remind me later" and no free tier. Don't offer extensions yourself: that is James's call.
- **First 300 sign-ups**: founding member, **$79 AUD once, for life**.
- **Everyone after**: **$49 AUD a year**.
- Founding eligibility is set at sign-up by sign-up order and never changes.
- Payments go through Stripe. We never see card numbers.
- Beta note: an open beta trial runs to 31/03/2027 **(check \`app_config.beta_trial_until\` before quoting)**.

## Common questions

**How do I put it on my phone?** It's a web app, so there's nothing to download from the App Store. Open app.yourpoolmate.com.au, then in the app go to the "Put Your Pool Mate on your home screen" guide (More menu **(check)**). iPhone: Safari → Share → Add to Home Screen. Android: Chrome menu → Add to Home screen / Install app.

**I can't sign in / forgot my password.** On the sign-in screen use "reset your password"; the email comes from hello@mail.yourpoolmate.com.au, so check spam. Sign-in has a quick human check (Cloudflare), which can fail on old browsers or with a VPN: try Safari/Chrome updated, or another network.

**The scanner didn't read my printout.** Try a flat, well-lit photo with the whole printout in frame and no glare. Members get 10 scans an hour (guests 3). They can always type readings in, and should check scanned numbers before saving.

**My Health Score looks wrong.** Ask for the readings they entered and their pool volume and sanitiser type (chlorine, salt, mineral). Salt is only scored for salt and mineral pools. A missing reading leaves part of the score out. If the numbers are right and the score still looks off, treat it as a possible bug.

**How much chemical do I add?** The Plan tab works it out for their litres. Check their pool volume in Setup is right first: most odd doses are a wrong volume.

**Can I get my records out?** Yes: "Your water record" export, or share a report link. The report link keeps the data in the link itself; it isn't stored on our server.

**Delete my account.** In the app: Your data → Delete your account, type DELETE. It removes their pool, every test, equipment, events and printout photos for good. Stripe keeps its own payment records as the law requires. If they ask us to do it, confirm it's the account owner's own address first, then pass to James.

**Stop the emails.** Every reminder has an unsubscribe link, or reply "unsubscribe". Reminders can also be switched off in Reminder settings **(check)**.

**Refunds, charges, card problems.** Always James. Log it, acknowledge, don't promise an outcome.

**Feature ideas.** Thank them, say what it would help with, log it as feature_request. Don't promise dates.

## Never in a reply

- Another customer's details, internal tools, admin pages, database or code names.
- Promises of refunds, trial extensions, free access, release dates or warranty outcomes.
- Medical advice beyond the Poisons line and "see a doctor".
- Recommending a particular shop or brand.
`
