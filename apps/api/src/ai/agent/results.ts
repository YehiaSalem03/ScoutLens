/**
 * One tool call's result, as the parts of a turn that write from it without a model read it.
 *
 * Design position: every tool, the five data tools and the ones that build cards, leaves the same
 * shape behind, so the computed summary, the attached table and the caveats do not care which one
 * ran. Figures stay `Figure`s here; they are numbered only when a model is shown them.
 */
import type { Card } from '@scoutlens/shared';
import type { ToolEntity } from './agent-state';
import { formatFigure } from '../grounding/cites';
import { isFigure, type Figure } from './data/figures';

export interface ToolResult {
  handle: string;
  tool: string;
  /** The arguments the tool ran with, parsed. */
  args: unknown;
  title: string;
  /** A ready sentence, from the tools that build one. */
  summary: string | null;
  data: Record<string, unknown>;
  entities: ToolEntity[];
  /** Cards the tool itself built. */
  cards: Card[];
  caveats: string[];
}

export function recordOf(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function rowsOf(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.map(recordOf) : [];
}

export const textOf = (value: unknown): string => (typeof value === 'string' ? value : '');

/** A figure as a reader sees it; null when there is none. */
export function shown(value: unknown): string | null {
  if (!isFigure(value)) return null;
  return `${formatFigure(value.value)}${value.unit === '%' ? '%' : ''}`;
}

export const numberOf = (value: unknown): number | null => (isFigure(value) ? value.value : null);

/** A figure's label without the name in front: "Vardy xA per 90" reads "xA per 90". */
export function measureOf(figure: Figure, owner: string): string {
  return figure.label.startsWith(`${owner} `) ? figure.label.slice(owner.length + 1) : figure.label;
}

/** "1 win", "2 wins", "0 losses". */
export function counted(value: unknown, one: string, many = `${one}s`): string | null {
  const text = shown(value);
  return text === null ? null : `${text} ${text === '1' ? one : many}`;
}
