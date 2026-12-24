-- ---------- helpers (private schema is not exposed by the API) ----------
create function private.rank(r text) returns int language sql immutable as
$$ select case r when 'owner' then 3 when 'admin' then 2 when 'member' then 1 when 'viewer' then 0 else -1 end $$;

create function private.my_rank(g uuid) returns int language sql stable security definer set search_path = public as
$$ select coalesce((select private.rank(role) from group_members where group_id = g and user_id = auth.uid()), -1) $$;

-- may the current user perform a configurable action? archived groups are read-only.
create function private.can(g uuid, action text) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from groups where id = g
     and (action = 'view_results' or not archived)
     and private.my_rank(g) >= greatest(1, private.rank(coalesce(permissions->>action, 'member')))) $$;

create function private.active(g uuid, min_rank int) returns boolean language sql stable security definer set search_path = public as
$$ select private.my_rank(g) >= min_rank and not (select archived from groups where id = g) $$;

create function private.limit_rate(a text, max_n int, per interval) returns void language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext(auth.uid()::text || a));
  delete from rate_events where user_id = auth.uid() and action = a and at < now() - per;
  if (select count(*) from rate_events where user_id = auth.uid() and action = a) >= max_n then
    raise exception 'Too many requests. Please wait a little and try again.';
  end if;
  insert into rate_events (user_id, action) values (auth.uid(), a);
end $$;

create function private.notify(u uuid, g uuid, k text, t text, l text, d text) returns void language sql security definer set search_path = public as
$$ insert into notifications (user_id, group_id, kind, title, link, dedupe)
   select u, g, k, t, l, d
   where coalesce((select (notify->>k)::boolean from user_settings where user_id = u), true)
   on conflict (user_id, dedupe) do nothing $$;

create function private.notify_group(g uuid, k text, t text, l text, d text) returns void language sql security definer set search_path = public as
$$ select private.notify(user_id, g, k, t, l, d) from group_members
   where group_id = g and user_id is distinct from auth.uid() $$;

-- ---------- new users ----------
create function private.new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, name) values (new.id,
    left(coalesce(nullif(new.raw_user_meta_data->>'name', ''), nullif(new.raw_user_meta_data->>'full_name', ''), split_part(new.email, '@', 1), 'New planner'), 80));
  insert into profile_details (user_id) values (new.id);
  insert into user_settings (user_id) values (new.id);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function private.new_user();

-- ---------- RLS ----------
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;
revoke all on all tables in schema public from anon;

create policy read on profiles for select to authenticated using (
  id = auth.uid() or exists (
    select 1 from group_members m where m.user_id = profiles.id and private.my_rank(m.group_id) >= 0)
  or exists (select 1 from join_requests j where j.user_id = profiles.id and private.my_rank(j.group_id) >= 2));
create policy upd on profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy read on profile_details for select to authenticated using (user_id = auth.uid() or exists (
  select 1 from profiles p join group_members m on m.user_id = p.id
  where p.id = profile_details.user_id and p.profile_visibility = 'groups' and private.my_rank(m.group_id) >= 0));
create policy upd on profile_details for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy own on user_settings for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy read on groups for select to authenticated using (private.my_rank(id) >= 0);
create policy upd on groups for update to authenticated using (private.my_rank(id) >= 2) with check (private.my_rank(id) >= 2);
create policy del on groups for delete to authenticated using (private.my_rank(id) = 3);

create function private.guard_group() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.owner_id <> old.owner_id and coalesce(current_setting('app.transfer', true), '') <> 'on' then
    raise exception 'Use ownership transfer';
  end if;
  if (new.permissions is distinct from old.permissions or new.archived <> old.archived) and private.my_rank(old.id) < 3 then
    raise exception 'Only the owner can change permissions or archive the group';
  end if;
  return new;
end $$;
create trigger guard before update on groups for each row execute function private.guard_group();

create policy read on group_members for select to authenticated using (private.my_rank(group_id) >= 0);
-- no insert/update/delete policies: membership changes only through functions

create policy read on group_invitations for select to authenticated using (private.can(group_id, 'invite'));
create policy ins on group_invitations for insert to authenticated with check (
  private.can(group_id, 'invite') and created_by = auth.uid()
  and private.rank(role) <= least(private.my_rank(group_id), case when private.my_rank(group_id) = 3 then 2 else 1 end)
  and expires_at <= now() + interval '31 days');
revoke update on group_invitations from authenticated;
grant update (revoked) on group_invitations to authenticated;
create policy upd on group_invitations for update to authenticated using (private.can(group_id, 'invite')) with check (private.can(group_id, 'invite'));

create policy read on join_requests for select to authenticated using (user_id = auth.uid() or private.my_rank(group_id) >= 2);

-- plans and options: viewers only see plans that have been decided
create policy read on plans for select to authenticated using (private.my_rank(group_id) >= 1 or (private.my_rank(group_id) = 0 and status <> 'planning'));
create policy ins on plans for insert to authenticated with check (private.can(group_id, 'suggest') and created_by = auth.uid() and status = 'planning');
revoke update on plans from authenticated;
grant update (title, weights) on plans to authenticated;
create policy upd on plans for update to authenticated using (private.active(group_id, 2) or (created_by = auth.uid() and private.active(group_id, 1)))
  with check (private.active(group_id, 1));
create policy del on plans for delete to authenticated using (private.active(group_id, 2));

