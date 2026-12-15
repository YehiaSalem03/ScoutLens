import Link from 'next/link';
import { AskAbout } from '@/components/ai/AskAbout';
import { TermInfo } from '@/components/ui/TermHint';
import { displayName } from '@/lib/format';
import type { TeamHeader } from '@/lib/api';
import { strings } from '@/lib/strings';

type Glance = TeamHeader['glance'];
type StandoutPlayer = Glance['top_scorer'];

function Standout({
  label,
  player,
  value,
  comp,
}: {
  label: string;
  player: StandoutPlayer;
  value: (n: number) => string;
  comp: string;
}) {
  return (
    <div className="space-y-1 py-3 sm:px-5 sm:first:pl-0">
      <dt className="text-base text-chalk-2">{label}</dt>
      <dd className="text-lg font-semibold leading-tight">
        {player ? (
          <Link
            href={`/players/${player.player_id}?comp=${encodeURIComponent(comp)}`}
            className="text-chalk underline-offset-2 hover:underline"
          >
            {displayName(player)}
          </Link>
        ) : (
          <span className="text-chalk-2">{strings.teams.glance.none}</span>
        )}
      </dd>
      {player && <dd className="num text-base text-chalk-2">{value(player.value)}</dd>}
    </div>
  );
}

/**
 * The season in brief, under the team's headline: the record, goals, the chances behind them and
 * the two players who stand out. Every figure is a season total from the team header, so it can
 * never disagree with the table; a club with no goals or assists says so instead of a blank.
 */
export function SeasonGlance({
  glance,
  comp,
  teamId,
}: {
  glance: Glance;
  comp: string;
  teamId: number;
}) {
  const G = strings.teams.glance;
  return (
    <section aria-labelledby="season-glance" data-testid="season-glance" className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h2 id="season-glance" className="text-lg">
          {G.title}
        </h2>
        <AskAbout
          cardId="season_glance"
          title={G.title}
          scope={{ view: 'team', id: teamId, comp }}
        />
      </div>
      <dl className="divide-y-2 divide-line border-y-2 border-line">
        <div className="grid grid-cols-3 divide-x-2 divide-line">
          <div className="space-y-1 py-3 pe-3">
            <dt className="text-base text-chalk-2">{G.record}</dt>
            <dd className="num text-2xl leading-none">
              {G.recordValue(glance.wins, glance.draws, glance.losses)}
            </dd>
            <dd className="text-sm text-chalk-2">{G.recordNote}</dd>
          </div>
          <div className="space-y-1 px-3 py-3">
            <dt className="text-base text-chalk-2">{G.goals}</dt>
            <dd className="num text-2xl leading-none">
              {glance.gf}-{glance.ga}
            </dd>
            <dd className="sr-only">{G.goalsValue(glance.gf, glance.ga)}</dd>
          </div>
          <div className="space-y-1 ps-3 py-3">
            <dt className="flex items-center text-base text-chalk-2">
              {G.chances}
              <TermInfo term="xg" />
            </dt>
            <dd className="num text-2xl leading-none">
              {glance.xg_for.toFixed(1)}-{glance.xg_against.toFixed(1)}
            </dd>
            <dd className="sr-only">{G.chancesValue(glance.xg_for, glance.xg_against)}</dd>
          </div>
        </div>
        <div className="grid sm:grid-cols-2 sm:divide-x-2 sm:divide-line">
          <Standout
            label={G.topScorer}
            player={glance.top_scorer}
            value={G.scorerValue}
            comp={comp}
          />
          <Standout
            label={G.topCreator}
            player={glance.top_creator}
            value={G.creatorValue}
            comp={comp}
          />
        </div>
      </dl>
    </section>
  );
}
