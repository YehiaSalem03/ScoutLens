'use client';

import { FileText } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { Dashboard } from '@scoutlens/shared';
import { NarrationScopeProvider } from '@/components/ai/narration-scope';
import { CardSlot } from '@/components/cards/CardSlot';
import { BoardSection } from '@/components/ui/BoardSection';
import { buttonClass } from '@/components/ui/Button';
import { HalfwayDivider } from '@/components/ui/HalfwayDivider';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/Tabs';
import { resolveCard, type CardState } from '@/hooks/resolveCard';
import { useDashboard } from '@/hooks/useCard';
import { strings } from '@/lib/strings';
import { AskBlock } from './AskBlock';
import { PitchTabs } from './PitchTabs';
import { profileSlotCopy, profileVisual } from './profile-slot';
import { RatingVisual } from './RatingCard';
import { SpeedCard } from './SpeedCard';

/** The dashboard cards this screen shows (highlights are rendered by the server shell). */
export const PROFILE_CARD_IDS = [
  'rating',
  'radar',
  'form_trend',
  'key_metrics_table',
  'speed_on_ball',
  'aerials',
  'possession_adjusted',
  'chance_creation',
  'crossing',
  'pressing',
  'game_state',
  'vaep',
  'top_actions',
  'similar_preview',
] as const;

/**
 * Client part of the profile: four tabs instead of one long scroll. Overview holds the position
 * rating, the highlights (rendered on the server and passed in), radar, form trend, key metrics, speed on the ball, aerial duels, possession-adjusted defending, chance creation, crosses and entry passes, pressing and game state; Pitch
 * maps holds the lazily fetched pitch views; Similar the preview with a link to the full page;
 * Report the way to the print view. The server passes the dashboard it already fetched so first
 * paint has the cards; if that fetch failed it passes null and the cards fetch it themselves,
 * with their own loading and error states. `retry` refetches the one dashboard request every
 * card shares, so a failed card never needs a page reload.
 */
export function ProfileCards({
  playerId,
  comp,
  dataVersion,
  initialDashboard,
  highlights,
  playerName,
}: {
  playerId: number;
  comp: string;
  dataVersion: string;
  initialDashboard: Dashboard | null;
  highlights?: ReactNode;
  playerName?: string;
}) {
  const query = useDashboard({ playerId, comp, dataVersion, initial: initialDashboard });
  const stateOf = (id: string): CardState =>
    query.data
      ? resolveCard(query.data, id)
      : query.isError
        ? { state: 'failed' }
        : { state: 'loading' };
  const slot = (id: (typeof PROFILE_CARD_IDS)[number]) => (
    <CardSlot
      id={id}
      title={strings.profile.cardTitles[id] ?? id}
      state={stateOf(id)}
      onRetry={() => void query.refetch()}
      visual={(card) =>
        card.id === 'rating' ? <RatingVisual card={card} /> : profileVisual(card, playerName)
      }
      copy={profileSlotCopy}
    />
  );
  // A score leads the page. A player without one reads why below the key stats instead.
  const rating = stateOf('rating');
  const unrated = rating.state === 'ready' && !rating.card.has_data;
  const speed = stateOf('speed_on_ball');
  const T = strings.profile.tabs;
  const q = `?comp=${encodeURIComponent(comp)}`;
  return (
    <NarrationScopeProvider scope={{ view: 'player', id: playerId, comp, dataVersion }}>
      <Tabs defaultValue="overview">
        <TabsList aria-label={strings.profile.tabsLabel}>
          <TabsTrigger value="overview" data-demo="overview-tab">
            {T.overview}
          </TabsTrigger>
          <TabsTrigger value="pitch" data-demo="pitch-tab">
            {T.pitch}
          </TabsTrigger>
          <TabsTrigger value="similar">{T.similar}</TabsTrigger>
          <TabsTrigger value="report" data-demo="report-tab">
            {T.report}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="overview" className="space-y-4">
          {!unrated && slot('rating')}
          {highlights}
          <HalfwayDivider />
          <div className="grid gap-4 lg:grid-cols-2">
            {slot('radar')}
            {slot('form_trend')}
          </div>
          {slot('key_metrics_table')}
          {speed.state === 'ready' ? <SpeedCard card={speed.card} /> : slot('speed_on_ball')}
          {unrated && slot('rating')}
          <div className="grid gap-4 lg:grid-cols-2">
            {slot('aerials')}
            {slot('possession_adjusted')}
          </div>
          {slot('chance_creation')}
          {slot('crossing')}
          {slot('pressing')}
          {slot('game_state')}
          <div className="grid gap-4 lg:grid-cols-2">
            {slot('vaep')}
            {slot('top_actions')}
          </div>
          <HalfwayDivider />
          <BoardSection title={strings.profile.ask.title} id="ask">
            <AskBlock playerId={playerId} />
          </BoardSection>
        </TabsContent>
        <TabsContent value="pitch">
          <PitchTabs
            playerId={playerId}
            comp={comp}
            dataVersion={dataVersion}
            {...(playerName ? { playerName } : {})}
          />
        </TabsContent>
        <TabsContent value="similar" className="space-y-3">
          <p className="text-base text-chalk-2">{strings.profile.similarIntro}</p>
          {slot('similar_preview')}
          <Link
            href={`/players/${playerId}/similar${q}`}
            className={buttonClass('secondary', 'md')}
          >
            {strings.profile.similarAll}
          </Link>
        </TabsContent>
        <TabsContent value="report">
          <section className="flex flex-col items-start gap-3 rounded-board bg-slate p-5">
            <h2 className="text-lg">{strings.profile.reportTitle}</h2>
            <p className="max-w-prose text-base text-chalk-2">{strings.profile.reportBody}</p>
            <Link
              href={`/players/${playerId}/report${q}`}
              data-demo="report"
              className={buttonClass('primary', 'md')}
            >
              <FileText aria-hidden="true" className="size-4" />
              {strings.profile.reportLink}
            </Link>
          </section>
        </TabsContent>
      </Tabs>
    </NarrationScopeProvider>
  );
}
