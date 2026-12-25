import { ROLE_LABELS } from './agentPresentation';

const ROLES = Object.keys(ROLE_LABELS);
const COUNT = 8;

export interface Face {
  shape: number;
  hue: number;
}
type Faced = { id: string; role?: string | null };

function hash(text: string): number {
  let value = 0;
  for (const char of text) value = (value * 31 + char.charCodeAt(0)) >>> 0;
  return value;
}

/** The look a job gives an agent, so the same agent looks the same on every computer. */
function lookOf({ id, role }: Faced): Face {
  const known = ROLES.indexOf((role || '').toUpperCase());
  const index = known >= 0 ? known : hash(id);
  // Each run of eight roles takes the hues in order, paired with other shapes than the run before.
  return { hue: index % COUNT, shape: (index * 3 + Math.floor(index / COUNT)) % COUNT };
}

/** One team's looks: no hue or shape comes back before all eight are used. */
export function facesOf(agents: Faced[]): Map<string, Face> {
  const faces = new Map<string, Face>();
  const free = { hue: new Set<number>(), shape: new Set<number>() };
  const take = (kind: 'hue' | 'shape', wanted: number): number => {
    if (!free[kind].size) for (let i = 0; i < COUNT; i += 1) free[kind].add(i);
    let value = wanted;
    while (!free[kind].has(value)) value = (value + 1) % COUNT;
    free[kind].delete(value);
    return value;
  };
  // By id, so a new order of the list changes nobody.
  for (const agent of [...agents].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const look = lookOf(agent);
    faces.set(agent.id, { hue: take('hue', look.hue), shape: take('shape', look.shape) });
  }
  return faces;
}

let team = new Map<string, Face>();
/** Called with the company's agents as they load. */
export const setTeam = (agents: Faced[]): void => void (team = facesOf(agents));
export const faceOf = (agent: Faced): Face => team.get(agent.id) ?? lookOf(agent);
