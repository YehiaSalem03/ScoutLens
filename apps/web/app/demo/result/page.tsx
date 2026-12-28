/** A shared result: the card, and the way to try the job yourself. */
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { buttonClass } from '@/components/ui/Button';
import { loadResult } from '@/lib/demo/result';
import { readResult, resultQuery } from '@/lib/demo/result-link';
import { demoStrings as S } from '@/lib/strings-demo';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

async function read({ searchParams }: Props) {
  const query = readResult(await searchParams);
  return query ? loadResult(query) : null;
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const result = await read(props);
  if (!result) return {};
  const title = S.result.shared(result.job, result.name);
  const description = S.result.description(result.target);
  const images = [{ url: `/demo/card?${resultQuery(result.query)}`, width: 1200, height: 630 }];
  return {
    title,
    description,
    openGraph: { title, description, type: 'website', images },
    twitter: { card: 'summary_large_image', title, description, images },
  };
}

export default async function ResultPage(props: Props) {
  const result = await read(props);
  if (!result) notFound();
  return (
    <section className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-3xl">{S.result.shared(result.job, result.name)}</h1>
      <p className="text-base text-chalk-2">{S.result.description(result.target)}</p>
      {/* An image the server draws: nothing for next/image to resize. */}
      <img
        src={`/demo/card?${resultQuery(result.query)}`}
        alt={S.result.alt(result.name, result.team, result.query.guess)}
        width={1200}
        height={630}
        className="h-auto w-full rounded-board border-2 border-line-strong"
      />
      <Link href={`/?demo=${result.query.route}`} className={buttonClass('primary', 'md')}>
        {S.result.tryIt}
      </Link>
    </section>
  );
}
