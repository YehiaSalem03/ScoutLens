/** The profile dashboard's card list, in display order. Scope is declared here, not detected. */
import type { BuilderDescriptor } from '../cards/build-dashboard';
import type { PlayerCtx } from './context';
import { buildFormTrend } from './form-trend';
import { buildGameState } from './game-state-card';
import { buildHighlights } from './highlights';
import { buildKeyMetricsTable } from './key-metrics-table';
import { buildMetricPanel } from './metric-panel';
import { buildRadar } from './radar';
import { buildRatingCard } from './rating-card';
import { buildSimilarPreview } from './similar-preview';
import { buildSpeedOnBall } from './speed-card';
import { buildTopActions, buildVaep } from './vaep-card';

export const PLAYER_BUILDERS: readonly BuilderDescriptor<PlayerCtx>[] = [
  { id: 'highlights', scope: 'snapshot', build: buildHighlights },
  { id: 'rating', scope: 'snapshot', build: buildRatingCard },
  { id: 'radar', scope: 'snapshot', build: buildRadar },
  { id: 'form_trend', scope: 'window', build: buildFormTrend },
  { id: 'key_metrics_table', scope: 'snapshot', build: buildKeyMetricsTable },
  { id: 'speed_on_ball', scope: 'snapshot', build: buildSpeedOnBall },
  { id: 'aerials', scope: 'snapshot', build: (ctx) => buildMetricPanel('aerials', ctx) },
  {
    id: 'possession_adjusted',
    scope: 'snapshot',
    build: (ctx) => buildMetricPanel('possession_adjusted', ctx),
  },
  {
    id: 'chance_creation',
    scope: 'snapshot',
    build: (ctx) => buildMetricPanel('chance_creation', ctx),
  },
  { id: 'crossing', scope: 'snapshot', build: (ctx) => buildMetricPanel('crossing', ctx) },
  {
    id: 'pressing',
    scope: 'snapshot',
    build: (ctx) => buildMetricPanel('pressing', ctx),
  },
  { id: 'game_state', scope: 'snapshot', build: buildGameState },
  { id: 'vaep', scope: 'snapshot', build: buildVaep },
  { id: 'top_actions', scope: 'snapshot', build: buildTopActions },
  { id: 'similar_preview', scope: 'snapshot', build: buildSimilarPreview },
];
