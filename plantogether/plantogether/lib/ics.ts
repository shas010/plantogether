export type Event = { id: string; title: string; day: string; time?: string | null; location?: string | null };
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
/** Times are written as floating local times, matching how itinerary times are entered. */
export function toICS(events: Event[]): string {
  const stamp = new Date().toISOString().replace(/[-:]|\.\d{3}/g, '');
  const body = events.flatMap(e => {
    const d = e.day.replace(/-/g, '');
    return ['BEGIN:VEVENT', `UID:${e.id}@plantogether`, `DTSTAMP:${stamp}`,
      e.time ? `DTSTART:${d}T${e.time.replace(/:/g, '').slice(0, 4)}00` : `DTSTART;VALUE=DATE:${d}`,
      `SUMMARY:${esc(e.title)}`, ...(e.location ? [`LOCATION:${esc(e.location)}`] : []), 'END:VEVENT'];
  });
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//PlanTogether//EN', ...body, 'END:VCALENDAR', ''].join('\r\n');
}
