export type Status = 'available' | 'unavailable' | 'maybe' | 'flexible';
export type Slot = { user_id: string; day: string; status: Status; starts_at: string | null; ends_at: string | null };
export type DayMatch = {
  day: string; available: string[]; maybe: string[]; unavailable: string[]; missing: string[];
  total: number; window: { start: number; end: number; count: number } | null;
};

/** YYYY-MM-DD of an instant in a given IANA zone */
export const dayIn = (iso: string, tz: string) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date(iso));

/** Convert a wall-clock time in `tz` to an ISO instant (handles DST offsets). */
export function zonedToISO(day: string, time: string, tz: string): string {
  const want = Date.parse(`${day}T${time}:00Z`);
  const offset = (t: number) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      .formatToParts(new Date(t)).map(x => [x.type, x.value]));
    return Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`) - t;
  };
  return new Date(want - offset(want - offset(want))).toISOString();
}

/** Timed slots are placed on the viewer's calendar date; all-day marks keep their date. */
export function matchDays(slots: Slot[], members: string[], viewerTz: string): DayMatch[] {
  const days = new Map<string, Map<string, Slot>>();
  for (const s of slots) {
    if (!members.includes(s.user_id)) continue;
    const day = s.starts_at ? dayIn(s.starts_at, viewerTz) : s.day;
    if (!days.has(day)) days.set(day, new Map());
    days.get(day)!.set(s.user_id, s);
  }
  return [...days].map(([day, by]) => {
    const pick = (f: (s: Status) => boolean) => members.filter(m => by.has(m) && f(by.get(m)!.status));
    const available = pick(s => s === 'available' || s === 'flexible');
    return {
      day, available, maybe: pick(s => s === 'maybe'), unavailable: pick(s => s === 'unavailable'),
      missing: members.filter(m => !by.has(m)), total: members.length,
      window: bestWindow(available.map(m => by.get(m)!)),
    };
  }).sort((a, b) => a.day.localeCompare(b.day));
}

/** Longest stretch attended by the most people. All-day people count in every window. */
export function bestWindow(slots: Slot[]): DayMatch['window'] {
  const timed = slots.filter(s => s.starts_at);
  if (!timed.length) return null;
  const allDay = slots.length - timed.length;
  const edges = [...new Set(timed.flatMap(s => [Date.parse(s.starts_at!), Date.parse(s.ends_at!)]))].sort((a, b) => a - b);
  let best: DayMatch['window'] = null;
  for (let i = 0; i < edges.length - 1; i++) {
    const [start, end] = [edges[i], edges[i + 1]];
    const count = allDay + timed.filter(s => Date.parse(s.starts_at!) <= start && Date.parse(s.ends_at!) >= end).length;
    if (best && count === best.count && best.end === start) best.end = end;
    else if (!best || count > best.count || (count === best.count && end - start > best.end - best.start)) best = { start, end, count };
  }
  return best;
}

export const rankDays = (d: DayMatch[], min = 0) =>
  d.filter(x => x.available.length >= min)
    .sort((a, b) => b.available.length - a.available.length || b.maybe.length - a.maybe.length || a.day.localeCompare(b.day));
