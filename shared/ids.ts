// Cheap random ID generator that works in both Node and the renderer without
// pulling in `crypto` uneven types. Not cryptographic — used only for message
// and activity-node keys.

export function rid(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const time = Date.now().toString(36);
  return `${prefix}_${time}${rand}`;
}