create policy read on plan_options for select to authenticated using (private.my_rank(group_id) >= 1
  or exists (select 1 from decisions d where d.option_id = plan_options.id and private.my_rank(d.group_id) = 0));
create policy ins on plan_options for insert to authenticated with check (private.can(group_id, 'suggest') and created_by = auth.uid());
create policy del on plan_options for delete to authenticated using (
  (private.active(group_id, 2) or (created_by = auth.uid() and private.active(group_id, 1)))
  and not exists (select 1 from decisions d where d.option_id = plan_options.id));

create policy read on option_interest for select to authenticated using (private.my_rank(group_id) >= 1);
create policy ins on option_interest for insert to authenticated with check (user_id = auth.uid() and private.active(group_id, 1));
create policy del on option_interest for delete to authenticated using (user_id = auth.uid() and private.active(group_id, 1));

create policy read on availability for select to authenticated using (private.my_rank(group_id) >= 1);
create policy own_i on availability for insert to authenticated with check (user_id = auth.uid() and private.active(group_id, 1));
create policy own_u on availability for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and private.active(group_id, 1));
create policy own_d on availability for delete to authenticated using (user_id = auth.uid() and private.active(group_id, 1));

-- preferences are private unless the member chooses to share; budgets are always private
create policy read on preferences for select to authenticated using (user_id = auth.uid() or (shared and private.my_rank(group_id) >= 1));
create policy own_i on preferences for insert to authenticated with check (user_id = auth.uid() and private.active(group_id, 1));
create policy own_u on preferences for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and private.active(group_id, 1));
create policy read on budgets for select to authenticated using (user_id = auth.uid());
create policy own_i on budgets for insert to authenticated with check (user_id = auth.uid() and private.active(group_id, 1));
create policy own_u on budgets for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and private.active(group_id, 1));
create policy own_d on budgets for delete to authenticated using (user_id = auth.uid());

create policy read on polls for select to authenticated using (private.my_rank(group_id) >= 1);
revoke insert, update on polls from authenticated;  -- created through create_poll()
grant update (closed_at) on polls to authenticated;
create policy upd on polls for update to authenticated using (private.active(group_id, 2) or (created_by = auth.uid() and private.active(group_id, 1)))
  with check (private.active(group_id, 1));
create policy del on polls for delete to authenticated using (private.active(group_id, 2));
create function private.guard_poll() returns trigger language plpgsql as $$
begin
  if old.closed_at is not null and new.closed_at is distinct from old.closed_at then raise exception 'A closed poll cannot be reopened'; end if;
  return new;
end $$;
create trigger guard before update on polls for each row execute function private.guard_poll();

create policy read on poll_options for select to authenticated using (private.my_rank(group_id) >= 1);
create policy ins on poll_options for insert to authenticated with check (private.active(group_id, 1) and exists (
  select 1 from polls p where p.id = poll_id and p.allow_add and p.kind <> 'yesno' and p.closed_at is null and (p.deadline is null or p.deadline > now())));

create policy read on votes for select to authenticated using (user_id = auth.uid());
-- votes are written only through cast_vote()

create policy read on decisions for select to authenticated using (private.my_rank(group_id) >= 0);
create policy read on itineraries for select to authenticated using (private.my_rank(group_id) >= 0);
create policy read on itinerary_items for select to authenticated using (private.my_rank(group_id) >= 0);
create policy ins on itinerary_items for insert to authenticated with check (private.can(group_id, 'edit_itinerary'));
create policy upd on itinerary_items for update to authenticated using (private.can(group_id, 'edit_itinerary')) with check (private.can(group_id, 'edit_itinerary'));
create policy del on itinerary_items for delete to authenticated using (private.can(group_id, 'edit_itinerary'));
create policy read on itinerary_history for select to authenticated using (private.my_rank(group_id) >= 1);

create policy read on expenses for select to authenticated using (private.my_rank(group_id) >= 1);
create policy ins on expenses for insert to authenticated with check (private.active(group_id, 1));
create policy upd on expenses for update to authenticated using (private.active(group_id, 1)) with check (private.active(group_id, 1));
create policy del on expenses for delete to authenticated using (private.active(group_id, 1));

create policy read on messages for select to authenticated using (private.my_rank(group_id) >= 1);
create policy ins on messages for insert to authenticated with check (user_id = auth.uid() and private.active(group_id, 1));
create policy del on messages for delete to authenticated using (user_id = auth.uid() or private.my_rank(group_id) >= 2);
create policy read on reactions for select to authenticated using (private.my_rank(group_id) >= 1);
create policy ins on reactions for insert to authenticated with check (user_id = auth.uid() and private.active(group_id, 1));
create policy del on reactions for delete to authenticated using (user_id = auth.uid());

create policy read on notifications for select to authenticated using (user_id = auth.uid());
revoke update on notifications from authenticated;
grant update (read_at) on notifications to authenticated;
create policy upd on notifications for update to authenticated using (user_id = auth.uid());
create policy del on notifications for delete to authenticated using (user_id = auth.uid());

create policy read on activity_logs for select to authenticated using (private.my_rank(group_id) >= 1);
create policy own on reminders for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy own on saved_ideas for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

grant usage on schema private to authenticated;
revoke execute on all functions in schema private from public;
grant execute on function private.rank(text), private.my_rank(uuid), private.can(uuid, text), private.active(uuid, int) to authenticated;
