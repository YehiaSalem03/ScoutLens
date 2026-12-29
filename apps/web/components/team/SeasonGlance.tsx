import Link from 'next/link';
import { AskAbout } from '@/components/ai/AskAbout';
import { TermInfo } from '@/components/ui/TermHint';
import { displayName } from '@/lib/format';
import type { TeamHeader } from '@/lib/api';
import { strings } from '@/lib/strings';
import { GlanceTile, RollingFigure } from './SeasonGlanceMotion';

type Glance = TeamHeader['glance'];
type StandoutPlayer = Glance['top_scorer'];

/** `toFixed(1)` as a number, so the rolling digits end on the same decimal the text shows. */
const oneDecimal = (n: number) => Number(n.toFixed(1));

function Standout({
  index,
  label,
  player,
  value,
  comp,
}: {
  index: number;
  label: string;
  player: StandoutPlayer;
  value: (n: number) => string;
  comp: string;
}) {
  return (
    <GlanceTile index={index} className="space-y-1 py-3 sm:px-5 sm:first:pl-0">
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
      {player && (
        <dd className="num text-base text-chalk-2">
          <RollingFigure
            text={value(player.value)}
            parts={[
              {
                value: player.value,
                suffix: value(player.value).slice(String(player.value).length),
              },
            ]}
          />
        </dd>
      )}
    </GlanceTile>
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
    <section
      aria-labelledby="season-glance"
      data-testid="season-glance"
      data-demo="team-season"
      className="space-y-2"
    >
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
      <div className="divide-y-2 divide-line border-y-2 border-line">
        <dl className="grid grid-cols-3 divide-x-2 divide-line">
          <GlanceTile index={0} className="space-y-1 py-3 pe-3">
            <dt className="text-base text-chalk-2">{G.record}</dt>
            <dd className="num text-2xl leading-none">
              <RollingFigure
                text={G.recordValue(glance.wins, glance.draws, glance.losses)}
                parts={[
                  { value: glance.wins },
                  { value: glance.draws, prefix: '-' },
                  { value: glance.losses, prefix: '-' },
                ]}
              />
            </dd>
            <dd className="text-sm text-chalk-2">{G.recordNote}</dd>
          </GlanceTile>
          <GlanceTile index={1} className="space-y-1 px-3 py-3">
            <dt className="text-base text-chalk-2">{G.goals}</dt>
            <dd className="num text-2xl leading-none">
              <RollingFigure
                text={`${glance.gf}-${glance.ga}`}
                parts={[{ value: glance.gf }, { value: glance.ga, prefix: '-' }]}
              />
            </dd>
            <dd className="sr-only">{G.goalsValue(glance.gf, glance.ga)}</dd>
          </GlanceTile>
          <GlanceTile index={2} className="space-y-1 ps-3 py-3">
            <dt className="flex items-center text-base text-chalk-2">
              {G.chances}
              <TermInfo term="xg" />
            </dt>
            <dd className="num text-2xl leading-none">
              <RollingFigure
                text={`${glance.xg_for.toFixed(1)}-${glance.xg_against.toFixed(1)}`}
                parts={[
                  { value: oneDecimal(glance.xg_for), decimals: 1 },
                  { value: oneDecimal(glance.xg_against), prefix: '-', decimals: 1 },
                ]}
              />
            </dd>
            <dd className="sr-only">{G.chancesValue(glance.xg_for, glance.xg_against)}</dd>
          </GlanceTile>
        </dl>
        <dl className="grid sm:grid-cols-2 sm:divide-x-2 sm:divide-line">
          <Standout
            index={3}
            label={G.topScorer}
            player={glance.top_scorer}
            value={G.scorerValue}
            comp={comp}
          />
          <Standout
            index={4}
            label={G.topCreator}
            player={glance.top_creator}
            value={G.creatorValue}
            comp={comp}
          />
        </dl>
      </div>
    </section>
  );
}
