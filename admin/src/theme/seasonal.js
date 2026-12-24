/**
 * Which seasonal effect plays now. The server sends exact start and end
 * moments (midnights in India), so this only compares times. The same file in
 * admin/src/theme and client/src/theme.
 */
export const EFFECTS = ['snow', 'fireworks', 'pongal', 'tricolour', 'moon', 'diya'];
export const INTENSITIES = ['low', 'medium', 'high'];

// Only complete, known entries; anything else is dropped.
export function cleanEffects(raw) {
  return (Array.isArray(raw) ? raw : [])
    .filter((e) => e && EFFECTS.includes(e.effect) && INTENSITIES.includes(e.intensity) && Date.parse(e.starts_at) < Date.parse(e.ends_at))
    .map(({ effect, intensity, starts_at, ends_at }) => ({ effect, intensity, starts_at, ends_at }));
}

export const effectAt = (effects, now) => effects.find((e) => Date.parse(e.starts_at) <= now && now < Date.parse(e.ends_at)) || null;

// Milliseconds until an effect starts or stops; null when nothing is ahead.
export function untilNextChange(effects, now) {
  const ahead = effects.flatMap((e) => [Date.parse(e.starts_at), Date.parse(e.ends_at)]).filter((at) => at > now);
  return ahead.length ? Math.min(...ahead) - now : null;
}
