\set ON_ERROR_STOP on
create function public.as_user(u text) returns void language sql security definer as
$$ select set_config('request.jwt.claims', json_build_object('sub', id, 'email', email)::text, false) from auth.users where email = u || '@t.test' $$;
create function public.ok(cond boolean, label text) returns text language plpgsql as
$$ begin if cond is not true then raise exception 'FAIL: %', label; end if; return 'ok - ' || label; end $$;
create function public.denied(q text, label text) returns text language plpgsql as $$
declare n int;
begin
  begin execute q; get diagnostics n = row_count; exception when others then return 'ok - ' || label; end;
  if n = 0 then return 'ok - ' || label; end if;
  raise exception 'FAIL (was allowed): %', label;
end $$;
grant execute on function public.as_user(text), public.ok(boolean,text), public.denied(text,text) to authenticated;
insert into auth.users (email) select x || '@t.test' from unnest(array['alex','sara','john','vik','eve']) x;
create table ids (k text primary key, v text); grant all on ids to authenticated;
create table auth_ids as select id, email from auth.users; grant select on auth_ids to authenticated;
\pset tuples_only on
set role authenticated;

select as_user('alex');
insert into ids select 'g', create_group('{"name":"Goa crew","category":"trip"}');
insert into group_invitations (group_id) select v::uuid from ids where k='g';
insert into ids select 't', token from group_invitations;
insert into group_invitations (group_id, role) select v::uuid, 'viewer' from ids where k='g';
insert into ids select 'vt', token from group_invitations where role='viewer';

select as_user('eve');
select ok((select count(*) from groups) = 0, 'outsider sees no groups');
select denied(format('insert into group_members values (%L, auth.uid(), ''owner'')', v), 'outsider cannot add self') from ids where k='g';
select denied(format('insert into messages (group_id, body) values (%L, ''hi'')', v), 'outsider cannot post') from ids where k='g';
select denied('select private.notify(auth.uid(), null, ''x'', ''x'', ''x'', ''x'')', 'internal helpers not callable');

select as_user('sara'); select accept_invite(v) from ids where k='t';
select as_user('john'); select accept_invite(v) from ids where k='t';
select as_user('vik');  select accept_invite(v) from ids where k='vt';
select denied(format('insert into messages (group_id, body) values (%L, ''hi'')', v), 'viewer cannot post') from ids where k='g';
select denied(format('select create_poll(%L, ''{"question":"Where?","kind":"single"}'', array[''A'',''B''])', v), 'viewer cannot create poll') from ids where k='g';

select as_user('sara');
select denied(format('update groups set name = ''Hacked'' where id = %L', v), 'member cannot edit group') from ids where k='g';
select denied('update group_members set role = ''owner'' where user_id = auth.uid()', 'member cannot self-promote');
select denied(format('insert into group_invitations (group_id) values (%L)', v), 'member cannot invite by default') from ids where k='g';
insert into availability (group_id, day, status) select v::uuid, current_date + 5, 'available' from ids where k='g';
insert into budgets (group_id, min_amount, preferred, max_amount) select v::uuid, 100, 200, 300 from ids where k='g';
insert into preferences (group_id, tags) select v::uuid, array['beach','secretspot'] from ids where k='g';
update profile_details set bio = 'hello' where user_id = auth.uid();
select as_user('john');
select ok(exists (select 1 from profile_details where bio = 'hello'), 'group mates see a visible bio');
select as_user('sara'); update profiles set profile_visibility = 'private' where id = auth.uid();
select as_user('john');
select ok(not exists (select 1 from profile_details where bio = 'hello'), 'private bio is hidden by the database');
insert into budgets (group_id, min_amount, preferred, max_amount) select v::uuid, 200, 400, 900 from ids where k='g';
insert into preferences (group_id, tags) select v::uuid, array['beach'] from ids where k='g';
select ok((select count(*) from budgets) = 1, 'member reads only own budget');
select ok((select count(*) from preferences where user_id <> auth.uid()) = 0, 'unshared preferences stay private');
select ok((budget_summary(v::uuid)->>'ready')::boolean = false, 'budget totals hidden under 3 responses') from ids where k='g';
select as_user('alex');
insert into budgets (group_id, min_amount, preferred, max_amount) select v::uuid, 150, 300, 500 from ids where k='g';
select ok(budget_summary(v::uuid, array[250,450,1000])->'affordable' = '[3,2,0]', 'affordability counts are exact') from ids where k='g';
select ok(budget_summary(v::uuid)->>'average' = '300', 'average of preferred spend') from ids where k='g';
select ok(tag_summary(v::uuid)->'tags' = '{"beach":2}', 'single-person tag not revealed') from ids where k='g';

