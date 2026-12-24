// Fixture server for UI smoke tests only: canned replies, no rules, no persistence.
import http from 'node:http';
const U = '11111111-1111-4111-8111-111111111111', V = '22222222-2222-4222-8222-222222222222', G = '33333333-3333-4333-8333-333333333333', P = '44444444-4444-4444-8444-444444444444', O = '55555555-5555-4555-8555-555555555555';
const user = { id: U, aud: 'authenticated', role: 'authenticated', email: 'asha@test.dev', identities: [{ provider: 'email' }], app_metadata: {}, user_metadata: {} };
const prof = (name, username) => ({ name, username, avatar_url: null });
const group = { id: G, name: 'Goa crew', icon: '🏖️', description: 'Long weekend with everyone', category: 'trip', visibility: 'private', currency: 'INR', total_budget: 50000, archived: false, max_members: null, location: null, owner_id: U,
  permissions: { invite: 'admin', create_poll: 'member', edit_itinerary: 'member', view_results: 'member', finalise: 'owner', suggest: 'member', anonymous_allowed: true } };
const members = [{ user_id: U, role: 'owner', profiles: prof('Asha Rao', 'asha') }, { user_id: V, role: 'member', profiles: prof('Ben Thomas', null) }];
const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const poll = { id: P, group_id: G, question: 'Where should we go?', kind: 'ranked', anonymous: false, allow_change: true, live_results: true, allow_add: true, binding: false, deadline: new Date(Date.now() + 36e5).toISOString(), closed_at: null, created_by: U, groups: { name: group.name, group_members: members }, poll_options: [{ id: 'a', label: 'Goa', position: 1 }, { id: 'b', label: 'Coorg', position: 2 }] };
const opt = { id: O, plan_id: P, group_id: G, title: 'Coorg', description: 'Coffee hills', option_date: day(10), cost: 6000, travel_hours: 6, distance_km: 250, tags: ['hiking'], source: 'member', created_by: U, plans: { title: 'Winter trip', status: 'planning' } };
const item = { id: 'i1', itinerary_id: 't1', group_id: G, day: day(10), at_time: '08:00:00', title: 'Departure', location: 'Bus stand', cost: 500, assignee: V, link: 'https://example.com', description: 'Carry ID', ai_suggested: true };
const tables = {
  groups: [{ ...group, group_members: [{ count: 2 }] }], group_members: members, profiles: [{ id: U, ...prof('Asha Rao', 'asha'), profile_visibility: 'groups' }],
  profile_details: [{ user_id: U, bio: 'Planner', interests: ['Travel'] }], user_settings: [{ user_id: U, time_zone: 'Asia/Kolkata', currency: 'INR', onboarded: true, notify: {}, location: null, planning_style: null }],
  polls: [poll], votes: [], decisions: [{ id: 'd1', group_id: G, plan_id: P, option_id: O, plan_options: { title: 'Coorg', option_date: day(10) }, plans: { status: 'decided' } }],
  plans: [{ id: P, group_id: G, title: 'Winter trip', status: 'planning', weights: { availability: 30, budget: 30, preferences: 25, convenience: 15 }, created_by: U, groups: { name: group.name } }],
  plan_options: [opt], option_interest: [{ option_id: O, user_id: V, group_id: G }],
  availability: [{ user_id: U, day: day(10), status: 'available', starts_at: null, ends_at: null }, { user_id: V, day: day(10), status: 'maybe', starts_at: null, ends_at: null }],
  preferences: [{ user_id: V, data: { Activities: 'Hiking' }, tags: ['hiking'], shared: true }], budgets: [{ min_amount: 3000, preferred: 5000, max_amount: 8000 }],
  itineraries: [{ id: 't1', group_id: G, plan_id: P, title: 'Winter trip: Coorg' }], itinerary_items: [item],
  itinerary_history: [{ id: 1, action: 'insert', changed_by: U, changed_at: new Date().toISOString(), snapshot: item }],
  expenses: [{ id: 'e1', title: 'Bus', category: 'travel', estimated: 3000, actual: 2800, member_id: V }],
  messages: [{ id: 'm1', group_id: G, user_id: V, body: 'See https://example.com @asha', reply_to: null, poll_id: P, plan_id: null, created_at: new Date().toISOString() }],
  reactions: [{ message_id: 'm1', user_id: U, emoji: '👍' }], notifications: [{ id: 'n1', title: 'New poll', link: '/dashboard', read_at: null, created_at: new Date().toISOString() }],
  activity_logs: [{ id: 1, group_id: G, user_id: V, text: 'joined the group', created_at: new Date().toISOString(), groups: group, profiles: { name: 'Ben Thomas' } }],
  reminders: [{ id: 'r1', title: 'Book tickets', remind_on: day(2) }], saved_ideas: [{ idea: 'beach' }], group_invitations: [{ id: 'v1', token: 'abc', email: null, role: 'member', expires_at: new Date(Date.now() + 864e5).toISOString() }], join_requests: [],
};
const rpc = {
  my_invitations: [{ token: 'abc', name: 'Book club', icon: '📚', role: 'member' }], refresh_reminders: null,
  invite_preview: { group_id: G, name: group.name, icon: group.icon, description: group.description, role: 'member', requires_approval: false, members: 2 },
  poll_results: { open: true, visible: true, eligible: 2, voted: 1, ballots: [{ choices: ['b', 'a'], voter: 'Ben Thomas' }] },
  budget_summary: { count: 3, ready: true, average: 5000, lowest_max: 7000, highest_max: 9000, highest_min: 4000, affordable: [3] },
  tag_summary: { responses: 2, tags: { hiking: 2 } },
};
http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const send = (body, extra = {}) => { res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'content-range', ...extra }); res.end(body === undefined ? '' : JSON.stringify(body)); };
  if (req.method === 'OPTIONS') return send(undefined);
  if (url.pathname === '/auth/v1/user') return send(user);
  if (url.pathname.startsWith('/rest/v1/rpc/')) return send(rpc[url.pathname.split('/').pop()] ?? null);
  const rows = tables[url.pathname.split('/').pop()];
  if (!rows) { console.log('UNKNOWN', req.method, url.pathname); return send([]); }
  const single = (req.headers.accept || '').includes('pgrst.object');
  send(req.method === 'HEAD' ? undefined : single ? rows[0] ?? null : rows, { 'content-range': `0-0/${rows.length}` });
}).listen(54999);
