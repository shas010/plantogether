-- ---------- groups and membership ----------
create function public.create_group(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare g uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  perform private.limit_rate('group', 10, '1 hour');
  insert into groups (name, description, icon, category, visibility, max_members, location, currency, owner_id)
  values (trim(p->>'name'), p->>'description', coalesce(p->>'icon', '✨'), coalesce(p->>'category', 'custom'),
    coalesce(p->>'visibility', 'private'), (p->>'max_members')::int, p->>'location', coalesce(p->>'currency', 'INR'), auth.uid())
  returning id into g;
  insert into group_members values (g, auth.uid(), 'owner');
  return g;
end $$;

create function private.add_member(g uuid, u uuid, r text) returns void language plpgsql security definer set search_path = public as $$
declare cap int;
begin
  select max_members into cap from groups where id = g and not archived for update;
  if not found then raise exception 'This group is archived'; end if;
  if exists (select 1 from group_members where group_id = g and user_id = u) then return; end if;
  if cap is not null and (select count(*) from group_members where group_id = g) >= cap then raise exception 'This group is full'; end if;
  insert into group_members values (g, u, r);
  insert into activity_logs (group_id, user_id, text) values (g, u, 'joined the group');
end $$;

create function private.valid_invite(t text) returns group_invitations language plpgsql stable security definer set search_path = public as $$
declare i group_invitations;
begin
  select * into i from group_invitations where token = t and not revoked and expires_at > now();
  if not found or (i.email is not null and i.email <> lower(coalesce(auth.jwt()->>'email', ''))) then
    raise exception 'This invitation is invalid, expired, revoked or meant for another email address';
  end if;
  return i;
end $$;

create function public.invite_preview(t text) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare i group_invitations := private.valid_invite(t);
begin
  return (select jsonb_build_object('group_id', g.id, 'name', g.name, 'icon', g.icon, 'description', g.description,
    'role', i.role, 'requires_approval', i.requires_approval,
    'members', (select count(*) from group_members where group_id = g.id)) from groups g where g.id = i.group_id);
end $$;

create function public.accept_invite(t text) returns text language plpgsql security definer set search_path = public as $$
declare i group_invitations := private.valid_invite(t);
begin
  if exists (select 1 from group_members where group_id = i.group_id and user_id = auth.uid()) then return 'joined'; end if;
  if i.requires_approval then
    insert into join_requests (group_id, user_id, role) values (i.group_id, auth.uid(), case when i.role = 'viewer' then 'viewer' else 'member' end)
      on conflict do nothing;
    perform private.notify(user_id, i.group_id, 'invite', 'Someone asked to join your group', '/groups/' || i.group_id || '?tab=members', 'join:' || i.group_id || ':' || auth.uid())
      from group_members where group_id = i.group_id and role in ('owner','admin');
    return 'requested';
  end if;
  perform private.add_member(i.group_id, auth.uid(), i.role);
  if i.email is not null then update group_invitations set revoked = true where id = i.id; end if;
  return 'joined';
end $$;

create function public.reject_invite(t text) returns void language plpgsql security definer set search_path = public as $$
declare i group_invitations := private.valid_invite(t);
begin
  if i.email is not null then update group_invitations set revoked = true where id = i.id; end if;
end $$;

create function public.my_invitations() returns table (token text, name text, icon text, role text, expires_at timestamptz)
language sql stable security definer set search_path = public as
$$ select i.token, g.name, g.icon, i.role, i.expires_at from group_invitations i join groups g on g.id = i.group_id
   where i.email = lower(auth.jwt()->>'email') and not i.revoked and i.expires_at > now() and not g.archived $$;

create function public.answer_join_request(g uuid, u uuid, approve boolean) returns void language plpgsql security definer set search_path = public as $$
declare r text;
begin
  if not private.active(g, 2) then raise exception 'Not allowed'; end if;
  delete from join_requests where group_id = g and user_id = u returning role into r;
  if r is null then raise exception 'Request not found'; end if;
  if approve then
    perform private.add_member(g, u, r);
    perform private.notify(u, g, 'invite', 'Your join request was approved', '/groups/' || g, 'approved:' || g);
  end if;
end $$;

create function public.set_role(g uuid, u uuid, r text) returns void language plpgsql security definer set search_path = public as $$
begin
  if private.my_rank(g) < 3 or u = auth.uid() or r not in ('admin','member','viewer') then raise exception 'Not allowed'; end if;
  update group_members set role = r where group_id = g and user_id = u;
end $$;

-- remove someone, or leave (u = yourself)
create function public.remove_member(g uuid, u uuid) returns void language plpgsql security definer set search_path = public as $$
declare target int := coalesce((select private.rank(role) from group_members where group_id = g and user_id = u), -1);
begin
  if target < 0 then raise exception 'Not a member'; end if;
  if target = 3 then raise exception 'Transfer ownership before leaving'; end if;
  if u <> auth.uid() and not (private.my_rank(g) >= 2 and private.my_rank(g) > target) then raise exception 'Not allowed'; end if;
  delete from group_members where group_id = g and user_id = u;
  delete from availability where group_id = g and user_id = u;
  delete from preferences where group_id = g and user_id = u;
  delete from budgets where group_id = g and user_id = u;
  delete from option_interest where group_id = g and user_id = u;
  delete from votes where user_id = u and poll_id in (select id from polls where group_id = g and closed_at is null);
end $$;

create function public.transfer_ownership(g uuid, u uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if private.my_rank(g) < 3 or u = auth.uid() then raise exception 'Not allowed'; end if;
  if not exists (select 1 from group_members where group_id = g and user_id = u) then raise exception 'Not a member'; end if;
  perform set_config('app.transfer', 'on', true);
  update groups set owner_id = u where id = g;
  perform set_config('app.transfer', '', true);
  update group_members set role = 'admin' where group_id = g and user_id = auth.uid();
  update group_members set role = 'owner' where group_id = g and user_id = u;
end $$;

-- ---------- polls ----------
create function public.create_poll(g uuid, p jsonb, options text[]) returns uuid language plpgsql security definer set search_path = public as $$
declare pid uuid; k text := p->>'kind'; dl timestamptz := (p->>'deadline')::timestamptz; anon boolean := coalesce((p->>'anonymous')::boolean, false);
begin
  if not private.can(g, 'create_poll') then raise exception 'You are not allowed to create polls here'; end if;
  if anon and not coalesce((select (permissions->>'anonymous_allowed')::boolean from groups where id = g), true) then
    raise exception 'Anonymous voting is disabled in this group'; end if;
  if dl is not null and dl <= now() then raise exception 'The deadline must be in the future'; end if;
  if k = 'yesno' then options := array['Yes','No'];
  else options := array(select o from (select trim(x) o, min(n) n from unnest(options) with ordinality t(x, n) where trim(x) <> '' group by 1) s order by n);
  end if;
  if coalesce(array_length(options, 1), 0) < 2 then raise exception 'Add at least two different options'; end if;
  insert into polls (group_id, plan_id, question, kind, anonymous, allow_change, live_results, allow_add, binding, deadline)
  values (g, (p->>'plan_id')::uuid, trim(p->>'question'), k, anon, coalesce((p->>'allow_change')::boolean, true),
    coalesce((p->>'live_results')::boolean, true), k <> 'yesno' and coalesce((p->>'allow_add')::boolean, false),
    coalesce((p->>'binding')::boolean, false), dl) returning id into pid;
  insert into poll_options (poll_id, group_id, label, position) select pid, g, x, n from unnest(options) with ordinality t(x, n);
  return pid;
end $$;

create function public.cast_vote(p uuid, picks uuid[]) returns void language plpgsql security definer set search_path = public as $$
declare v polls;
begin
  select * into v from polls where id = p for share;
  if not found or not private.active(v.group_id, 1) then raise exception 'Not allowed'; end if;
  if v.closed_at is not null or v.deadline < now() then raise exception 'Voting has closed'; end if;
  picks := coalesce(picks, '{}');
  if (select count(distinct x) from unnest(picks) x) <> cardinality(picks)
     or exists (select 1 from unnest(picks) x where not exists (select 1 from poll_options o where o.id = x and o.poll_id = p))
     or (v.kind in ('single','yesno') and cardinality(picks) > 1) then raise exception 'Invalid ballot'; end if;
  if not v.allow_change and exists (select 1 from votes where poll_id = p and user_id = auth.uid()) then
    raise exception 'Votes cannot be changed in this poll'; end if;
  insert into votes (poll_id, user_id, choices) values (p, auth.uid(), picks)
    on conflict (poll_id, user_id) do update set choices = excluded.choices, updated_at = now();
end $$;

create function public.poll_results(p uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v polls; open boolean; show boolean;
begin
  select * into v from polls where id = p;
  if not found or private.my_rank(v.group_id) < 1 then raise exception 'Not allowed'; end if;
  open := v.closed_at is null and (v.deadline is null or v.deadline > now());
  show := private.can(v.group_id, 'view_results') and (v.live_results or not open);
  return jsonb_build_object(
    'open', open, 'visible', show,
    'eligible', (select count(*) from group_members where group_id = v.group_id and role <> 'viewer'),
    'voted', (select count(*) from votes where poll_id = p),
    'ballots', case when show then coalesce((select jsonb_agg(jsonb_build_object(
        'choices', t.choices, 'voter', case when v.anonymous then null else pr.name end) order by case when v.anonymous then t.choices::text else pr.name end)
      from votes t join profiles pr on pr.id = t.user_id where t.poll_id = p), '[]') else '[]'::jsonb end);
end $$;

-- ---------- privacy-preserving aggregates ----------
-- Amounts are returned only once 3+ members have answered, and never with names.
create function public.budget_summary(g uuid, costs numeric[] default '{}') returns jsonb language plpgsql stable security definer set search_path = public as $$
declare n int;
begin
  if private.my_rank(g) < 1 then raise exception 'Not allowed'; end if;
  select count(*) into n from budgets where group_id = g;
  if n < 3 then return jsonb_build_object('count', n, 'ready', false); end if;
  return (select jsonb_build_object('count', n, 'ready', true,
    'average', round(avg(preferred)), 'lowest_max', min(max_amount), 'highest_max', max(max_amount), 'highest_min', max(min_amount),
    'affordable', (select coalesce(jsonb_agg((select count(*) from budgets b where b.group_id = g and b.max_amount >= c.x) order by c.i), '[]')
                   from unnest(costs[1:30]) with ordinality c(x, i)))
    from budgets where group_id = g);
end $$;

-- how many members named each preference tag (no names)
create function public.tag_summary(g uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if private.my_rank(g) < 1 then raise exception 'Not allowed'; end if;
  return jsonb_build_object(
    'responses', (select count(*) from preferences where group_id = g),
    'tags', (select coalesce(jsonb_object_agg(tag, n), '{}') from (
       select tag, count(*) n from preferences, unnest(tags) tag where group_id = g group by tag
       having count(*) >= 2) s));  -- a tag only one person named is never revealed
end $$;

-- ---------- decisions ----------
create function public.finalise_decision(o uuid, note text default null) returns uuid language plpgsql security definer set search_path = public as $$
declare opt plan_options; it uuid; pt text;
begin
  select * into opt from plan_options where id = o;
  if not found or not private.can(opt.group_id, 'finalise') then raise exception 'You are not allowed to finalise decisions'; end if;
  if exists (select 1 from decisions where plan_id = opt.plan_id) then raise exception 'This plan is already decided'; end if;
  insert into decisions (group_id, plan_id, option_id, note, decided_by) values (opt.group_id, opt.plan_id, o, note, auth.uid());
  update plans set status = 'decided' where id = opt.plan_id returning title into pt;
  insert into itineraries (group_id, plan_id, title) values (opt.group_id, opt.plan_id, pt || ': ' || opt.title) returning id into it;
  insert into activity_logs (group_id, user_id, text) values (opt.group_id, auth.uid(), 'finalised ' || opt.title);
  perform private.notify_group(opt.group_id, 'decision', 'Decided: ' || opt.title, '/groups/' || opt.group_id || '?tab=itinerary', 'decision:' || opt.plan_id);
  return it;
end $$;

-- tasks and expenses can only be assigned to people in the group
create function private.check_assignee() returns trigger language plpgsql security definer set search_path = public as $$
declare who uuid := (to_jsonb(new)->>tg_argv[0])::uuid;
begin
  -- only when the assignee changes, so rows kept by a former member stay editable
  if who is not null and (tg_op = 'INSERT' or who is distinct from (to_jsonb(old)->>tg_argv[0])::uuid)
     and not exists (select 1 from group_members where group_id = new.group_id and user_id = who) then
    raise exception 'That person is not in this group';
  end if;
  return new;
end $$;
create trigger assignee before insert or update on itinerary_items for each row execute function private.check_assignee('assignee');
create trigger assignee before insert or update on expenses for each row execute function private.check_assignee('member_id');

-- ---------- time based reminders, generated for the signed-in user ----------
create function public.refresh_reminders() returns void language plpgsql security definer set search_path = public as $$
begin
  perform private.notify(auth.uid(), p.group_id, 'deadline', 'Voting closes soon: ' || p.question, '/groups/' || p.group_id || '?tab=polls', 'deadline:' || p.id)
    from polls p join group_members m on m.group_id = p.group_id and m.user_id = auth.uid() and m.role <> 'viewer'
    where p.closed_at is null and p.deadline between now() and now() + interval '24 hours'
      and not exists (select 1 from votes v where v.poll_id = p.id and v.user_id = auth.uid());
  perform private.notify(auth.uid(), d.group_id, 'event', 'Coming up: ' || o.title, '/groups/' || d.group_id || '?tab=itinerary', 'event:' || d.id)
    from decisions d join plan_options o on o.id = d.option_id join group_members m on m.group_id = d.group_id and m.user_id = auth.uid()
    where o.option_date between current_date and current_date + 2;
  perform private.notify(auth.uid(), null, 'event', 'Reminder: ' || r.title, '/calendar', 'reminder:' || r.id)
    from reminders r left join user_settings s on s.user_id = r.user_id
    where r.user_id = auth.uid() and r.remind_on <= (now() at time zone coalesce(s.time_zone, 'UTC'))::date;
end $$;

-- ---------- AI rate limit ----------
create function public.use_ai() returns void language plpgsql security definer set search_path = public as
$$ begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  perform private.limit_rate('ai', 20, '1 hour');
end $$;

-- ---------- account ----------
create function public.export_my_data() returns jsonb language sql stable security definer set search_path = public as
$$ select jsonb_build_object(
  'profile', (select to_jsonb(x) from profiles x where id = auth.uid()),
  'details', (select to_jsonb(x) from profile_details x where user_id = auth.uid()),
  'settings', (select to_jsonb(x) from user_settings x where user_id = auth.uid()),
  'memberships', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from group_members x where user_id = auth.uid()),
  'availability', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from availability x where user_id = auth.uid()),
  'preferences', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from preferences x where user_id = auth.uid()),
  'budgets', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from budgets x where user_id = auth.uid()),
  'votes', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from votes x where user_id = auth.uid()),
  'messages', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from messages x where user_id = auth.uid()),
  'reminders', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from reminders x where user_id = auth.uid()),
  'saved_ideas', (select coalesce(jsonb_agg(idea), '[]') from saved_ideas where user_id = auth.uid())) $$;

