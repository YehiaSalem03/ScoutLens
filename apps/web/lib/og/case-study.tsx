/**
 * The case study's link preview, inside the shared frame. With finds: the page's headline and the
 * combined list beside the finds as magnets. Without: the question and one-line answer beside the
 * finished season board.
 *
 * Design position: the words and figures are the page's own, and the board is the same still the
 * Home band draws (geometry.ts through `stillBoard`), so the picture cannot say other than the
 * page. Satori draws no text inside an
 * SVG and resolves no gradient by url, so the shapes are plain SVG and every word is a positioned
 * box over them. Drawn at request time from the API, never committed.
 */
import { finds, shortAnswer, together, type Find } from '@/components/case-study/story';
import { stillBoard, STILL_FONT } from '@/components/case-study/season-labels';
import { initialsOf } from '@/components/ui/MagnetToken';
import { fetchCaseStudy, fetchMeta, type CaseStudy } from '@/lib/api';
import { compLabel } from '@/lib/format';
import { answerText, caseStudyStrings } from '@/lib/strings-case-study';
import { OgFrame } from './frame';
import { OG_COLORS } from './theme';

const S = caseStudyStrings;

/** The board's width in the image; its height follows the drawing. */
const BOARD_WIDTH = 672;
/** Wide enough for any one name, so a box can be hung from its anchor. */
const TEXT_WIDTH = 320;

/** Magnets the picture has room for; the rest are counted. */
const MAGNETS = 12;

