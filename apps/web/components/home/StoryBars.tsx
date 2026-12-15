import { strings } from '@/lib/strings';
import { TermInfo } from '@/components/ui/TermHint';

/**
 * The league story drawn once: the points a team won against the points its chances were worth,
 * on one scale from zero. The labelled figure is the accessible version; the bars are the picture.
 */
export function StoryBars({ team, pts, xpts }: { team: string; pts: number; xpts: number }) {
  const S = strings.home.story;
  const max = Math.max(pts, xpts, 1);
  return (
    <div className="space-y-2">
      <div role="img" aria-label={S.figureLabel(team, pts, xpts)} className="space-y-2">
        <div className="flex items-center gap-3">
          <span className="w-36 shrink-0 text-base text-chalk-2">{S.won}</span>
          <span className="h-3 min-w-0 flex-1 rounded-token bg-slate-2">
            <span
              className="block h-3 rounded-token bg-magnet-red"
              style={{ width: `${(pts / max) * 100}%` }}
            />
          </span>
          <span className="num w-12 shrink-0 text-end text-lg font-semibold">{pts}</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="w-36 shrink-0 text-base text-chalk-2">{S.worth}</span>
          <span className="h-3 min-w-0 flex-1 rounded-token bg-slate-2">
            <span
              className="block h-3 rounded-token bg-magnet-blue"
              style={{ width: `${(xpts / max) * 100}%` }}
            />
          </span>
          <span className="num w-12 shrink-0 text-end text-lg font-semibold">
            {xpts.toFixed(1)}
          </span>
        </div>
      </div>
      <p className="flex items-center text-sm text-chalk-2">
        {S.xptsNote}
        <TermInfo term="xpts" />
      </p>
    </div>
  );
}
