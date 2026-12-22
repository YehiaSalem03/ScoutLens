/** The team dashboard's card list, in display order. Scope is declared here, not detected. */
import type { MatchWindow } from '@scoutlens/shared';
import type { BuilderDescriptor } from '../cards/build-dashboard';
import type { CardBuilder } from '../cards/card';
import { buildActions } from './actions-card';
import type { TeamCtx } from './context';
import { buildGdBridge } from './gd-bridge';
import { buildHeroKpis, buildPointsLeft, buildTeamPressing, buildTeamStyle } from './season-cards';
import { buildSetPieces } from './set-pieces';
import { buildWeakPositions } from './weak-positions';
import { buildXptsByMatch } from './xpts-by-match';

/** Shares the card with the actions card, which reads it as a rule input. */
function once(id: string, build: (ctx: TeamCtx) => Promise<CardBuilder>) {
  return (ctx: TeamCtx) => ctx.memo(id, () => build(ctx));
}

export const TEAM_BUILDERS: readonly BuilderDescriptor<TeamCtx>[] = [
  { id: 'points_left', scope: 'snapshot', build: once('points_left', buildPointsLeft) },
  { id: 'hero_kpis', scope: 'snapshot', build: buildHeroKpis },
  { id: 'gd_bridge', scope: 'snapshot', build: once('gd_bridge', buildGdBridge) },
  { id: 'weak_positions', scope: 'snapshot', build: once('weak_positions', buildWeakPositions) },
  { id: 'team_style', scope: 'snapshot', build: once('team_style', buildTeamStyle) },
  { id: 'team_pressing', scope: 'snapshot', build: buildTeamPressing },
  { id: 'set_pieces', scope: 'snapshot', build: buildSetPieces },
  {
    id: 'xpts_by_match',
    scope: 'window',
    build: (ctx: TeamCtx, window?: MatchWindow) => buildXptsByMatch(ctx, window),
  },
  { id: 'actions', scope: 'snapshot', build: buildActions },
];