/** `share` of `a` over `b`, both `#rrggbb`: what `color-mix` does for the page's board. */
export function mix(a: string, b: string, share: number): string {
  const part = (hex: string, i: number) => parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16);
  return `#${[0, 1, 2]
    .map((i) =>
      Math.round(part(a, i) * share + part(b, i) * (1 - share))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

/** The lit grass of the season board (`--case-grass` in globals.css, dark). */
const GRASS = mix(OG_COLORS.night1, '#2f8f5b', 0.78);

export interface CaseStudyPreview {
  study: CaseStudy;
  comp: string;
}

/** Null without results or without the API, so the caller serves the site's own picture. */
export async function loadCaseStudyPreview(): Promise<CaseStudyPreview | null> {
  try {
    const [result, meta] = await Promise.all([fetchCaseStudy(), fetchMeta().catch(() => null)]);
    if (!result.study) return null;
    return {
      study: result.study,
      comp: compLabel(result.study.comp_season, meta?.competitions ?? []),
    };
  } catch {
    return null;
  }
}

/** One line of board text, hung from a point in image pixels; `y` is its middle. */
function Word({
  text,
  x,
  y,
  size,
  anchor,
  color,
  weight = 600,
}: {
  text: string;
  x: number;
  y: number;
  size: number;
  anchor: 'start' | 'middle' | 'end';
  color: string;
  weight?: number;
}) {
  const shift = anchor === 'start' ? 0 : anchor === 'end' ? TEXT_WIDTH : TEXT_WIDTH / 2;
  return (
    <div
      style={{
        position: 'absolute',
        display: 'flex',
        justifyContent:
          anchor === 'start' ? 'flex-start' : anchor === 'end' ? 'flex-end' : 'center',
        left: x - shift,
        top: y - size * 0.6,
        width: TEXT_WIDTH,
        height: size * 1.2,
        fontSize: size,
        fontWeight: weight,
        lineHeight: 1.2,
        color,
        whiteSpace: 'nowrap',
      }}
    >
      {text}
    </div>
  );
}

function Board({ study }: { study: CaseStudy }) {
  const { board, names, labels } = stillBoard(study, S.board.hitLine);
  const { width, height, radius, hitRadius, hitLine, hitLabel, halfway, centre } = board;
  const scale = BOARD_WIDTH / width;
  const font = STILL_FONT * scale;
  const parts = board.magnets.map((spot, i) => {
    const player = study.players[i]!;
    const hit = player.after.hit === true;
    return {
      spot,
      player,
      hit,
      name: names[i]!,
      label: labels[i]!,
      tone: player.found ? OG_COLORS.red : OG_COLORS.neutral,
      disc: hit ? hitRadius - 0.6 : radius,
    };
  });
  return (
    <div
      style={{
        position: 'relative',
        display: 'flex',
        width: BOARD_WIDTH,
        height: height * scale,
      }}
    >
      <svg width={BOARD_WIDTH} height={height * scale} viewBox={`0 0 ${width} ${height}`}>
        <rect
          x={0.2}
          y={0.2}
          width={width - 0.4}
          height={height - 0.4}
          rx={1.5}
          fill={GRASS}
          stroke={OG_COLORS.lineStrong}
          strokeWidth={0.4}
        />
        <line {...halfway} stroke={OG_COLORS.lineStrong} strokeWidth={0.4} />
        <circle
          cx={centre.x}
          cy={centre.y}
          r={centre.radius}
          fill="none"
          stroke={OG_COLORS.lineStrong}
          strokeWidth={0.4}
        />
        <line {...hitLine} stroke={OG_COLORS.yellow} strokeWidth={0.5} />
        {parts.map(({ spot, player }) => (
          <line
            key={`trail-${player.player_id}`}
            x1={spot.before.x}
            y1={spot.before.y}
            x2={spot.after.x}
            y2={spot.after.y}
            stroke={OG_COLORS.chalk2}
            strokeWidth={0.35}
          />
        ))}
        {parts.map(({ spot, player, tone }) => (
          <circle
            key={`start-${player.player_id}`}
            cx={spot.before.x}
            cy={spot.before.y}
            r={radius - 0.25}
            fill={GRASS}
            stroke={tone}
            strokeOpacity={0.55}
            strokeWidth={0.5}
          />
        ))}
        {parts.map(({ spot, player, hit, tone, disc }) => (
          <circle
            key={`magnet-${player.player_id}`}
            cx={spot.after.x}
            cy={spot.after.y}
            r={hit ? disc : disc - 0.4}
            fill={hit ? tone : GRASS}
            stroke={hit ? 'none' : tone}
            strokeWidth={0.8}
          />
        ))}
        {parts
          .filter((p) => p.hit)
          .map(({ spot, player }) => (
            <circle
              key={`ring-${player.player_id}`}
              cx={spot.after.x}
              cy={spot.after.y}
              r={hitRadius - 0.3}
              fill="none"
              stroke={OG_COLORS.yellow}
              strokeWidth={0.6}
            />
          ))}
      </svg>
      {parts.map(({ spot, player }) => (
        <Word
          key={`start-initials-${player.player_id}`}
          text={initialsOf(player.player_name)}
          x={spot.before.x * scale}
          y={spot.before.y * scale}
          size={radius * 0.7 * scale}
          anchor="middle"
          color={OG_COLORS.chalk2}
        />
      ))}
      {parts.map(({ spot, player, hit }) => (
        <Word
          key={`initials-${player.player_id}`}
          text={initialsOf(player.player_name)}
          x={spot.after.x * scale}
          y={spot.after.y * scale}
          size={radius * 0.7 * scale}
          anchor="middle"
          color={hit ? OG_COLORS.ink : OG_COLORS.chalk}
        />
      ))}
      {parts.map(({ player, name, label }) => (
        <Word
          key={`name-${player.player_id}`}
          text={name}
          x={label.x * scale}
          y={(label.nameY - STILL_FONT * 0.35) * scale}
          size={font}
          anchor={label.anchor}
          color={OG_COLORS.chalk}
        />
      ))}
      <Word
        text={S.board.hitLine}
        x={hitLabel.x * scale}
        y={(hitLabel.y - STILL_FONT * 0.35) * scale}
        size={font * 0.8}
        anchor={hitLabel.anchor}
        color={OG_COLORS.chalk2}
        weight={400}
      />
    </div>
  );
}

/** Everything after the first name, so "Virgil van Dijk" keeps his "van". */
const surname = (name: string): string => name.replace(/^\S+\s+/, '');

function Magnets({ found }: { found: Find[] }) {
  const more = found.length - MAGNETS;
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', width: BOARD_WIDTH, rowGap: 22 }}>
      {found.slice(0, MAGNETS).map(({ pick }) => (
        <div
          key={pick.player_id}
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            width: BOARD_WIDTH / 4,
            gap: 10,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 80,
              height: 80,
              borderRadius: 40,
              border: `5px solid ${OG_COLORS.yellow}`,
              backgroundColor: OG_COLORS.red,
              color: OG_COLORS.ink,
              fontSize: 26,
              fontWeight: 800,
            }}
          >
            {initialsOf(pick.player_name)}
          </div>
          <div style={{ display: 'flex', fontSize: 22, fontWeight: 600 }}>
            {surname(pick.player_name)}
          </div>
        </div>
      ))}
      {more > 0 && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'center',
            width: BOARD_WIDTH,
            fontSize: 22,
            color: OG_COLORS.chalk2,
          }}
        >
          {S.band.more(more)}
        </div>
      )}
    </div>
  );
}

function FoundImage({ p, logo, found }: { p: CaseStudyPreview; logo: string; found: Find[] }) {
  const pair = together(p.study);
  return (
    <OgFrame kicker={p.comp} logo={logo}>
      <div
        style={{
          display: 'flex',
          width: '100%',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', width: 372, gap: 20 }}>
          <div style={{ display: 'flex', fontSize: 44, fontWeight: 800, lineHeight: 1.1 }}>
            {S.story.headline(found.length)}
          </div>
          {pair && (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                gap: 12,
                paddingTop: 18,
                borderTop: `2px solid ${OG_COLORS.line}`,
              }}
            >
              <div style={{ display: 'flex', fontSize: 25, lineHeight: 1.3 }}>
                {S.story.together(pair.hits, pair.names, pair.including)}
              </div>
              <div
                style={{
                  display: 'flex',
                  color: OG_COLORS.chalk2,
                  fontSize: 20,
                  lineHeight: 1.3,
                }}
              >
                {S.band.afterOfficial(pair.ours, pair.names)}
              </div>
            </div>
          )}
        </div>
        <Magnets found={found} />
      </div>
    </OgFrame>
  );
}

export function CaseStudyImage({ p, logo }: { p: CaseStudyPreview; logo: string }) {
  const found = finds(p.study);
  if (found.length > 0) return <FoundImage p={p} logo={logo} found={found} />;
  return (
    <OgFrame kicker={p.comp} logo={logo}>
      <div
        style={{
          display: 'flex',
          width: '100%',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', width: 366, gap: 20 }}>
          <div style={{ display: 'flex', fontSize: 46, fontWeight: 800, lineHeight: 1.08 }}>
            {S.title}
          </div>
          <div
            style={{
              display: 'flex',
              fontSize: 27,
              lineHeight: 1.3,
              paddingTop: 18,
              borderTop: `2px solid ${OG_COLORS.line}`,
            }}
          >
            {answerText(shortAnswer(p.study))}
          </div>
        </div>
        <Board study={p.study} />
      </div>
    </OgFrame>
  );
}
