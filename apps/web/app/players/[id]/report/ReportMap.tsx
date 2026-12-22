import type { Card } from '@scoutlens/shared';
import { binRect } from '@/components/pitch/coords';
import { readBins, readGrid } from '@/components/pitch/parse';
import { Pitch } from '@/components/pitch/Pitch';
import { ShotMap } from '@/components/pitch/ShotMap';
import { strings } from '@/lib/strings';

const HALF_PITCH_LIMIT = 60;
const MIN_OPACITY = 0.1;
const MAX_OPACITY = 0.95;

/** The touch heatmap with no fade-in, so a quick print never catches it half drawn. */
function TouchMap({ card }: { card: Card }) {
  const grid = readGrid(card.meta);
  const bins = readBins(card.rows, grid);
  const max = Math.max(1, ...bins.map((b) => b.touches));
  const total = bins.reduce((sum, b) => sum + b.touches, 0);
  return (
    <figure className="space-y-1">
      <Pitch label={strings.pitch.heatmapLabel(total)}>
        <g>
          {bins.map((b) => (
            <rect
              key={`${b.bx}-${b.by}`}
              {...binRect(b.bx, b.by, grid)}
              fill="var(--chart-1)"
              // Square root, as on the profile: touches pile up in a few cells.
              fillOpacity={MIN_OPACITY + (MAX_OPACITY - MIN_OPACITY) * Math.sqrt(b.touches / max)}
            />
          ))}
        </g>
      </Pitch>
      <figcaption className="text-sm text-chalk-2">
        {strings.pitch.heatmapNote} {strings.pitch.attackDirection}: →
      </figcaption>
    </figure>
  );
}

/**
 * Shots, shots faced (goal at the top) or touches, whichever suits the position. One shot from
 * beyond halfway would shrink all the others, so those are left off and counted under the map.
 */
export function ReportMap({ card }: { card: Card }) {
  if (card.id === 'heatmap') return <TouchMap card={card} />;
  const beyond = card.rows.filter((r) => typeof r.x === 'number' && r.x < HALF_PITCH_LIMIT);
  if (beyond.length === card.rows.length) {
    return (
      <div className="mx-auto max-w-52">
        <ShotMap rows={card.rows} orientation="vertical" crop="full" />
      </div>
    );
  }
  return (
    <>
      <ShotMap
        rows={card.rows.filter((r) => !beyond.includes(r))}
        orientation="vertical"
        crop="attacking"
      />
      {beyond.length > 0 && (
        <p className="text-sm text-chalk-2">
          {strings.report.shotsLeftOff(
            beyond.length,
            beyond.filter((r) => r.is_goal === true).length,
          )}
        </p>
      )}
    </>
  );
}