create function public.delete_account() returns void language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from groups g where g.owner_id = auth.uid()
      and exists (select 1 from group_members m where m.group_id = g.id and m.user_id <> auth.uid())) then
    raise exception 'Transfer or delete the groups you own first';
  end if;
  delete from groups where owner_id = auth.uid();
  delete from auth.users where id = auth.uid();
end $$;

-- ---------- activity, notifications, history ----------
create function private.on_event() returns trigger language plpgsql security definer set search_path = public as $$
declare r jsonb; g uuid; msg text; m record; actor uuid;
begin
  -- null while an account is being deleted: its profile row is already gone
  select id into actor from profiles where id = auth.uid();
  r := to_jsonb(case when tg_op = 'DELETE' then old else new end);
  g := (r->>'group_id')::uuid;
  if not exists (select 1 from groups where id = g) then return null; end if;  -- group being deleted
  if tg_table_name = 'polls' then
    msg := 'created a poll: ' || (r->>'question');
    perform private.notify_group(g, 'poll', 'New poll: ' || (r->>'question'), '/groups/' || g || '?tab=polls', 'poll:' || (r->>'id'));
  elsif tg_table_name = 'plans' then msg := 'started a plan: ' || (r->>'title');
  elsif tg_table_name = 'plan_options' then msg := 'suggested ' || (r->>'title');
  elsif tg_table_name = 'availability' then
    if not exists (select 1 from activity_logs where group_id = g and user_id = auth.uid() and text = 'updated availability' and created_at > now() - interval '1 hour')
      then msg := 'updated availability'; end if;
  elsif tg_table_name = 'itinerary_items' then
    insert into itinerary_history (group_id, item_id, action, snapshot, changed_by) values (g, (r->>'id')::uuid, lower(tg_op), r, actor);
    msg := case tg_op when 'INSERT' then 'added ' when 'UPDATE' then 'edited ' else 'removed ' end || (r->>'title') || ' in the itinerary';
    perform private.notify_group(g, 'plan', 'The itinerary was updated', '/groups/' || g || '?tab=itinerary', 'itin:' || g || ':' || to_char(now(), 'YYYYMMDDHH24'));
  elsif tg_table_name = 'messages' then
    for m in select p.id from group_members gm join profiles p on p.id = gm.user_id
      where gm.group_id = g and p.id <> auth.uid() and p.username is not null
      and lower(r->>'body') ~ ('(^|\s)@' || p.username || '($|[^a-z0-9_])') loop
      perform private.notify(m.id, g, 'mention', 'You were mentioned in a discussion', '/groups/' || g || '?tab=chat', 'mention:' || (r->>'id'));
    end loop;
  elsif tg_table_name = 'group_invitations' then
    for m in select id from auth.users where lower(email) = r->>'email' loop
      perform private.notify(m.id, null, 'invite', 'You have a group invitation', '/invite/' || (r->>'token'), 'invite:' || (r->>'id'));
    end loop;
  end if;
  if msg is not null then insert into activity_logs (group_id, user_id, text) values (g, actor, msg); end if;
  return null;
