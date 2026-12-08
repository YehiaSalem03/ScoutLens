'use client';

import Link from 'next/link';
import type { Card } from '@scoutlens/shared';
import { setDisposition, shortlistStore } from '@/lib/storage/shortlist-store';
import { useShortlist } from '@/lib/storage/use-shortlist';
import { strings } from '@/lib/strings';
import { searchHref } from '@/lib/team-params';
import { str } from './read';

type Tone = 'risk' | 'opportunity' | 'positive';

export interface ActionRow {
  fingerprint: string;
  evidenceHash: string;
  rule: string;
  tone: Tone;
  title: string;
  detail: string;
  evidence: { card_id: string; label: string; value: number | string | null; unit: string }[];
  cta: { kind: 'search'; params: Record<string, string> } | null;
}

const TONE_STYLE: Record<Tone, string> = {
  risk: 'border-negative/60 text-negative',
  opportunity: 'border-warning/60 text-warning',
  positive: 'border-positive/60 text-positive',
};

/** Narrows the loose card rows to actions; a malformed row is dropped, not rendered half-empty. */
export function parseActions(card: Card): ActionRow[] {
  return card.rows.flatMap((r) => {
    const tone = r.tone;
    if (tone !== 'risk' && tone !== 'opportunity' && tone !== 'positive') return [];
    const fingerprint = str(r.fingerprint);
    const title = str(r.title);
    if (!fingerprint || !title) return [];
    const evidence = (Array.isArray(r.evidence) ? (r.evidence as Record<string, unknown>[]) : []).flatMap((e) => {
      const value = typeof e.value === 'number' || typeof e.value === 'string' ? e.value : null;
      return str(e.card_id) ? [{ card_id: str(e.card_id), label: str(e.label), value, unit: str(e.unit) }] : [];
    });
    const cta =
      r.cta && typeof r.cta === 'object' && (r.cta as Record<string, unknown>).kind === 'search'
        ? { kind: 'search' as const, params: (((r.cta as Record<string, unknown>).params as Record<string, string> | undefined) ?? {}) }
        : null;
    return [{ fingerprint, evidenceHash: str(r.evidence_hash), rule: str(r.rule), tone, title, detail: str(r.detail), evidence, cta }];
  });
}

function evidenceValue(e: ActionRow['evidence'][number]): string {
  if (e.value === null) return 'n/a';
  const v = typeof e.value === 'number' ? String(Math.round(e.value * 100) / 100) : e.value;
  return e.unit ? `${v} ${e.unit}` : v;
}

/**
 * Rule-based recommendations, each with the figures behind it. "See evidence" links to the card
 * the rule read (which may be on another tab, so the link carries the tab). Done and dismissed
 * marks live in the browser's shortlist storage, keyed by the action's fingerprint; a handled
 * action whose evidence hash has since changed comes back as open, because the figures it was
 * judged on are no longer the figures on screen.
 */
export function ActionsPanel({
  card,
  comp,
  evidenceHref,
}: {
  card: Card;
  comp: string;
  evidenceHref: (cardId: string) => string;
}) {
  const T = strings.teams.actions;
  const { data } = useShortlist();
  const actions = parseActions(card);
  const handled = new Map(data.dispositions.map((d) => [d.fingerprint, d]));
  const isHandled = (a: ActionRow) => {
    const d = handled.get(a.fingerprint);
    return d !== undefined && d.evidence_hash === a.evidenceHash;
  };
  const open = actions.filter((a) => !isHandled(a));
  const closed = actions.filter(isHandled);
  const mark = (a: ActionRow, state: 'done' | 'dismissed' | null) =>
    shortlistStore.update((d) => setDisposition(d, a.fingerprint, a.evidenceHash, state));

  return (
    <div className="space-y-3">
      <ul data-testid="actions-list" className="space-y-3">
        {open.map((a) => (
          <li key={a.fingerprint} data-rule={a.rule} className="space-y-2 rounded-md border border-line bg-surface-raised p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`rounded border px-1.5 py-0.5 text-xs ${TONE_STYLE[a.tone]}`}>{T[a.tone]}</span>
              <h3 className="font-medium">{a.title}</h3>
            </div>
            <p className="text-sm text-ink-muted">{a.detail}</p>
            {handled.has(a.fingerprint) && <p className="text-xs text-warning">{T.evidenceChanged}</p>}
            <details className="text-xs">
              <summary className="cursor-pointer text-ink-muted">{T.evidence}</summary>
              <ul className="mt-1 space-y-0.5">
                {a.evidence.map((e, i) => (
                  <li key={`${e.card_id}-${i}`} className="tabular-nums">
                    {e.label}: {evidenceValue(e)}{' '}
                    <Link href={evidenceHref(e.card_id)} className="text-brand-500 hover:underline">
                      {T.seeEvidence}
                    </Link>
                  </li>
                ))}
              </ul>
            </details>
            <div className="flex flex-wrap gap-2">
              {a.cta?.params['pos'] && (
                <Link
                  href={searchHref({ pos: a.cta.params['pos'], comp })}
                  className="inline-block rounded-md border border-line px-3 py-1 text-sm text-brand-500 hover:bg-surface"
                >
                  {T.scout}
                </Link>
              )}
              <button type="button" onClick={() => mark(a, 'done')} className="rounded-md border border-line px-3 py-1 text-sm hover:bg-surface">
                {T.markDone}
              </button>
              <button type="button" onClick={() => mark(a, 'dismissed')} className="rounded-md border border-line px-3 py-1 text-sm hover:bg-surface">
                {T.dismiss}
              </button>
            </div>
          </li>
        ))}
      </ul>
      {closed.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm text-ink-muted">{T.handledTitle(closed.length)}</summary>
          <ul data-testid="handled-actions" className="mt-2 space-y-2">
            {closed.map((a) => (
              <li key={a.fingerprint} className="flex flex-wrap items-center gap-2 rounded-md border border-line p-2 text-sm text-ink-muted">
                <span className="rounded border border-line px-1.5 py-0.5 text-xs">
                  {handled.get(a.fingerprint)?.state === 'done' ? T.stateDone : T.stateDismissed}
                </span>
                <span>{a.title}</span>
                <button type="button" onClick={() => mark(a, null)} className="ml-auto text-brand-500 hover:underline">
                  {T.undo}
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
      <p className="text-xs text-ink-muted">{T.dispositionNote}</p>
    </div>
  );
}
