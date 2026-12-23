/**
 * Home's link preview: the league headline beside the top scorer's own shots on the night pitch,
 * inside the shared frame.
 *
 * Design position: every figure is read at request time and shaped by the helpers Home itself uses
 * (`leagueStory`, `pickSpotlight`, `buildHero`), so the picture cannot say other than the page. It
 * is drawn from real data, so it is never committed (ADR 0007). Satori lays out flexbox only, draws
 * no text inside an SVG and has no CSS variables.
 */
import { buildHero, type HeroData, type HeroShot } from '@/components/home/hero/hero-data';
import { heroViewBox, pitchLinePaths } from '@/components/home/hero/pitch-view';
import { pickSpotlight } from '@/components/home/spotlight-picks';
import { PITCH_LENGTH, PITCH_WIDTH, toSvg } from '@/components/pitch/coords';
import { leagueStory } from '@/components/team/league-story';
import { fetchLeagueTable, fetchPitchCard, fetchPlayerSearch } from '@/lib/api';
import { displayName } from '@/lib/format';
import { strings } from '@/lib/strings';
import { OgFrame } from './frame';
import { OG_COLORS } from './theme';

/**
 * The same two settings as `app/(home)/page.tsx`, which does not export them: change both
 * together, or the preview and the page can name different players.
 */
const SPOTLIGHT_POOL = 12;
const SPOTLIGHT_MIN_MINUTES = 900;

/** The pitch's width in the image; its height follows the hero's viewBox. */
const PITCH_PX = 560;
const VIEW_BOX = heroViewBox('horizontal');
const [, , viewWidth = 1, viewHeight = 1] = VIEW_BOX.split(' ').map(Number);
const PITCH_HEIGHT_PX = Math.round((PITCH_PX * viewHeight) / viewWidth);

/**
 * `shotRadius` of components/pitch/ShotMap.tsx. That file is a client module, so the server cannot
 * call it; home.test.ts fails if the two drift.
 */
export function previewShotRadius(xg: number | null): number {
  return Math.max(0.9, Math.sqrt(Math.max(0, xg ?? 0)) * 4);
}

export interface HomePreview {
  headline: string;
  comp: string;
  /** Null when the top scorer's shots could not be read: the pitch is drawn empty. */
  scorer: { name: string; hero: HeroData } | null;
}

async function loadScorer(): Promise<HomePreview['scorer']> {
  const goals = await fetchPlayerSearch({
    minMinutes: SPOTLIGHT_MIN_MINUTES,
    sort: 'np_goals',
    dir: 'desc',
    page: 1,
    pageSize: SPOTLIGHT_POOL,
  });
  const top = pickSpotlight(goals.items)[0];
  if (!top) return null;
  const [shots, passes] = await Promise.all([
    fetchPitchCard(top.row.player_id, 'shots'),
    fetchPitchCard(top.row.player_id, 'passes').catch(() => null),
  ]);
  if (!shots.has_data) return null;
  const name = displayName(top.row);
  return {
    name,
    hero: buildHero({
      shots: shots.rows,
      passes: passes?.has_data ? passes.rows : [],
      // Matches only fill the shot cards, which a picture does not open.
      matches: [],
      teamId: top.row.team_id,
      playerName: name,
    }),
  };
}

/**
 * Null when there is neither a league story nor a shot to draw (the API down or switched off
 * included), so the caller serves the site's own picture.
 */
export async function loadHomePreview(): Promise<HomePreview | null> {
  const [table, scorer] = await Promise.all([
    fetchLeagueTable().catch(() => null),
    loadScorer().catch(() => null),
  ]);
  const story = table ? leagueStory(table.rows) : null;
  if (!story && !scorer) return null;
  return {
    headline: story
      ? strings.home.story.headline(story.over.row.name, story.over.points)
      : strings.home.fallbackTitle,
    comp: table ? [table.competition_name, table.season_name].filter(Boolean).join(' ') : '',
    scorer,
  };
}

/** A plain call, not a component: Satori takes only intrinsic elements inside an SVG. */
function shotMark(shot: HeroShot) {
  const at = toSvg(shot.x, shot.y);
  const goal = shot.card.isGoal;
  return (
    <circle
      key={shot.id}
      cx={at.x}
      cy={at.y}
      r={previewShotRadius(shot.xg)}
      fill={goal ? OG_COLORS.yellow : OG_COLORS.red}
      fillOpacity={goal ? 1 : 0.75}
      stroke={goal ? OG_COLORS.chalk : 'none'}
      strokeWidth={goal ? 0.4 : 0}
    />
  );
}

function NightPitch({ hero }: { hero: HeroData | null }) {
  return (
    <svg width={PITCH_PX} height={PITCH_HEIGHT_PX} viewBox={VIEW_BOX}>
      <rect x={0} y={0} width={PITCH_LENGTH} height={PITCH_WIDTH} fill={OG_COLORS.night1} />
      {pitchLinePaths('horizontal').map((d) => (
        <path
          key={d}
          d={d}
          fill="none"
          stroke={OG_COLORS.chalk}
          strokeWidth={0.45}
          strokeOpacity={0.7}
        />
      ))}
      {(hero?.passes ?? []).map((pass) => {
        const from = toSvg(pass.x, pass.y);
        const to = toSvg(pass.endX, pass.endY);
        return (
          <line
            key={pass.id}
            x1={from.x}
            y1={from.y}
            x2={to.x}
            y2={to.y}
            stroke={OG_COLORS.chalk2}
            strokeWidth={0.35}
            strokeOpacity={0.35}
          />
        );
      })}
      {/* Goals last, so no miss covers one. */}
      {[...(hero?.shots ?? [])]
        .sort((a, b) => Number(a.card.isGoal) - Number(b.card.isGoal))
        .map(shotMark)}
    </svg>
  );
}

export function HomeImage({ p, logo }: { p: HomePreview; logo: string }) {
  return (
    <OgFrame kicker={p.comp} logo={logo} night>
      <div
        style={{
          display: 'flex',
          width: '100%',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', width: 476, gap: 24 }}>
          <div
            style={{
              display: 'flex',
              fontSize: 62,
              fontWeight: 800,
              lineHeight: 1.06,
              letterSpacing: -1,
            }}
          >
            {p.headline}
          </div>
          <div style={{ display: 'flex', fontSize: 30, color: OG_COLORS.chalk2 }}>
            {strings.tagline}
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
          <NightPitch hero={p.scorer?.hero ?? null} />
          {p.scorer && (
            <div style={{ display: 'flex', fontSize: 25, fontWeight: 600 }}>
              {strings.og.home.scorer(p.scorer.name, p.scorer.hero.goals, p.scorer.hero.npxg)}
            </div>
          )}
        </div>
      </div>
    </OgFrame>
  );
}
