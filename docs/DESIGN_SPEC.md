# Your Pool Mate: design specification v2

**15 December 2026.** Replaces the design-first spec (v1). It describes what is built, so every line can be checked against the app or the site. Where v1 and earlier decisions disagreed, the decision and the reason are in section 6.

## 1. The idea

The brand is a pool cut in half. White coping at the top, a band of waterline tiles, flat blue water, and the pebble floor of a backyard pool at the bottom. It is always a home pool: no lane lines, lane ropes or tiled competition-pool floors. That is the homepage from top to bottom, and the app borrows its parts.

One job comes before everything else: **can we swim, and what do I add?** The answer goes first and the amount is the biggest thing on the card.

## 2. Tokens

| Role | Value | Rule |
|---|---|---|
| Ocean | `#0B7799` | Water, primary buttons, links. White on it is 5.1:1 |
| Deep | `#085E78` | Pressed and hover |
| Depth | `#063B4C` | Headings, amounts, pebble-floor sections |
| Ink / Mid | `#13262E` / `#4E6671` | Body / supporting text. Mid is 5.4:1 or better on every ground |
| Mist | `#EAF6FA` | Quiet water panels |
| Coping sand | `#F5F1EA` | Quiet backyard panels |
| Sun | `#FFD166` | Start buttons on water, the highlighted phrase in headings on blue, and Undo |
| Safe / Caution / Urgent | `#0E7D5B` / `#915908` / `#C0392B` | Water status only. Never decoration |

- **Flat colour.** No gradients on fields or buttons. One solid colour keeps its contrast in full sun.
- **Page ground is white.** v1's pale blue-grey lowers contrast outdoors.
- **Type:** Albert Sans only. Headlines 800. `tabular-nums` everywhere, so amounts and dates line up and never jitter.
- **Sizes:** 17px body, 34px dose amount in the app. Touch targets 48px, with 44px as the floor.
- **Corners:** status labels 6px, like a tile. Never a capsule.
- **Headings:** highlight the one phrase that matters. A swipe of light blue under it on pale grounds, yellow text on blue. One per heading.
- **Signature parts:** waterline tile band (`/img/waterline.svg`), pebble floor texture on dark sections (`/img/pebble.svg`), the ring with a waterline (logo, loader and Health Score).
- **Never:** emoji as icons, commercial or lap-pool imagery, em or en dashes in site copy, `#0E7490`.

## 3. Homepage

| Section | Job |
|---|---|
| Dose check | Litres, pH, free chlorine, alkalinity, chlorine or salt. Swim call first, then ordered amounts. Runs the app's own engine |
| Three steps | Real app screens, no mock-ups |
| The record | Why a dated record matters. "May ask", never "requires" |
| Everything in the app | One scannable list: Know, Fix, Look after |
| Australian backyard | Storms, gate and fence, sun and stabiliser, rooftop solar |
| Ask Mate, pool shop, price, answers, questions | Same facts as the app |

The check's button opens sign-up with the pool already filled in. Below the check, every time: guide only, one product at a time, never mix, label first.

High alkalinity shows "lower it in small stages" instead of a total, because one large acid figure on a public page reads as one pour.

## 4. App

Bottom bar: **Today, History, Test, Ask Mate, More.** It is 84px tall, plus the phone's own home-bar space underneath, so icons and labels always fit. Every screen opens at its top.

**Today**
1. Swim call, with the score ring beside it
2. Next dose as an instruction: "Add **2.1 kg** bicarb soda", then "Done, I added it"
3. "Had heavy rain?", then local weather
4. Readings, with off-target ones always open
5. Around the pool: gate, fence line, skimmer basket, water level

**Heavy rain.** One tap puts the old call and plan on hold, greys the old score, shows four steps and asks for a test. It never softens a "don't swim". A new test clears it.

**Local weather.** Last 7 days, today and the next 6 for the saved postcode, as two rows of columns: day, sky, top temperature, rain bar. Both rows share one rain scale, and days with a test are marked. One line on top says what it means for the pool. When heavy rain fell after the last test, the rain question names the day. It only asks: weather never changes a dose or the swim call by itself, because rain can miss a street. Past rain is a station reading for the 24 hours to 9am, so it is worded "up to Wednesday morning". Monthly average temperature and UV are no longer shown; they still set the chlorine aim.

**Around the pool.** Gate and fence line monthly, basket and level weekly. Each tick is dated in the record. It is a reminder to look, never a statement that a barrier complies. In Victoria it also reminds the owner before the 4-year certificate. Elsewhere it sends them to their council, because rules differ by state and by when the pool was built.

**Guards.** "50" litres offers 50,000. An extra zero gets a question. Removing equipment or a log entry shows Undo for 7 seconds.

## 5. Scorecard against v1

| v1 item | Where it stands |
|---|---|
| Dose check above the fold without signing up | **Built** |
| Tabular numerals, 48px targets, flat high-contrast colour | **Built** |
| Heavy rain toggle, and its link to the test screen | **Built** |
| Gate, 900 mm zone, basket and level checks | **Built** |
| Volume guard and undo | **Built** |
| Solar pump timing, UV and stabiliser | **Built** (site copy, plus a tip on Today) |
| Salt pools: chlorinator first | Already live |
| Dosing order, history, setup, litres from tape-measure sizes | Already live |

## 6. Decided against, and why

| v1 asked for | Decision |
|---|---|
| $9 a month or $86 a year, plus a free tier | Keep 30 days free, $79 once for the first 300, then $49 a year |
| Accent `#0E7490` | It is the theme colour of another Australian pool app with a similar name. Keep ocean `#0B7799` |
| Plus Jakarta Sans and JetBrains Mono | Keep Albert Sans. Tabular numerals solve the same problem without a second font |
| Three tabs, with data kept on the device | Would lose History, Ask Mate and the account. The record has to survive a new phone |
| One "AS 1926.1" reminder for every state | The edition that applies depends on when the pool was built, and rules vary by state |
| Sample data and reset buttons | Not safe beside a real dated record |

## 7. Still open

1. **High alkalinity with low pH.** The app can show a large acid total even when pH is already low. The homepage avoids it; the app needs a decision from whoever signs off the dosing.
2. Dose figures, and the weather limits (20 mm is heavy rain, 35° is hot), are waiting on a pool professional's sign-off.
3. Local weather needs one database update (035) before it shows, and the `SILO_CONTACT_EMAIL` secret for the past week.
4. No real members' words or results on the homepage yet. Add them when they exist.
