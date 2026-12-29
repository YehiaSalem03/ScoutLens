/** An outside fact: marked as not from the data, with where it was read. */
import { REAL_LIFE, type RealLifeId } from '@/lib/demo/real-life';
import { demoStrings as S } from '@/lib/strings-demo';

export function RealLifeSource({ id }: { id: RealLifeId }) {
  const fact = REAL_LIFE[id];
  return (
    <a
      href={fact.sourceUrl}
      target="_blank"
      rel="noreferrer"
      className="inline-block text-sm text-chalk-2 underline"
    >
      {S.full.source(fact.sourceName)}
    </a>
  );
}

export function RealLife({ id }: { id: RealLifeId }) {
  return (
    <div className="space-y-1 rounded-ctl border border-dashed border-line-strong px-3 py-2">
      <p className="text-sm font-semibold text-chalk-2">{S.full.notOurs}</p>
      <p className="text-base text-chalk">
        {REAL_LIFE[id].text} <RealLifeSource id={id} />
      </p>
    </div>
  );
}
