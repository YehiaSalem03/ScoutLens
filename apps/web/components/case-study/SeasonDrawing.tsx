/**
 * The season board's drawing on its own, with no client code, so Home can show it without taking
 * on the page's reveal.
 *
 * The server draws the finished board. On the case study page every moving part
 * (trail, start ring, magnet, name, hit ring, hit line, the cover over the second half, stamp) is
 * its own element with a `data-part`, and a `data-player` where it belongs to one, laid out at its
 * final place; the reveal only offsets them, and parts it alone needs rest at opacity 0. `still`
 * is the same board for a small picture: no reveal parts, names only, in larger type.
 */
import { shortName } from '@scoutlens/shared';
import type { CaseStudy, CaseStudyPlayer } from '@/lib/api';
import type { Orientation } from '@/components/pitch/coords';
import { cn } from '@/components/ui/cn';
import { caseStudyStrings } from '@/lib/strings-case-study';
import { seasonBoard, SEASON_FONT } from './geometry';
import { seasonLabels, stillBoard, STILL_FONT } from './season-labels';
import { SeasonMagnet, SeasonTrail, StartName } from './SeasonMagnet';
import { BoardDefs, SeasonPitch } from './SeasonPitch';
import { landingOrder } from './story';

const B = caseStudyStrings.board;

export const detailOf = (p: CaseStudyPlayer): string =>
  `${B.before(p.rank, p.pool_size, p.position_group)} ${B.after(p.after.percentile, p.after.hit)}`;

/** The words on the page's board, stamps included. */
function fullBoard(study: CaseStudy, orientation: Orientation) {
  const board = seasonBoard(study, orientation);
  const labels = seasonLabels(
    board,
    study.players.map((p) => ({
      name: shortName({ name: p.player_name }),
      stamp: caseStudyStrings.stamps[p.label],
      hit: p.after.hit === true,
    })),
    orientation,
    { hitLine: B.hitLine, cut: B.cutLabel(study.picks_per_group) },
  );
  return { board, labels };
}

export function SeasonDrawing({
  study,
  orientation,
  still = false,
  label,
  className,
}: {
  study: CaseStudy;
  orientation: Orientation;
  /** The small picture; always the flat board. */
  still?: boolean;
  /** Read out instead of the page's summary of the board. */
  label?: string;
  className?: string;
}) {
  const { board, labels } = still ? stillBoard(study, B.hitLine) : fullBoard(study, orientation);
  const flat = orientation === 'horizontal';
  const { width, height, radius, hitRadius } = board;
  const font = still ? STILL_FONT : SEASON_FONT[orientation];
  const cutWord = B.cutLabel(study.picks_per_group);
  const parts = board.magnets.map((spot, i) => ({
    spot,
    player: study.players[i]!,
    label: labels[i]!,
  }));
  const summary = B.summary(
    landingOrder(study.players).map((p) =>
      B.playerSummary(p.player_name, caseStudyStrings.stamps[p.label], detailOf(p)),
    ),
  );
  // Drawings share a page, so each names its own gradients.
  const id = still ? 'still' : orientation;
  const paint = { glow: `case-glow-${id}`, gloss: `case-gloss-${id}`, beam: `case-beam-${id}` };
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label ?? summary}
      data-orientation={orientation}
      className={cn('case-board h-auto w-full', className)}
    >
      <BoardDefs paint={paint} flat={flat} still={still} />
      <SeasonPitch board={board} paint={paint} flat={flat} still={still} font={font} />
      {parts.map(({ spot, player }) => (
        <SeasonTrail
          key={player.player_id}
          spot={spot}
          player={player}
          radius={radius}
          font={font}
          cutWord={cutWord}
        />
      ))}
      {parts.map(({ spot, player, label }) => (
        <SeasonMagnet
          key={player.player_id}
          spot={spot}
          player={player}
          label={label}
          radius={radius}
          hitRadius={hitRadius}
          font={font}
          gloss={paint.gloss}
          still={still}
        />
      ))}
      {!still &&
        parts.map(({ spot, player }) => (
          <StartName
            key={player.player_id}
            spot={spot}
            player={player}
            radius={radius}
            font={font}
            width={width}
            height={height}
            flat={flat}
          />
        ))}
    </svg>
  );
}
