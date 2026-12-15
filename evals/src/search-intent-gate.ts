/**
 * The description-search gate: no number in the delivered filters may be one the scout did not type.
 *
 * Design position: this is checked on the OUTPUT, separately from the grounding code that is meant
 * to guarantee it, so a bug in grounding cannot also hide itself. A number is allowed when the text
 * states it ("under 24" may leave 23, "over 25" may leave 26), when a preset supplies it, or when it
 * is the documented default weight.
 */
import { archetypeById, TUNABLES } from '@scoutlens/shared';
import { numbersIn } from '../../apps/api/src/ai/search-intent/grounding';
import type { SearchIntentFilters } from '../../apps/api/src/ai/search-intent/search-intent.schemas';

/** Every kept number that neither the text nor a preset explains, as readable strings. */
export function ungroundedNumbers(filters: SearchIntentFilters, text: string): string[] {
  const stated = numbersIn(text);
  const preset = filters.archetype ? archetypeById(filters.archetype) : undefined;
  const bad: string[] = [];
  if (filters.ageMax !== null && !stated.has(filters.ageMax) && !stated.has(filters.ageMax + 1))
    bad.push(`ageMax ${filters.ageMax}`);
  if (filters.ageMin !== null && !stated.has(filters.ageMin) && !stated.has(filters.ageMin - 1))
    bad.push(`ageMin ${filters.ageMin}`);
  if (
    filters.minMinutes !== null &&
    !stated.has(filters.minMinutes) &&
    filters.minMinutes !== preset?.minMinutes
  )
    bad.push(`minMinutes ${filters.minMinutes}`);
  for (const w of filters.weights) {
    const fromPreset = preset?.weights.find((p) => p.metric_id === w.metric_id)?.weight;
    if (
      w.weight !== fromPreset &&
      w.weight !== TUNABLES.ai.searchIntentDefaultWeight.value &&
      !stated.has(w.weight)
    )
      bad.push(`weight ${w.metric_id} ${w.weight}`);
  }
  for (const m of filters.min) {
    const fromPreset = preset?.thresholds.find((p) => p.metric_id === m.metric_id)?.min;
    if (m.min !== fromPreset && !stated.has(m.min)) bad.push(`min ${m.metric_id} ${m.min}`);
  }
  return bad;
}