end $$;
create trigger ev after insert on polls for each row execute function private.on_event();
create trigger ev after insert on plans for each row execute function private.on_event();
create trigger ev after insert on plan_options for each row execute function private.on_event();
create trigger ev after insert or update on availability for each row execute function private.on_event();
create trigger ev after insert or update or delete on itinerary_items for each row execute function private.on_event();
create trigger ev after insert on messages for each row execute function private.on_event();
create trigger ev after insert on group_invitations for each row execute function private.on_event();

create function private.throttle() returns trigger language plpgsql security definer set search_path = public as
$$ begin
  if tg_table_name = 'messages' then perform private.limit_rate('message', 30, '1 minute');
  else perform private.limit_rate('invite', 30, '1 hour'); end if;
  return new;
end $$;
create trigger throttle before insert on messages for each row execute function private.throttle();
create trigger throttle before insert on group_invitations for each row execute function private.throttle();

-- ---------- function privileges ----------
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.rank(text), private.my_rank(uuid), private.can(uuid, text), private.active(uuid, int) to authenticated;

-- ---------- realtime ----------
do $$ declare t text; begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['messages','reactions','notifications','polls','itinerary_items','availability','activity_logs'] loop
      execute format('alter publication supabase_realtime add table public.%I', t);
    end loop;
  end if;
end $$;
