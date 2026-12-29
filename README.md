# GDG Babcock — Main Website

[![Keyway Secrets](https://www.keyway.sh/badge.svg?repo=GDGBabcockUniversity/GDGWebsite)](https://www.keyway.sh/vaults/GDGBabcockUniversity/GDGWebsite)

The home of **Google Developer Group, Babcock University** on the web:
[gdgbabcock.com](https://gdgbabcock.com). The 2026 redesign turns the site
into the front door of the whole GDG Babcock ecosystem — members sign up
here, complete one profile, and that profile follows them across
[RADAR](https://radar.gdgbabcock.com), Wrapped, Orbit, event attendance, and
automatic certificates.

## What the site does

- **Marketing site** — who we are, galleries, programs (ORBIT, RADAR,
  THE 100, GDG WEEK), the team, and partner CTA.
- **Native membership registration** (replaces the old Google Form + Apps
  Script): sign in with Google or email → 3-step onboarding at `/onboarding`
  (contact, academics, tracks) → WhatsApp group-chat links for the member's
  chosen track(s).
- **Member profile** at `/profile` — editable, plus the member's track group
  chats.

Identity is handled by the shared **auth service**
([`GDGBabcockUniversity/auth-v2`](https://github.com/GDGBabcockUniversity/auth-v2),
deployed at `auth.gdgbabcock.com`): Firebase sign-in on the client, exchanged
for a platform JWT. First login auto-creates the user; onboarding fills the
profile with one `PUT /auth/profile`.

## Stack

Next.js 14 (App Router) · React 18 · TypeScript · Tailwind CSS v4 (tokens in
`app/globals.css`, no tailwind.config) · Firebase client auth · Vercel.

## Pages

| Route | What |
| --- | --- |
| `/` | Home — who we are, annual structure, products, member pathway, campus, partner, team, latest RADAR |
| `/about` | Institutional About — pillars, structure, what membership means |
| `/products` | Everything we've shipped (RADAR, ORBIT, Babcock 100, BabcockVotes, …) |
| `/team` | The team, browsable by year and organized into sections |
| `/onboarding` | Native membership registration (replaces the Google Form) |
| `/profile` | The linked member profile |

## Event ticketing

The Next.js backend owns event publishing, RSVPs, capacity, tickets, check-ins,
and certificate records. Auth-v2 supplies the signed-in user and admin roles
through `GET /auth/me`. The ticketing database stores Auth-v2 user IDs and the
attendee details captured at registration for the organizer roster.

1. Provision a PostgreSQL database for the website and apply
   `psql "$EVENTS_DATABASE_URL" -v ON_ERROR_STOP=1 -f database/events.sql`.
2. Set server-only `EVENTS_DATABASE_URL` in the website deployment. Use a pooled
   connection string when running on Vercel. `AUTH_V2_API_URL` can override the
   server's Auth-v2 address, which otherwise uses `NEXT_PUBLIC_AUTH_API_URL`
   or `https://auth.gdgbabcock.com`.
3. Set `EVENTS_CERT_SERVICE_URL` and `EVENTS_CERT_SERVICE_TOKEN` on the website
   to enable certificate issuance and retries. Publish a staging event from
   `/admin` to verify the full flow.

For ticket email, set the server-only `EVENTS_EMAIL_ADMIN_KEY` to the GDG
Email Service admin key and `EVENTS_EMAIL_PROJECT_ID` to the website's email service project ID. The backend queues the project's `ticket`
template through the admin email endpoint at `https://email-service.pxxl.pro`
(override the origin with `EVENTS_EMAIL_SERVICE_URL` in local tests).
The event page still shows the ticket if the email service is unavailable
or the recipient opted out.

Event cover uploads use the public-read `event-covers` bucket on the Neon
branch associated with the deployment. Configure `EVENT_COVER_S3_ENDPOINT`,
`EVENT_COVER_S3_REGION`, `EVENT_COVER_S3_ACCESS_KEY_ID`, and
`EVENT_COVER_S3_SECRET_ACCESS_KEY` as server-only variables. Use a separate
branch and credential for previews that need uploads. Admins can upload
JPEG, PNG, and WebP images up to 3 MB from the event editor.

The website uses Drizzle ORM for event queries and transactions over the Neon
PostgreSQL connection. `database/events.sql` remains the database bootstrap
because it installs the ticket-code trigger as well as the tables. Existing
databases need no migration for the switch to Drizzle.

Apply `database/migrations/001_ticket_ids.sql` before deploying six-character ticket IDs. Existing QR codes remain valid.

The schema initializes a separate database. If a prior deployment has event
records in legacy auth, export and import those records before opening
registration on the website backend. Preserve event and user IDs and include the
attendee details for each imported registration.

## Editing content (no code required)

| What | Where |
| --- | --- |
| Tracks + **WhatsApp group links** | `lib/tracks.ts` |
| Nav, socials, marquee, hero slides, Apply URL | `lib/content/site.ts` |
| Products (names, statuses, links) | `lib/content/products.ts` |
| Programs + descriptions | `lib/content/programs.ts` |
| Member pathway + key CTAs | `lib/content/engage.ts` |
| Across-campus cards | `lib/content/campus.ts` |
| Hero quote cards | `lib/content/quotes.ts` |
| Gallery strips | `lib/content/gallery.ts` |
| What-we-do polaroids | `lib/content/what-we-do.ts` |
| Partner pills | `lib/content/partner.ts` |
| Team roster + org structure | `lib/team-data.ts` |
| Photos | drop files per `public/images/README.md` |

Missing photos render as **labeled placeholders** on the live page describing
exactly what to shoot/crop — see `public/images/README.md`.

### Team page (`lib/team-data.ts`)

Member data (name, role, photo, music, links) lives in `roster2526Raw`. Their
org placement — **section**, **subteam**, whether they **lead** it — lives in
the `ASSIGNMENTS` table, keyed by name. To move someone or fix an inferred
placement (marked `// ?`), edit that one entry. Sections render in the order
declared in `TEAM_SECTIONS` (Core → Tracks → Dev → Media → Events); leads sort
to the first row; track subteams are color-coded to the four brand tracks.

**Backfill a past year:** add a `rosterYYYYRaw` array + its `ASSIGNMENTS` (or
reuse `enrich(...)`), then push `{ id, label, members: enrich(rosterYYYYRaw) }`
onto `TEAM_YEARS`. Empty years show an "archive being assembled" placeholder.

## Development

```bash
pnpm install
pnpm dev
```

Create `.env.local` with the Firebase web-app config (and optionally the auth
service URL):

```bash
NEXT_PUBLIC_FIREBASE_API_KEY=…
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=…
NEXT_PUBLIC_FIREBASE_PROJECT_ID=…
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=…
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=…
NEXT_PUBLIC_FIREBASE_APP_ID=…
NEXT_PUBLIC_AUTH_API_URL=https://auth.gdgbabcock.com

# RADAR feed on the homepage + /products (same Sanity project as radar.gdgbabcock.com).
# Omit these and those sections fall back to an editorial "Read RADAR" card.
NEXT_PUBLIC_SANITY_PROJECT_ID=…
NEXT_PUBLIC_SANITY_DATASET=production

# Email service behind /unsubscribe. Server-only: the page posts to our own
# /api/unsubscribe, which forwards the token on. Without it the page still
# renders and the confirm step reports that the service is unavailable.
EMAIL_SERVICE_URL=https://email.gdgbabcock.com
```

Without the Firebase keys the site renders but sign-in is disabled. Note that
the build skips type errors (`next.config.mjs`), so run `pnpm exec tsc --noEmit`
before shipping.

---

Built by students, for students. 💙❤️💛💚
