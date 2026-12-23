/**
 * What was known about each named player on the day: the place, the measures behind it, who looked
 * similar, and the way to the profile. Nothing after the freeze is in a card; the profile note
 * says that the profile is different.
 */
import Link from 'next/link';
import { buttonClass } from '@/components/ui/Button';
import { PercentileBar } from '@/components/ui/PercentileBar';
import type { CaseStudy, CaseStudyPlayer } from '@/lib/api';
import { positionLabel } from '@/lib/format';
import { caseStudyStrings } from '@/lib/strings-case-study';
import { profileHref } from './format';
import { landingOrder } from './story';

const C = caseStudyStrings.cards;

function PlayerCard({ player, study }: { player: CaseStudyPlayer; study: CaseStudy }) {
  const pick = study.picks_per_group;
  const id = `case-player-${player.player_id}`;
  return (
    <article
      aria-labelledby={id}
      className="flex h-full flex-col gap-3 rounded-board border-2 border-line bg-slate p-4 md:p-5"
    >
      <header>
        <h3 id={id} className="text-lg font-bold text-chalk">
          {player.player_name}
        </h3>
        <p className="text-sm text-chalk-2">
          {[positionLabel(player.position_group), player.team_name].filter(Boolean).join(', ')}
        </p>
      </header>
      <p className="text-base text-chalk">
        {C.rank(player.rank, player.pool_size, player.position_group)}{' '}
        {player.found ? C.listed(pick) : C.notListed(pick)}
      </p>
      {player.also_picked_by.length > 0 && (
        <p className="text-sm text-chalk-2">
          {C.also(player.also_picked_by.map((r) => caseStudyStrings.rulesInline[r]))}
        </p>
      )}
      {player.key_metrics.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-sm font-semibold text-chalk-2">
            {C.measures(player.position_group)}
          </h4>
          {player.key_metrics.map((m) => (
            <PercentileBar
              key={m.metric_id}
              label={m.label}
              percentile={m.percentile}
              tone="weak"
            />
          ))}
        </div>
      )}
      {player.similar.length > 0 && (
        <div>
          <h4 className="text-sm font-semibold text-chalk-2">{C.similar}</h4>
          <ol className="mt-1 text-sm text-chalk">
            {player.similar.slice(0, 5).map((s) => (
              <li key={s.player_id}>
                {s.player_name}
                {s.team_name && <span className="text-chalk-2">, {s.team_name}</span>}
              </li>
            ))}
          </ol>
        </div>
      )}
      <div className="mt-auto space-y-2 pt-1">
        <Link
          href={profileHref(player.player_id, study.comp_season)}
          className={buttonClass('secondary', 'md', 'min-h-11')}
        >
          {C.profile(player.player_name)}
        </Link>
        <p className="text-sm text-chalk-2">{C.fullSeason}</p>
      </div>
    </article>
  );
}

export function PlayerCards({ study }: { study: CaseStudy }) {
  return (
    <ol data-part="cards" aria-label={C.label} className="grid gap-4 lg:grid-cols-3">
      {landingOrder(study.players).map((player) => (
        <li key={player.player_id} data-part="card" data-player={player.key} className="min-w-0">
          <PlayerCard player={player} study={study} />
        </li>
      ))}
    </ol>
  );
}
