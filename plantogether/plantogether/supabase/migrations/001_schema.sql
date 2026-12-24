create extension if not exists pgcrypto;
create schema if not exists private;

-- ---------- tables ----------
create table profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null default 'New planner' check (char_length(name) between 1 and 80),
  username text unique check (username ~ '^[a-z0-9_]{3,24}$'),
  avatar_url text check (avatar_url ~ '^https?://'),
  profile_visibility text not null default 'groups' check (profile_visibility in ('groups','private'))
);
-- bio and interests are separate so "private" visibility is enforced by the database
create table profile_details (
  user_id uuid primary key references profiles on delete cascade,
  bio text check (char_length(bio) <= 300),
  interests text[] not null default '{}'
);
-- only ever readable by its owner
create table user_settings (
  user_id uuid primary key references auth.users on delete cascade,
  location text,
  time_zone text not null default 'UTC',
  currency text not null default 'INR' check (char_length(currency) = 3),
  planning_style text,
  notify jsonb not null default '{"invite":true,"poll":true,"deadline":true,"mention":true,"plan":true,"decision":true,"event":true}',
  onboarded boolean not null default false
);
create table groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 80),
  description text check (char_length(description) <= 500),
  icon text not null default '✨' check (char_length(icon) <= 8),
  category text not null default 'custom' check (category in ('trip','hangout','college','celebration','family','work','custom')),
  visibility text not null default 'private' check (visibility in ('private','invite_only')),
  max_members int check (max_members between 2 and 500),
  location text check (char_length(location) <= 120),
  currency text not null default 'INR' check (char_length(currency) = 3),
  total_budget numeric check (total_budget >= 0),
  owner_id uuid not null references auth.users,
  archived boolean not null default false,
  permissions jsonb not null default '{"invite":"admin","create_poll":"member","edit_itinerary":"member","view_results":"member","finalise":"owner","suggest":"member","anonymous_allowed":true}',
  created_at timestamptz not null default now()
);
create table group_members (
  group_id uuid not null references groups on delete cascade,
  user_id uuid not null references profiles on delete cascade,
  role text not null default 'member' check (role in ('owner','admin','member','viewer')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index on group_members (user_id);
create table group_invitations (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups on delete cascade,
  token text not null unique default encode(gen_random_bytes(24), 'hex'),
  email text check (email = lower(email)),
  role text not null default 'member' check (role in ('admin','member','viewer')),
  requires_approval boolean not null default false,
  expires_at timestamptz not null default now() + interval '7 days',
  revoked boolean not null default false,
  created_by uuid references auth.users on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index on group_invitations (group_id);
create table join_requests (
  group_id uuid not null references groups on delete cascade,
  user_id uuid not null references profiles on delete cascade,
  role text not null default 'member' check (role in ('member','viewer')),
  created_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create table plans (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups on delete cascade,
  title text not null check (char_length(title) between 2 and 120),
  status text not null default 'planning' check (status in ('planning','decided','completed')),
  weights jsonb not null default '{"availability":30,"budget":30,"preferences":25,"convenience":15}',
  created_by uuid references profiles on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (id, group_id)
);
create index on plans (group_id);
create table plan_options (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null,
  group_id uuid not null,
  title text not null check (char_length(title) between 1 and 120),
  description text check (char_length(description) <= 1000),
  option_date date,
  cost numeric check (cost >= 0),
  travel_hours numeric check (travel_hours >= 0),
  distance_km numeric check (distance_km >= 0),
  tags text[] not null default '{}',
  created_by uuid references profiles on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (id, group_id),
  foreign key (plan_id, group_id) references plans (id, group_id) on delete cascade
);
create index on plan_options (plan_id);
create table option_interest (
  option_id uuid not null,
  group_id uuid not null,
  user_id uuid not null references profiles on delete cascade default auth.uid(),
  primary key (option_id, user_id),
  foreign key (option_id, group_id) references plan_options (id, group_id) on delete cascade
);
create table availability (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups on delete cascade,
  user_id uuid not null references profiles on delete cascade default auth.uid(),
  day date not null,
  status text not null check (status in ('available','unavailable','maybe','flexible')),
  starts_at timestamptz,
  ends_at timestamptz,
  check ((starts_at is null) = (ends_at is null) and (ends_at is null or ends_at > starts_at)),
  unique (group_id, user_id, day)
);
create table preferences (
  group_id uuid not null references groups on delete cascade,
  user_id uuid not null references profiles on delete cascade default auth.uid(),
  data jsonb not null default '{}' check (pg_column_size(data) < 8000),
  tags text[] not null default '{}',
  shared boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create table budgets (
  group_id uuid not null references groups on delete cascade,
  user_id uuid not null references profiles on delete cascade default auth.uid(),
  min_amount numeric not null check (min_amount >= 0),
  preferred numeric not null,
  max_amount numeric not null,
  check (min_amount <= preferred and preferred <= max_amount),
  primary key (group_id, user_id)
);
create table polls (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups on delete cascade,
  plan_id uuid,
  question text not null check (char_length(question) between 3 and 200),
  kind text not null check (kind in ('single','multiple','ranked','yesno')),
  anonymous boolean not null default false,
  allow_change boolean not null default true,
  live_results boolean not null default true,
  allow_add boolean not null default false,
  binding boolean not null default false,
  deadline timestamptz,
  closed_at timestamptz,
  created_by uuid references profiles on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (id, group_id),
  foreign key (plan_id, group_id) references plans (id, group_id) on delete cascade
);
create index on polls (group_id);
create table poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null,
  group_id uuid not null,
  label text not null check (char_length(label) between 1 and 120),
  position int not null default 0,
  unique (poll_id, label),
  foreign key (poll_id, group_id) references polls (id, group_id) on delete cascade
);
create table votes (
  poll_id uuid not null references polls on delete cascade,
  user_id uuid not null references profiles on delete cascade,
  choices uuid[] not null default '{}', -- ordered for ranked polls; empty = abstain
  updated_at timestamptz not null default now(),
  primary key (poll_id, user_id)
);
create table decisions (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups on delete cascade,
  plan_id uuid not null unique,
  option_id uuid not null,
  note text,
  decided_by uuid references profiles on delete set null,
  created_at timestamptz not null default now(),
  foreign key (plan_id, group_id) references plans (id, group_id) on delete cascade,
  foreign key (option_id, group_id) references plan_options (id, group_id)
    on delete cascade
);
create table itineraries (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups on delete cascade,
  plan_id uuid not null unique,
  title text not null,
  unique (id, group_id),
  foreign key (plan_id, group_id) references plans (id, group_id) on delete cascade
);
create table itinerary_items (
  id uuid primary key default gen_random_uuid(),
  itinerary_id uuid not null,
  group_id uuid not null,
  day date,
  at_time time,
  title text not null check (char_length(title) between 1 and 160),
  location text,
  description text check (char_length(description) <= 2000),
  cost numeric check (cost >= 0),
  assignee uuid references profiles on delete set null,
  link text check (link ~ '^https?://'),
  ai_suggested boolean not null default false,
  updated_at timestamptz not null default now(),
  foreign key (itinerary_id, group_id) references itineraries (id, group_id) on delete cascade
);
create index on itinerary_items (itinerary_id);
create table itinerary_history (
  id bigint generated always as identity primary key,
  group_id uuid not null references groups on delete cascade,
  item_id uuid not null,
  action text not null,
  snapshot jsonb not null,
  changed_by uuid references profiles on delete set null,
  changed_at timestamptz not null default now()
);
create table expenses (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  category text not null check (category in ('travel','accommodation','food','activities','shopping','misc')),
  estimated numeric not null default 0 check (estimated >= 0),
  actual numeric check (actual >= 0),
  member_id uuid references profiles on delete set null,
  created_at timestamptz not null default now()
);
create index on expenses (group_id);
create table messages (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups on delete cascade,
  user_id uuid not null references profiles on delete cascade default auth.uid(),
  body text not null check (char_length(body) between 1 and 2000),
  reply_to uuid,
  poll_id uuid,
  plan_id uuid,
  created_at timestamptz not null default now(),
  unique (id, group_id),
  foreign key (reply_to, group_id) references messages (id, group_id) on delete cascade,
  foreign key (poll_id, group_id) references polls (id, group_id) on delete cascade,
  foreign key (plan_id, group_id) references plans (id, group_id) on delete cascade
);
create index on messages (group_id, created_at);
create table reactions (
  message_id uuid not null,
  group_id uuid not null,
  user_id uuid not null references profiles on delete cascade default auth.uid(),
  emoji text not null check (char_length(emoji) <= 8),
  primary key (message_id, user_id, emoji),
  foreign key (message_id, group_id) references messages (id, group_id) on delete cascade
);
create table notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles on delete cascade,
  group_id uuid references groups on delete cascade,
  kind text not null,
  title text not null,
  link text not null,
  dedupe text not null,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, dedupe)
);
create table activity_logs (
  id bigint generated always as identity primary key,
  group_id uuid not null references groups on delete cascade,
  user_id uuid references profiles on delete set null,
  text text not null,
  created_at timestamptz not null default now()
);
create index on activity_logs (group_id, created_at desc);
create table reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles on delete cascade default auth.uid(),
  title text not null check (char_length(title) between 1 and 120),
  remind_on date not null
);
create table saved_ideas (
  user_id uuid not null references profiles on delete cascade default auth.uid(),
  idea text not null,
  primary key (user_id, idea)
);
create table rate_events (user_id uuid not null, action text not null, at timestamptz not null default now());
create index on rate_events (user_id, action, at);
