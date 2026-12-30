/** An outside fact: marked as not from the data, with where it was read. */
import { REAL_LIFE, type RealLifeId, type Source } from '@/lib/demo/real-life';
import { demoStrings as S } from '@/lib/strings-demo';

export function SourceLink({ source, children }: { source: Source; children: string }) {
  return (
    <a
      href={source.url}
      target="_blank"
      rel="noreferrer"
      className="inline-block text-sm text-chalk-2 underline"
    >
      {children}
    </a>
  );
}

export function RealLife({ id }: { id: RealLifeId }) {
  const { text, source } = REAL_LIFE[id];
  return (
    <div className="demo-fact space-y-1 rounded-ctl border border-dashed border-line-strong px-3 py-2">
      <p className="text-sm font-semibold text-chalk-2">{S.full.notOurs}</p>
      <p className="text-base text-chalk">
        {text} <SourceLink source={source}>{S.full.source(source.name)}</SourceLink>
      </p>
    </div>
  );
}
