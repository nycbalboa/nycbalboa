# NYC Balboa

Community website for the NYC Balboa swing dance scene (nycbalboa.com). Maintained by volunteer organizers. This file is the shared instruction set for **every** person and AI agent working in this repo (Codex reads it directly; `CLAUDE.md` points here).

> **Working with a non-technical editor?** If the person you're helping says they're in editor mode, or their personal instructions point to it, also follow [`docs/editor-mode.md`](docs/editor-mode.md). Design direction lives in [`docs/design-brief.md`](docs/design-brief.md) — follow it for any visual or copy change.

## What this site is

1. **Events calendar** — all NYC Balboa events. Source of truth is a shared Google Calendar, so organizers add/edit events without touching this repo.
2. **Content pages** — Begin, Socials, Learn, Resources, Weekly Practice. Copy lives in Markdown files in `src/content/`.
3. **Subdomain apps** — advanced contributors can run their own apps at `*.nycbalboa.com` via DNS CNAME. Independent deployments, NOT part of this repo.

## Site map (where things live)

| On the site | URL | Words live in | Page template |
|---|---|---|---|
| Homepage intro | `/` | `src/content/homepage.md` | `src/pages/index.astro` (also: the beginner class card, which replaces `homepage.md`'s first "New to Balboa?" paragraph whenever there's a series to show; title, social icons, "Upcoming Events" list from the calendar; a YSBD "Classes & workshops" card, `src/components/HomeYsbdCard.astro`, currently hidden for launch (`SHOW_YSBD_CARD = false` in `index.astro`, see issue #108), listing upcoming YSBD events whose calendar description has the sync's `Register:` link) |
| Begin | `/begin` | `src/content/begin.md` | `src/pages/begin.astro` |
| Socials | `/socials` | `src/content/socials.md` | `src/pages/socials.astro` |
| Learn | `/learn` | `src/content/learn.md`; the Private Lessons teacher cards come from `src/data/teachers.js` | `src/pages/learn.astro` |
| Calendar | `/calendar` | `src/content/events.md` (intro text only) | `src/pages/calendar.astro` (Google Calendar embed) |
| Resources | `/resources` | `src/content/resources.md` | `src/pages/resources.astro` |
| Weekly Practice | `/weekly-practice` (also `/wednesday-practice`, `/thursday-practice`) | `src/content/weekly-practice.md` | three identical page files — keep them in sync or turn the extras into redirects |
| Contact | `/contact` (the top menu's Contact link) | `src/content/contact.md` (email with Copy button, Instagram/Discord/Facebook links) | `src/pages/contact.astro` |
| Privacy | `/privacy` (public, linked from the bottom of `/classes` and the door sign-in; Google sign-in needs it) | `src/content/privacy.md` | `src/pages/privacy.astro` — update it if the site starts collecting anything new |
| Class waiver | `/waiver` (public; linked from the registration form, the door desk walk-in form and the bottom of `/classes`) | `src/content/waiver.md` | `src/pages/waiver.astro`. When the wording changes, update `WAIVER_VERSION` in `src/lib/classes/config.js` so new agreements record the new version |
| Welcome email (sent after registering) | — (email) | `src/content/welcome-email.md` (`{{placeholders}}` are filled in per student); subject line in `src/lib/classes/welcome-email.js` | `src/lib/classes/welcome-email.js` — see "Beginner classes" below |
| Curriculum | `/curriculum` | `src/content/curriculum.md` (intro); weekly topics come from the Curriculum tab of the classes sheet | `src/pages/curriculum.astro` |
| Teachers | `/teachers` | `src/data/teachers.js` (one profile per teacher: photo, contact, favorites, bio link, videos; shared with /learn's Private Lessons cards; keep each `id`, class listings link to it) | `src/pages/teachers/index.astro`, cards drawn by `src/components/TeacherCard.astro`; Natasha & Michael's joint bio is `/teachers/natasha-and-michael` (`src/content/bio-natasha-michael.md`) |
| Beginner classes | `/classes`, `/classes/thanks` | `src/content/classes.md` (door, next steps) and `src/content/classes-faq.md` (questions: each `###` heading becomes a tap-to-open question); `src/content/classes-roles.md` (the "Lead or follow?" explainer under the role choice); `src/content/classes-balboa2.md` (the full note that opens from the "Take Balboa 1 first" callout on a Balboa 2 series); schedule, teachers, prices and counts come from the classes Google Sheet (the short "Where" line, "New Yorker Hotel, near Penn Station", is built in `classes.astro` from the sheet's venue) | `src/pages/classes.astro` — see "Beginner classes" below |
| Practice music by BPM | `/bpm` (not in the menu; `/bpm/?demo` uses made-up songs) | — (tool text is in the page) | `src/pages/bpm.astro`; logic in `src/lib/bpm/` (`build.js` picks and orders songs, `spotify.js` talks to Spotify from the browser, `app.js` runs the page). Reads Shawn's Spotify BPM playlists listed in `src/data/bpm-playlists.js` (also the built-in tempo presets), builds a playlist from a weighted spread of tempos and refills one private "practice playlist" in the user's Spotify (found by `[bpm-practice]` in its description). Spotify runs in the browser: sign-in is PKCE with a Client ID pasted into the page, no server, no secret. Settings (saved spreads, exact BPMs, recent playlists, Client ID) are kept in localStorage (`src/lib/bpm/settings.js`) and, if the person signs in with Google on the page, synced between devices through `/api/bpm/settings` into the `bpm_settings` table of the `nycbalboa` D1 database (binding `DB` in `wrangler.jsonc`, tables in `migrations/`). Every item is time-stamped and copies are merged item by item (`src/lib/bpm/merge.js`), so deletions sync too. The song list is shared too: someone listed in `bpm_publishers` presses **Share this list with everyone** (it also happens by itself after a complete Update from Spotify), which stores it, with their exact BPMs, through `/api/bpm/library` (`src/lib/bpm/library.js` checks it); everyone else's page loads it, so they don't need to read the playlists from Spotify (Spotify may not let them) and only need Spotify to make the playlist. A saved spread can be passed on with **Share link**: the setting travels inside the link (`/bpm/#share=…`, nothing stored on the site), and whoever opens it can try it or save it to their own settings. Sign-ins started from `/bpm` accept any Google account; organizer pages still re-check the Door access tab. Spotify's Development Mode allows the app owner (Premium) plus 5 added users. Spotify redirect URI: `https://nycbalboa.com/bpm/`. Its own tab icon (rising bars, `public/icons/bpm.svg` + `bpm-32.png`) via Layout's `favicon` prop, and its own home screen app, **BPM Practice** (`<Layout app="bpm">`, `public/bpm.webmanifest`, `public/icons/bpm-*` icons), which opens straight to `/bpm/` |
| Top menu (its Contact link goes to `/contact`), footer (contact email with a Copy button, social links), colors, fonts, site-wide styles | every page | — | `src/layouts/Layout.astro`; the contact address is `CONTACT_EMAIL` in `src/lib/classes/config.js`. Show an email as visible text with a Copy button (`src/components/CopyEmail.astro`, or its button markup in Markdown), never as a bare "Contact"/"Reach out" mailto. |
| Old URLs that redirect | `/offerings` → `/learn`, `/events` → `/calendar` | — | `astro.config.mjs` |

Known duplication: the Instagram/Discord/Facebook links appear in both `Layout.astro` (footer) and `index.astro` (homepage header) and as text in `contact.md`. Update all of them together.

## Stack

- **Framework:** Astro 4, `output: "hybrid"` with the Cloudflare adapter. The homepage is server-rendered on each request (it fetches upcoming events from the public calendar feed via `src/lib/google-calendar.js`); other pages are static.
- **Hosting:** Cloudflare (Workers + static assets, `wrangler.jsonc`) — auto-deploys on push to `main`. **Merging to `main` = publishing.**
- **Preview builds:** every branch except `main` gets a Cloudflare Worker Preview (URL posted on the pull request). Previews use their own settings from the `previews` block of `wrangler.jsonc` (`SITE_ENV=preview`, the test sheet "NYC Balboa Website Database (TEST, used by preview builds only)" as `CLASSES_SHEET_ID`, D1 database `nycbalboa-preview`) and only the secrets set on the Worker's **Previews Base** (Stripe test key, no Resend key). The code refuses the live sheet or a live Stripe key on a preview, adds no one to the email list and sends no BCC to hello@; the live webhook ignores payments marked `site: preview`. Test sign-ups on a preview never reach real registrations or cards. Google sign-in can't work on preview addresses, so `/admin` on a preview shows an email + password form instead (`/api/auth/preview-signin`): the email must be on the TEST sheet's Door access tab and the password is the `PREVIEW_ADMIN_PASSWORD` secret (Previews Base only; ignored outside previews).
- **Local preview:** `npm install` once, then `npm run dev` → http://localhost:4321 (live-reloads as files change).
- **Codex desktop app:** the project's local-environment config (setup script `npm install`, **Preview site** action `npm run dev`) lives in `.codex/`. Keep it committed.
- **Build check:** `npm run build` must succeed before anything is merged. CI runs it on every pull request (`.github/workflows/build-check.yml`).
- **Domain:** nycbalboa.com, DNS on Cloudflare.
- **Database:** one Cloudflare D1 database, `nycbalboa` (binding `DB` in `wrangler.jsonc`), with a table per feature. Today: `bpm_settings` (the BPM page's synced settings), `bpm_library` (the BPM page's shared song list, one row) and `bpm_publishers` (Google emails allowed to share it, added by hand with `wrangler d1 execute`, not kept in the repo). Table definitions live in `migrations/` (apply new ones with `npx wrangler d1 migrations apply nycbalboa --remote`). Class data stays in the Google Sheet on purpose, so organizers can edit it.

## Conventions

- Never commit directly to `main`. One change = one branch = one pull request. Keep PRs small and describe them in plain English.
- Edit words in `src/content/*.md` whenever possible rather than in `.astro` templates.
- Reuse the color variables in `Layout.astro` (`--burgundy`, `--brass`, etc.) instead of inventing new hex values.
- **Mobile-first** — most visitors arrive on phones at or before a dance. Check every visual change at phone width (~390px) as well as desktop.
- Keep the homepage fast and simple — it's the address on flyers and Instagram.
- **Aesthetic:** Balboa is a vintage 1930s–40s swing dance. Warm, classic, readable — not trendy or neon. Details in `docs/design-brief.md`.
- Secrets (API keys, tokens) go in **GitHub Secrets** for scheduled jobs and CI, **Cloudflare Worker secrets** for anything the live site uses (e.g. Stripe), and a gitignored `.env` / `.dev.vars` locally. Never commit them.
- **Never hardcode event data into the repo** — events come from the Google Calendar.

## Before you call a change done

1. `npm run build` passes.
2. With `npm run dev` running, every page in the site map loads, and the page you changed looks right at desktop and phone widths.
3. Links you added or changed go where they should.
4. Nothing outside the scope of the request changed (`git diff` is small and on-topic).

## Beginner classes (registration + payments)

Beginner Balboa 1 and Beginner Balboa 2: 6-week series on Wednesdays that take turns (a new Balboa 1 every 12 weeks), with a discounted 1 + 2 bundle, Lead/Follow caps, Stripe payments and a waitlist. Requirements: "Website Requirements v2 (Balboa 1/2)" tab of the curriculum Google Doc.

- **Source of truth:** the "NYC Balboa Beginner Classes" Google Sheet (ID in `src/lib/classes/config.js`). Tabs: Settings (series, bundle and drop-in prices, `series_weeks`, caps, times, cutoffs, venue), Series (A start date = first class, B level 1 or 2, C status Open/Hidden/Cancelled, D lead cap, E follow cap, F skipped dates like `12/23/2026, 12/30/2026`, G notes), Weeks (teachers per date; ticking Cancelled also skips that date), Teachers (`/teachers#anchor`), Curriculum (A level, B week, C topic, D details), Registrations (columns A–V; U is "Welcome email", V "Email list"), Waitlist. A series is known by its start date: don't change a Series start date once people have registered (Registrations column B holds it). A skipped date pushes the end of the series a week later. The old Months tab is no longer read. Organizers edit the sheet, not the code. Teacher anchors are the `id`s in `src/data/teachers.js`.
- **Bundle:** a Balboa 1 plus the next Balboa 2 after it ends, sold in advance only (until Balboa 1's advance prices end). One payment adds two Registrations rows (one per series, half the amount each, Type `Bundle`), so it counts in both series. A refund marks both rows.
- **Registrations column Q (Type):** `Series` (blank means this too), `Bundle` or `Drop-in`. Drop-ins (added at the door desk) don't take a spot.
- **Registrations columns R (Fee) and S (Net):** Stripe's fee and what we receive, read from the payment's balance transaction when the payment is recorded (a bundle's fee is split like its amount). Door rows get Fee 0. Card payments are captured asynchronously, so the fee usually settles a few seconds after checkout: the thanks page never waits for it, but the webhook waits up to ~6 seconds and then fills R/S, and a `charge.updated` event (subscribe the webhook to it) fills them when the fee settles. Anything still blank is filled when the roster opens, or by its "Fill in Stripe fees" button (`/api/admin/fees`). The roster shows the total after fees.
- **Registrations column T (Waiver):** who agreed to `/waiver`, which version (`WAIVER_VERSION`) and when, e.g. `Agreed online 1/2/2027 19:05:00 (version 2026-12-08)` or `Agreed at the door … ticked by Natasha`. Online: a required checkbox on the registration form; `/api/classes/checkout` refuses a missing or out-of-date version and passes it through Stripe metadata (`waiver`, `waiver_agreed_at`). Door: a required "They've read and agree" checkbox on the walk-in form. Cash/Venmo rows typed into the sheet by hand need it filled in by hand.
- **Welcome email:** after a paid online registration (webhook or thanks page, whichever adds the rows) and a door Series/Bundle sign-up that has an email (not drop-ins), the site emails the student from `hello@nycbalboa.com` (replies go there too) through Resend's API: class, dates, venue, what to wear, the waiver link. One email per payment (a bundle gets one email listing both series); Resend's idempotency key stops duplicates. Sent with `waitUntil`, after the response, so it never slows checkout. Registrations column U ("Welcome email") notes `Sent …` or `Not sent (reason)`. Test-mode registrations get a `[Test]` subject. Without the `RESEND_API_KEY` secret nothing is sent and column U stays blank. Stripe sends its own receipt (Customer emails setting in Stripe). Every welcome email is BCC'd to `WELCOME_BCC_EMAIL` (`hello@nycbalboa.com`, in `src/lib/classes/config.js`) so organizers see each registration; hello@ is a Google Group, which may hold these as spam until its spam setting lets them through.
- **Email list (announcements):** an unticked-by-default "Email me about future classes and events" box on the registration form (and "They'd like emails…" on the door desk walk-in form). Online it travels in Stripe metadata (`announcements: yes/no`). Ticked → the person is added (or re-subscribed) as a Resend contact (plus segment `RESEND_SEGMENT_ID` if that Worker variable is set), after the response, by `src/lib/classes/mailing-list.js`. Unticked → nothing is touched, so an unsubscribe in Resend sticks. Registrations column V ("Email list") = `No`, `Yes`, `Yes, added …` or `Yes, but not added yet (reason)`. The thanks page sets a `nycb_list` cookie so `/classes` on that device says "You're already on our email list" instead of the box. Announcements are sent as Resend broadcasts (which carry the unsubscribe link). The `RESEND_API_KEY` must have Full access for contacts.
- **Nothing is set up in Stripe per month.** `/api/classes/checkout` works out the price from the sheet and creates a Stripe Checkout Session; `/api/stripe-webhook` and `/classes/thanks` add the paid registration to the Registrations tab (deduplicated by payment ID). Cash/Venmo sign-ups are typed into that tab by hand.
- **Prices** (Student and Regular only; there's no Benefactor tier) are totals for a series (`price_series_advance_*`, `price_series_door_*`), the bundle (`price_bundle_*` online, `price_bundle_door_*` at the door, sold at the door desk while that Balboa 1 is the door series) and one class (`price_dropin_*`).
- **Sheet cache:** public pages (homepage card, `/classes`, `/classes/thanks`) call `loadClasses(env, { cached: true })`, sharing one sheet read per minute (memory + Cloudflare cache) to stay under Google's ~60 reads/minute limit; if Google fails, a copy up to 10 minutes old is reused. Checkout and organizer pages always read fresh. The site's own writes clear this instance's copy.
- **Counts** = Registrations rows with Status `Paid` whose Mode matches the Stripe key (`test` with `sk_test_…`, `live` with `sk_live_…`).
- **Organizer area (`/admin`, not linked anywhere public):** `/admin` is the organizer sign-in (signed-in organizers go straight to the desk; they also see the same organizer menu bar on `/classes`, which nobody else gets); the **door desk** for class night is at `/admin/desk` (always the series of tonight's or the next class, no picker; the walk-in form takes the whole series, the Balboa 1 + 2 bundle (when tonight's series is a Balboa 1; adds two rows like an online bundle) or a drop-in; search, "Check in" per person, which writes the date and organizer to the Registrations tab's "Checked in" column once per series, and an "Add a walk-in" form that adds and checks in; `/admin/door` redirects there); every admin page has a menu bar (`src/components/admin/AdminNav.astro`); `/admin/cash` tracks door cash until it reaches whoever has "Receives money" ticked on the Door access tab (Registrations columns O "Collected by" and P "Handed over"; Venmo/card and the receiver's own cash need no hand-over; only receivers can mark cash received); the class roster is at `/admin/roster` (everyone registered for a series, online, bundle and door, with a copy-all-emails button); door sign-ups are at `/admin/door`, where organizers add cash/Venmo/other sign-ups ("Sign in with Google" via the site-wide sign-in in `src/lib/auth.js`, routes `/api/auth/google/*`, redirect URI `https://nycbalboa.com/api/auth/google/callback`; organizer sign-ins only work for emails on the sheet's "Door access" tab (checked in the callback before a session is created; sign-ins started from `/bpm` accept any Google account, for BPM settings only), and every organizer page and action re-checks the tab, re-checked on every request, so deleting a row removes access; phones stay signed in for 30 days; each entry notes who added it). Rows go to the Registrations tab with Paid = Door, so the counts include them. Students paying by card should use the QR code to `/classes` instead.
- **Secrets** (Cloudflare Worker secrets in production; `.dev.vars` locally, see `.dev.vars.example`): `GOOGLE_SERVICE_ACCOUNT_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `SESSION_SECRET`, `RESEND_API_KEY` (welcome email and email list, Full access; nycbalboa.com is a verified domain in Resend), optional plain variable `RESEND_SEGMENT_ID`. `CLASSES_SAMPLE_DATA=true` shows example data without credentials.
- **Home screen app:** icons in `public/icons/` ("Bal" design), `public/site.webmanifest` (`display: minimal-ui`), head tags and the footer "Add NYC Balboa to your home screen" link + steps dialog in `Layout.astro`. Organizer pages (`<Layout app="desk">`) install a separate **Bal Desk** app instead (`public/admin.webmanifest`, brass `public/icons/desk-*` icons) that opens straight to `/admin/desk`. `/bpm` installs **BPM Practice** (`public/bpm.webmanifest`, rising-bars `public/icons/bpm-*` icons), which opens `/bpm/`.
- Code: `src/lib/classes/` (schedule logic, sheet writes), `src/lib/google-sheets.js`, `src/lib/stripe.js` — plain `fetch`, no extra dependencies.

## Ask a maintainer (Shawn or the repo owners) before touching

- `astro.config.mjs`, `wrangler.jsonc`, `package.json` / `package-lock.json` (build, hosting, dependencies)
- `.github/workflows/`, `scripts/`, `src/lib/google-calendar.js` (calendar automation — see invariants below)
- The calendar ID/embed URL in `src/pages/calendar.astro`
- Class payments: `src/lib/stripe.js`, `src/pages/api/`
- Deleting a page or changing a page's URL (flyers and Instagram link to these — add a redirect instead)
- DNS, domain, Cloudflare or GitHub settings

## Calendar automation (events sync)

The Google Calendar is **auto-populated daily** from external sources, alongside events organizers add by hand. Lives in `scripts/` + a GitHub Actions cron. Full history & decisions: **GitHub issue #17**.

- **Sources:** YSBD (You Should Be Dancing) class/workshop/party schedule, and a private Thursday Practice Google Sheet. Each reconciled into the same calendar.
- **`scripts/fetch-ysbd.mjs`** — scrapes YSBD's three MindBody/Healcode schedule widgets via the **JSONP** `load_markup` endpoint (the `.json` twin flakes with intermittent 500s — use JSONP). Keeps anything mentioning "balboa" in name OR description.
- **`scripts/sync-calendar.mjs`** (YSBD) and **`scripts/sync-thursday.mjs`** (sheet) — reconcile insert/update/delete into the calendar.
- **Cancelling a practice:** keep the row's date in the sheet and write "Cancelled" in its Hosts (or More info) cell. The sync keeps the event but retitles it "CANCELLED – Balboa Practice". Deleting the row removes the event instead.
- **Daily job:** `.github/workflows/ysbd-sync.yml`, cron 11:00 UTC, two steps (YSBD + Thursday). `.github/workflows/practice-dry-run.yml` is a manual read-only preview.
- **Auth:** Google service account (`calendar-sync@nycbalboa-sync.iam.gserviceaccount.com`, "Make changes to events"); key + calendar id in GitHub Secrets (`GOOGLE_SERVICE_ACCOUNT_KEY`, `CALENDAR_ID`). `scripts/package.json` keeps `googleapis` OUT of the site build.

**Safety invariants — do not break these:**
- **Dry-run by default**; `--apply` writes. Live switch = repo variable `YSBD_SYNC_APPLY=true`.
- Each source only touches its OWN events, tagged `extendedProperties.private.source` (`ysbd-sync` / `thursday-practice`). **Hand-entered events are never modified or deleted.**
- **Hand-entered dedup:** if a human already added a matching event, the sync skips creating its own.
- Deterministic event IDs (hash of date|start|name) → idempotent, no duplicates.
- A failed fetch/sheet-read is "unknown," never "empty" — the sync aborts rather than deleting on an outage.

## Notes

- The iframe embed is the calendar **display**; the service account only **writes** synced events. Keep the iframe until there's a real reason to upgrade.
- Google Calendar must stay "Make available to public → See all event details" or events disappear for visitors.
- Calendar embed: Month view on desktop (≥640px), Agenda view on mobile (<640px), switched on resize.
- Roadmap: styling pass; later, a custom-styled calendar via the Google Calendar API.
