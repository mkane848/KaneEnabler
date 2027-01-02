import { normalizeName } from '../lib/parseList';

interface Use {
  name: string;
  lists: number;
  copies: number;
}
interface Archetype {
  id: string;
  name: string;
  lists: number;
  pokemon: Use[];
  trainers: Use[];
}
interface Sample {
  format: 'standard';
  from: string;
  to: string;
  events: number;
  lists: number;
  archetypes: Archetype[];
}

function positive(n: number) {
  return Number.isInteger(n) && n > 0;
}
function valid(a: Archetype) {
  return (
    typeof a.id === 'string' &&
    typeof a.name === 'string' &&
    positive(a.lists) &&
    a.lists >= 10 &&
    [a.pokemon, a.trainers].every(
      (cards) =>
        Array.isArray(cards) &&
        cards.length > 0 &&
        cards.every(
          (c) =>
            typeof c.name === 'string' &&
            positive(c.lists) &&
            c.lists <= a.lists &&
            positive(c.copies) &&
            c.copies <= 4,
        ),
    )
  );
}
export function parseSample(raw: unknown) {
  const s = raw as Sample;
  if (
    s?.format !== 'standard' ||
    !positive(s.events) ||
    !positive(s.lists) ||
    ![s.from, s.to].every((d) => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d)) ||
    s.from > s.to ||
    !Array.isArray(s.archetypes) ||
    !s.archetypes.every(valid) ||
    s.archetypes.reduce((sum, a) => sum + a.lists, 0) > s.lists
  )
    throw new Error('Invalid tournament sample');
  return s;
}

export function matchingDecks(sample: Sample, name: string) {
  const target = normalizeName(name);
  return sample.archetypes
    .flatMap((a) => {
      const attacker = a.pokemon.find((p) => normalizeName(p.name) === target);
      return attacker ? [{ ...a, appearances: attacker.lists }] : [];
    })
    .sort((a, b) => b.appearances - a.appearances || a.id.localeCompare(b.id));
}

export function topTrainers(a: Archetype) {
  return [...a.trainers]
    .sort((x, y) => y.lists - x.lists || x.name.localeCompare(y.name))
    .slice(0, 5);
}
