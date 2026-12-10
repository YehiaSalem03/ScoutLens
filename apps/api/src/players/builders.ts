/** The profile dashboard's card list, in display order. Scope is declared here, not detected. */
import type { BuilderDescriptor } from '../cards/build-dashboard';
import type { PlayerCtx } from './context';
import { buildFormTrend } from './form-trend';
import { buildGameState } from './game-state-card';
import { buildHighlights } from './highlights';
import { buildKeyMetricsTable } from './key-metrics-table';
import { buildRadar } from './radar';
import { buildSimilarPreview } from './similar-preview';

export const PLAYER_BUILDERS: readonly BuilderDescriptor<PlayerCtx>[] = [
  { id: 'highlights', scope: 'snapshot', build: buildHighlights },
  { id: 'radar', scope: 'snapshot', build: buildRadar },
  { id: 'form_trend', scope: 'window', build: buildFormTrend },
  { id: 'key_metrics_table', scope: 'snapshot', build: buildKeyMetricsTable },
  { id: 'game_state', scope: 'snapshot', build: buildGameState },
  { id: 'similar_preview', scope: 'snapshot', build: buildSimilarPreview },
];
