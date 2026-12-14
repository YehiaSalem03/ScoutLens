import Link from 'next/link';
import { MagnetToken } from '@/components/ui/MagnetToken';
import { strings } from '@/lib/strings';
import type { Suggestion } from './pairings';
import { MAGNET_TONES } from './tones';

const S = strings.compare.suggestions;

/**
 * Ready-made comparisons for an empty Compare screen: one tap loads a trio from the data. The
 * magnets use the same red, blue and yellow the comparison will use, so the pick previews the result.
 */
export function Suggestions({ suggestions }: { suggestions: readonly Suggestion[] }) {
  if (suggestions.length === 0) return null;
  return (
    <section aria-labelledby="compare-suggestions" className="space-y-3">
      <div>
        <h2 id="compare-suggestions" className="text-xl">
          {S.title}
        </h2>
        <p className="text-base text-chalk-2">{S.intro}</p>
      </div>
      <ul aria-label={S.label} className="grid gap-3 md:grid-cols-3">
        {suggestions.map((s) => (
          <li key={s.group}>
            <Link
              href={s.href}
              aria-label={S.open(s.players.map((p) => p.name))}
              data-testid="compare-suggestion"
              className="flex h-full flex-col gap-3 rounded-board border border-line bg-slate p-4 transition-colors duration-(--dur-1) hover:bg-slate-2"
            >
              <span className="text-lg font-semibold text-chalk">{S.groups[s.group]}</span>
              <span aria-hidden="true" className="flex flex-col gap-2">
                {s.players.map((p, i) => (
                  <span key={p.playerId} className="flex items-center gap-3 text-base text-chalk">
                    <MagnetToken name={p.name} tone={MAGNET_TONES[i] ?? 'neutral'} size="sm" />
                    <span className="min-w-0 break-words">{p.name}</span>
                  </span>
                ))}
              </span>
              <span aria-hidden="true" className="mt-auto pt-1 text-sm font-medium text-chalk-2">
                {s.players.length === 2 ? S.actionPair : S.action}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
