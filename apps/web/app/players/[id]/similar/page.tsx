import { Breadcrumbs } from '@/components/layout/Breadcrumbs';
import { ErrorState } from '@/components/ui/ErrorState';
import { notFound } from 'next/navigation';
import { MagnetToken } from '@/components/ui/MagnetToken';
import { ShareButton } from '@/components/ui/ShareButton';
import { RoleBadge } from '@/components/similar/RoleBadge';
import { SimilarView } from '@/components/similar/SimilarView';
import {
  fetchMeta,
  fetchPlayerHeader,
  fetchSimilar,
  type PlayerHeader,
  type SimilarResult,
} from '@/lib/api';
import { similarKey, similarParamsCache, toSimilarFilters } from '@/lib/similar-params';
import { compLabel, displayName, positionLabel } from '@/lib/format';
import { strings } from '@/lib/strings';

/**
 * Similar players (server shell). Resolves the player and the competition-season actually used
 * (echoed by the header), then fetches the list for exactly the filters in the URL so the first
 * paint has rows. If the similarity request fails the client view retries and shows its own error.
 */
export default async function SimilarPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ id }, query] = await Promise.all([params, similarParamsCache.parse(searchParams)]);
  const playerId = Number(id);
  if (!Number.isInteger(playerId) || playerId <= 0) notFound();

  let header: PlayerHeader | null;
  try {
    header = await fetchPlayerHeader(playerId, query.comp ?? undefined);
  } catch {
    return (
      <ErrorState refresh title={strings.profile.headerErrorTitle} className="mx-auto max-w-3xl">
        {strings.profile.headerErrorBody}
      </ErrorState>
    );
  }
  if (!header) notFound();

  const filters = toSimilarFilters(query, header.comp_season);
  const [initial, meta] = await Promise.all([
    fetchSimilar(playerId, filters).catch((): SimilarResult | null => null),
    fetchMeta().catch(() => null),
  ]);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="space-y-2">
        <Breadcrumbs
          items={[
            { label: strings.nav.home, href: '/' },
            {
              label: displayName(header),
              href: `/players/${playerId}?comp=${encodeURIComponent(header.comp_season)}`,
            },
            { label: strings.shell.crumbSimilar },
          ]}
        />
        <div className="flex flex-wrap items-center gap-4">
          <MagnetToken name={displayName(header)} tone="red" size="lg" label="" />
          <h1 className="text-3xl font-extrabold leading-tight tracking-tight md:text-3xl">
            {strings.similar.title(displayName(header))}
          </h1>
          <ShareButton className="ml-auto" />
        </div>
        <p className="flex flex-wrap items-center gap-2 text-base text-chalk-2">
          <span>
            {header.position_group
              ? positionLabel(header.position_group)
              : strings.profile.noPosition}
          </span>
          <RoleBadge label={initial?.role_label ?? null} />
          <span>{compLabel(header.comp_season, meta?.competitions ?? [header])}</span>
        </p>
      </div>
      <SimilarView
        playerId={playerId}
        comp={header.comp_season}
        position={header.position_group}
        dataVersion={meta?.data_version ?? 'unknown'}
        initialResult={initial}
        initialKey={similarKey(filters)}
      />
    </div>
  );
}
