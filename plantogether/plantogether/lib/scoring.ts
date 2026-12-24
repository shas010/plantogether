export type Weights = { availability: number; budget: number; preferences: number; convenience: number };
export type Facts = {
  members: number;
  available: number | null;   // members marked available on the option's date
  affordable: number | null;  // members whose maximum covers the cost
  budgetResponses: number;
  interested: number;
  tagMatch: number | null;    // 0..1 share of respondents whose shared tags match
  travelHours: number | null;
  maxTravelHours: number;
};
export type Score = { total: number | null; coverage: number; parts: { key: keyof Weights; value: number | null; why: string }[] };

/** An estimate from what members entered. Criteria with no data are left out and the other weights re-scaled. */
export function score(f: Facts, w: Weights): Score {
  const interest = f.members ? f.interested / f.members : 0;
  const prefs = f.tagMatch == null ? (f.interested ? interest : null) : f.interested ? (f.tagMatch + interest) / 2 : f.tagMatch;
  const parts: Score['parts'] = [
    { key: 'availability', value: f.available == null ? null : f.available / f.members,
      why: f.available == null ? 'No date set, or nobody has marked that day' : `${f.available} of ${f.members} members are available that day` },
    { key: 'budget', value: f.affordable == null ? null : f.affordable / f.budgetResponses,
      why: f.affordable == null ? 'Needs a cost and at least 3 private budgets' : `Within the maximum of ${f.affordable} of ${f.budgetResponses} who shared a budget` },
    { key: 'preferences', value: prefs,
      why: prefs == null ? 'No interest or matching preferences yet' : `${f.interested} of ${f.members} interested${f.tagMatch == null ? '' : `, ${Math.round(f.tagMatch * 100)}% preference tag match`}` },
    { key: 'convenience', value: f.travelHours == null ? null : f.maxTravelHours ? 1 - 0.8 * (f.travelHours / f.maxTravelHours) : 1,
      why: f.travelHours == null ? 'Travel time not entered' : `${f.travelHours} h travel; longest option is ${f.maxTravelHours} h` },
  ];
  const sum = parts.reduce((s, p) => s + w[p.key], 0);
  const used = parts.filter(p => p.value != null).reduce((s, p) => s + w[p.key], 0);
  return {
    total: used ? Math.round(parts.reduce((s, p) => s + (p.value ?? 0) * w[p.key], 0) / used * 100) : null,
    coverage: sum ? Math.round((used / sum) * 100) : 0,
    parts,
  };
}
