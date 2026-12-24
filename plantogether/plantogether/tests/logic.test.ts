import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchDays, rankDays, zonedToISO, type Slot, type Status } from '../lib/matching.ts';
import { countVotes, instantRunoff } from '../lib/tally.ts';
import { score } from '../lib/scoring.ts';
import { toICS } from '../lib/ics.ts';

const m = ['a', 'b', 'c', 'd', 'e', 'f'];
const mark = (day: string, n: number, status: Status = 'available'): Slot[] => m.slice(0, n).map(user_id => ({ user_id, day, status, starts_at: null, ends_at: null }));

test('the brief example: 6/6 beats 4/6 beats 3/6', () => {
  const r = rankDays(matchDays([...mark('2027-01-04', 3), ...mark('2027-01-02', 6), ...mark('2027-01-03', 4)], m, 'UTC'));
  assert.deepEqual(r.map(d => [d.day, d.available.length]), [['2027-01-02', 6], ['2027-01-03', 4], ['2027-01-04', 3]]);
  assert.equal(r[1].missing.length, 2);
  assert.equal(rankDays(r, 4).length, 2);
});

test('time zones: overlap is found across zones', () => {
  const slot = (user_id: string, from: string, to: string, tz: string): Slot => ({ user_id, day: '2027-01-02', status: 'available', starts_at: zonedToISO('2027-01-02', from, tz), ends_at: zonedToISO('2027-01-02', to, tz) });
  const [d] = matchDays([slot('a', '18:00', '21:00', 'Asia/Kolkata'), slot('b', '13:00', '15:00', 'Europe/London')], ['a', 'b'], 'Asia/Kolkata');
  assert.equal(d.window!.count, 2);
  assert.equal(new Date(d.window!.start).toISOString(), '2027-01-02T13:00:00.000Z');
  assert.equal(new Date(d.window!.end).toISOString(), '2027-01-02T15:00:00.000Z');
  assert.equal(zonedToISO('2027-07-01', '12:00', 'Europe/London'), '2027-07-01T11:00:00.000Z');
});

test('ties, abstentions and ranked runoff', () => {
  const b = (...choices: string[]) => ({ choices, voter: null });
  const t = countVotes(['x', 'y'], [b('x'), b('y'), b()]);
  assert.deepEqual([t.leaders.length, t.abstained, t.rows[0].percent], [2, 1, 50]);
  const r = instantRunoff(['x', 'y', 'z'], [b('x'), b('x'), b('y'), b('y'), b('z', 'y')]);
  assert.deepEqual([r.leaders, r.rounds], [['y'], 2]);
  assert.deepEqual(countVotes(['x'], []).leaders, []);
});

test('score explains itself and skips missing criteria', () => {
  const w = { availability: 30, budget: 30, preferences: 25, convenience: 15 };
  const s = score({ members: 4, available: 4, affordable: 2, budgetResponses: 4, interested: 0, tagMatch: null, travelHours: null, maxTravelHours: 0 }, w);
  assert.equal(s.total, 75);
  assert.equal(s.coverage, 60);
  assert.equal(score({ members: 4, available: null, affordable: null, budgetResponses: 0, interested: 0, tagMatch: null, travelHours: null, maxTravelHours: 0 }, w).total, null);
});

test('ics escapes text', () => assert.match(toICS([{ id: '1', title: 'Lunch, then; walk', day: '2027-01-02', time: '13:00:00' }]), /DTSTART:20270102T130000\r\nSUMMARY:Lunch\\, then\\; walk/));
