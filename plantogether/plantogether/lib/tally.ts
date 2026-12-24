export type Ballot = { choices: string[]; voter: string | null };
export type Row = { id: string; votes: number; percent: number };
export type Tally = { rows: Row[]; leaders: string[]; abstained: number; rounds: number };

/** Plain counts; percentages are of ballots that expressed a choice. */
export function countVotes(options: string[], ballots: Ballot[]): Tally {
  const cast = ballots.filter(b => b.choices.length);
  const rows = options.map(id => {
    const votes = cast.filter(b => b.choices.includes(id)).length;
    return { id, votes, percent: cast.length ? Math.round((votes / cast.length) * 100) : 0 };
  }).sort((a, b) => b.votes - a.votes);
  const top = rows[0]?.votes ?? 0;
  return { rows, leaders: top ? rows.filter(r => r.votes === top).map(r => r.id) : [], abstained: ballots.length - cast.length, rounds: 1 };
}

/** Instant-runoff: drop the weakest option(s) until one has a majority of live ballots, or all remaining tie. */
export function instantRunoff(options: string[], ballots: Ballot[]): Tally {
  let left = [...options];
  for (let rounds = 1; ; rounds++) {
    const top = ballots.map(b => ({ voter: b.voter, choices: b.choices.filter(c => left.includes(c)).slice(0, 1) }));
    const t = countVotes(left, top);
    const live = top.filter(b => b.choices.length).length;
    const low = t.rows.at(-1)?.votes ?? 0;
    const done = !live || t.rows[0].votes * 2 > live || t.rows.every(r => r.votes === low);
    if (done) return { ...t, abstained: ballots.filter(b => !b.choices.length).length, rounds };
    left = t.rows.filter(r => r.votes > low).map(r => r.id);
  }
}
