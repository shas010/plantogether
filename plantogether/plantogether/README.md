# PlanTogether

Less discussion. More decisions. Better plans.

Next.js 16, React, TypeScript, Tailwind, Supabase (Postgres, Auth, Storage, Realtime), Recharts, OpenAI.

## Setup
1. Node 22+. Run `npm install`.
2. Create a Supabase project.
3. Run the files in `supabase/migrations/` **in order** in the SQL editor (or `supabase link` then `supabase db push`).
4. `cp .env.example .env.local` and fill in the values.
5. In Supabase > Authentication > URL configuration, set the Site URL and allow `<site>/auth/callback**`.
6. Keep "Confirm email" on. Configure custom SMTP for real verification and reset emails.
7. Optional Google sign-in: enable the Google provider, then set `NEXT_PUBLIC_GOOGLE_AUTH=1`.
8. `npm run dev`, open http://localhost:3000.

## Environment variables
See `.env.example`. Only `NEXT_PUBLIC_*` values reach the browser. Never put the Supabase service-role key in this app; it is not needed.

## Deploy (Vercel)
Import the repository, add the variables, set `NEXT_PUBLIC_SITE_URL` to the production URL, deploy, and add that URL in Supabase auth settings. Turn on database backups in Supabase (availability depends on your plan).

## Demo data
There is no shared demo account. To try the flow, sign up two or three test users (different browser profiles), create a group and use the invite link.

## Tests
- `npm test`: matching, time zones, vote tallying, scoring, calendar export.
- `tests/run-db.sh`: access rules on a plain local Postgres with a stand-in `auth` schema. It drops and recreates the `pt_test` database **and the `anon` / `authenticated` roles**, so never point it at Supabase.
- `npm run build`: type check and production build.

`tests/ui-smoke/` renders every signed-in screen against a fixture server (made-up data, no rules). It catches crashes and overflow, not backend errors. From the project root: `sh tests/ui-smoke/run.sh` (needs Python with Playwright).

## API
Data access goes from the browser to Supabase under Row Level Security.

Database functions (`supabase.rpc`): `create_group`, `invite_preview`, `accept_invite`, `reject_invite`, `my_invitations`, `answer_join_request`, `set_role`, `remove_member`, `transfer_ownership`, `create_poll`, `cast_vote`, `poll_results`, `budget_summary`, `tag_summary`, `finalise_decision`, `refresh_reminders`, `use_ai`, `export_my_data`, `delete_account`.

HTTP routes (signed-in session cookie required):
- `POST /api/ai` `{groupId, mode: ask|summary|ideas|itinerary, question?, planId?}`. 20 requests per user per hour.
- `POST /api/invite-email` `{id}`: emails an invitation you created.

## Structure
`app/` pages and routes · `components/group/` one file per group tab · `lib/` calculations · `supabase/migrations/` schema, policies, functions.

## Privacy limits to know
- Budget and keyword totals carry no names, but in a very small group a determined member could narrow down others' figures.
- Anonymous polls hide names from members. The database owner can still see votes, and watching live counts change can reveal a vote; turn live results off for sensitive polls.
- Profile names and pictures are visible to group mates; "private" hides bio and interests. Anyone with a picture's URL can open it.

## Not built yet
Google Calendar sync and subscription feeds (only .ics export), maps and location search, live prices or trends, background email notifications and background push (reminders are created when a user opens the app), analytics beyond the budget chart, message attachments other than links.