insert into ids select 'p', create_poll(v::uuid, '{"question":"Where?","kind":"single","anonymous":true,"live_results":false,"allow_change":false}', array['Goa','Coorg','Goa']) from ids where k='g';
select ok((select count(*) from poll_options) = 2, 'duplicate options removed');
select cast_vote(v::uuid, array[(select id from poll_options where label='Goa')]) from ids where k='p';
select denied(format('select cast_vote(%L, ''{}'')', v), 'vote cannot be changed when disabled') from ids where k='p';
select denied(format('insert into votes values (%L, auth.uid(), ''{}'')', v), 'votes cannot be written directly') from ids where k='p';
select denied(format('update polls set anonymous = false where id = %L', v), 'anonymity cannot be switched off') from ids where k='p';
select ok(poll_results(v::uuid)->'ballots' = '[]', 'results hidden while open') from ids where k='p';
select as_user('sara');
select cast_vote(v::uuid, array[(select id from poll_options where label='Coorg')]) from ids where k='p';
select ok((select count(*) from votes) = 1, 'member sees only own vote');
select as_user('alex');
update polls set closed_at = now();
select ok(jsonb_array_length(poll_results(v::uuid)->'ballots') = 2, 'results shown after close') from ids where k='p';
select ok(poll_results(v::uuid)->'ballots'->0->>'voter' is null, 'anonymous ballots carry no names') from ids where k='p';
select ok((select jsonb_agg(b order by b->>'choices') from jsonb_array_elements(poll_results(v::uuid)->'ballots') b) = poll_results(v::uuid)->'ballots',
  'anonymous ballot order depends only on the choices, not on who voted') from ids where k='p';
select denied('update polls set closed_at = null', 'closed poll cannot reopen');

insert into ids select 'pl', gen_random_uuid();
insert into plans (id, group_id, title) select (select v::uuid from ids where k='pl'), v::uuid, 'Winter trip' from ids where k='g';
insert into plan_options (plan_id, group_id, title, option_date, cost) select (select v::uuid from ids where k='pl'), v::uuid, 'Goa', current_date + 1, 450 from ids where k='g';
select as_user('vik');
select ok((select count(*) from plans) = 0, 'viewer cannot see undecided plans');
select as_user('sara');
select denied(format('select finalise_decision(%L)', id), 'member cannot finalise by default') from plan_options;
select as_user('alex');
select ok(finalise_decision(id) is not null, 'owner finalises') from plan_options;
insert into itinerary_items (itinerary_id, group_id, title) select id, group_id, 'Departure' from itineraries;
select ok((select count(*) from itinerary_history) = 1, 'history recorded');
select denied(format('update itinerary_items set assignee = %L', (select id from auth_ids where email = 'eve@t.test')), 'cannot assign a task to an outsider');
select denied(format('insert into expenses (group_id, title, category, member_id) values (%L, ''x'', ''food'', %L)', v, (select id from auth_ids where email = 'eve@t.test')), 'cannot assign an expense to an outsider') from ids where k='g';
select as_user('vik');
select ok((select count(*) from itinerary_items) = 1 and (select count(*) from plan_options) = 1, 'viewer sees the approved plan');
select denied('update itinerary_items set title = ''x''', 'viewer cannot edit itinerary');
select as_user('sara');
select ok(exists (select 1 from notifications where kind = 'decision'), 'decision notification delivered');
select refresh_reminders(); select refresh_reminders();
select ok((select count(*) from notifications where kind = 'event') = 1, 'reminders are not duplicated');
insert into reminders (title, remind_on) values ('Book tickets', current_date - 1), ('Later', current_date + 30);
select refresh_reminders(); select refresh_reminders();
select ok((select count(*) from notifications where title like 'Reminder:%') = 1, 'only a due personal reminder notifies, once');

select as_user('john');
update itinerary_items set assignee = auth.uid();
select delete_account();
select as_user('sara');
select ok((select count(*) from itinerary_items where assignee is null) = 1, 'assigned member can delete their account');
select as_user('alex');
select denied('select delete_account()', 'owner must transfer before deleting account');
select denied(format('select remove_member(%L, auth.uid())', v), 'owner cannot leave') from ids where k='g';
select transfer_ownership((select v::uuid from ids where k='g'), id) from profiles where name = 'sara';
select ok((select role from group_members where user_id = auth.uid()) = 'admin', 'ownership transferred');
select remove_member((select v::uuid from ids where k='g'), auth.uid());
select ok((select count(*) from groups) = 0 and (select count(*) from messages) = 0, 'leaving removes access');
select delete_account();
select as_user('sara');
update group_invitations set revoked = true;
select as_user('eve');
select denied(format('select accept_invite(%L)', v), 'revoked link rejected') from ids where k='t';
select as_user('sara');
delete from groups;
select ok((select count(*) from groups) = 0, 'owner deletes group cleanly');
