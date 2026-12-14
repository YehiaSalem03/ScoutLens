'use client';

import Link from 'next/link';
import { ThumbsDown, ThumbsUp } from 'lucide-react';
import type { Card } from '@scoutlens/shared';
import {
  actionFeedbackStore,
  setVote,
  useActionFeedback,
  voteOf,
} from '@/lib/storage/action-feedback-store';
import { setDisposition, shortlistStore } from '@/lib/storage/shortlist-store';
import { useShortlist } from '@/lib/storage/use-shortlist';
import { glossaryEntry } from '@/lib/glossary';
import { strings } from '@/lib/strings';
import { searchHref } from '@/lib/team-params';
import { num, str } from './read';

type Tone = 'risk' | 'opportunity' | 'positive';

export interface ActionRow {
  fingerprint: string;
  evidenceHash: string;
  rule: string;
  tone: Tone;
  title: string;
  detail: string;
  /** The rule's own measure of what the action is worth; orders actions of one tone (the API sorts them). */
  impact: number;
  /** One deterministic sentence on why the action matters. */
  why: string;
  /** What the action means, in plain words. */
  explain: string;
  /** What to look at next, in plain words. */
  next: string;
  evidence: { card_id: string; label: string; value: number | string | null; unit: string }[];
  cta: { kind: 'search'; params: Record<string, string> } | null;
}

const TONE_STYLE: Record<Tone, string> = {
  risk: 'border-danger/60 text-danger',
  opportunity: 'border-warn/60 text-warn',
  positive: 'border-success/60 text-success',
};

/** Narrows the loose card rows to actions; a malformed row is dropped, not rendered half-empty. */
export function parseActions(card: Card): ActionRow[] {
  return card.rows.flatMap((r) => {
    const tone = r.tone;
    if (tone !== 'risk' && tone !== 'opportunity' && tone !== 'positive') return [];
    const fingerprint = str(r.fingerprint);
    const title = str(r.title);
    if (!fingerprint || !title) return [];
    const evidence = (
      Array.isArray(r.evidence) ? (r.evidence as Record<string, unknown>[]) : []
    ).flatMap((e) => {
      const value = typeof e.value === 'number' || typeof e.value === 'string' ? e.value : null;
      return str(e.card_id)
        ? [{ card_id: str(e.card_id), label: str(e.label), value, unit: str(e.unit) }]
        : [];
    });
    const cta =
      r.cta && typeof r.cta === 'object' && (r.cta as Record<string, unknown>).kind === 'search'
        ? {
            kind: 'search' as const,
            params:
              ((r.cta as Record<string, unknown>).params as Record<string, string> | undefined) ??
              {},
          }
        : null;
    return [
      {
        fingerprint,
        evidenceHash: str(r.evidence_hash),
        rule: str(r.rule),
        tone,
        title,
        detail: str(r.detail),
        impact: num(r.impact) ?? 0,
        why: str(r.why),
        explain: str(r.explain),
        next: str(r.next),
        evidence,
        cta,
      },
    ];
  });
}

/** Glossary terms a text mentions, so a reader meets each jargon word explained once. */
const TERM_PATTERNS: readonly [key: string, pattern: RegExp][] = [
  ['xg', /\bxG\b/],
  ['npxg', /\bnpxG\b/],
  ['xpts', /\bxPts\b/],
  ['xgd', /\bxGD\b/],
  ['xt', /\bxT\b/],
  ['ppda', /\bPPDA\b/],
  ['field_tilt', /field tilt/i],
  ['per90', /per 90/i],
  ['percentile', /percentile/i],
];

export function termsUsed(actions: readonly ActionRow[]): { term: string; short: string }[] {
  const text = actions.flatMap((a) => [a.title, a.detail, a.why, a.explain, a.next]).join(' ');
  return TERM_PATTERNS.flatMap(([key, pattern]) => {
    const entry = glossaryEntry(key);
    return entry && pattern.test(text) ? [{ term: entry.term, short: entry.short }] : [];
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
 * judged on are no longer the figures on screen. A thumbs-down (saved under its own key) moves an
 * action to "Hidden by you", where it can be shown again; a thumbs-up only marks it.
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
  const { data: feedback } = useActionFeedback();
  const actions = parseActions(card);
  const handled = new Map(data.dispositions.map((d) => [d.fingerprint, d]));
  const isHandled = (a: ActionRow) => {
    const d = handled.get(a.fingerprint);
    return d !== undefined && d.evidence_hash === a.evidenceHash;
  };
  const isHidden = (a: ActionRow) => !isHandled(a) && voteOf(feedback, a.fingerprint) === 'down';
  const open = actions.filter((a) => !isHandled(a) && !isHidden(a));
  const hidden = actions.filter(isHidden);
  const closed = actions.filter(isHandled);
  const terms = termsUsed(open);
  const vote = (a: ActionRow, v: 'up' | 'down' | null) =>
    actionFeedbackStore.update((d) => setVote(d, a.fingerprint, v));
  const mark = (a: ActionRow, state: 'done' | 'dismissed' | null) =>
    shortlistStore.update((d) => setDisposition(d, a.fingerprint, a.evidenceHash, state));

  return (
    <div className="space-y-3">
      <ul data-testid="actions-list" className="space-y-3">
        {open.map((a) => (
          <li
            key={a.fingerprint}
            data-rule={a.rule}
            className="space-y-2 rounded-md border border-line bg-slate-2 p-3"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className={`rounded border px-1.5 py-0.5 text-sm ${TONE_STYLE[a.tone]}`}>
                {T[a.tone]}
              </span>
              <h3 className="font-medium">{a.title}</h3>
            </div>
            <p className="text-sm text-chalk-2">{a.detail}</p>
            {a.explain && (
              <p className="text-sm text-chalk-2" data-testid="action-explain">
                <span className="font-medium text-chalk">{T.explain}: </span>
                {a.explain}
              </p>
            )}
            {a.next && (
              <p className="text-sm text-chalk-2" data-testid="action-next">
                <span className="font-medium text-chalk">{T.next}: </span>
                {a.next}
              </p>
            )}
            {a.why && (
              <p className="text-sm text-chalk-2" data-testid="action-why">
                <span className="font-medium text-chalk">{T.why}: </span>
                {a.why}
              </p>
            )}
            {handled.has(a.fingerprint) && <p className="text-sm text-warn">{T.evidenceChanged}</p>}
            <details className="text-sm">
              <summary className="cursor-pointer text-chalk-2">{T.evidence}</summary>
              <ul className="mt-1 space-y-0.5">
                {a.evidence.map((e, i) => (
                  <li key={`${e.card_id}-${i}`} className="tabular-nums">
                    {e.label}: {evidenceValue(e)}{' '}
                    <Link href={evidenceHref(e.card_id)} className="text-marker hover:underline">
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
                  className="inline-block rounded-md border border-line px-3 py-1 text-sm text-marker hover:bg-slate"
                >
                  {T.scout}
                </Link>
              )}
              <button
                type="button"
                onClick={() => mark(a, 'done')}
                className="rounded-md border border-line px-3 py-1 text-sm hover:bg-slate"
              >
                {T.markDone}
              </button>
              <button
                type="button"
                onClick={() => mark(a, 'dismissed')}
                className="rounded-md border border-line px-3 py-1 text-sm hover:bg-slate"
              >
                {T.dismiss}
              </button>
              <span className="ml-auto flex gap-1">
                <button
                  type="button"
                  aria-label={T.usefulAria(a.title)}
                  aria-pressed={voteOf(feedback, a.fingerprint) === 'up'}
                  title={T.useful}
                  onClick={() => vote(a, voteOf(feedback, a.fingerprint) === 'up' ? null : 'up')}
                  className="rounded-md border border-line p-1.5 hover:bg-slate aria-pressed:border-success/60 aria-pressed:text-success"
                >
                  <ThumbsUp aria-hidden="true" className="size-4" />
                </button>
                <button
                  type="button"
                  aria-label={T.notUsefulAria(a.title)}
                  aria-pressed={false}
                  title={T.notUseful}
                  onClick={() => vote(a, 'down')}
                  className="rounded-md border border-line p-1.5 hover:bg-slate"
                >
                  <ThumbsDown aria-hidden="true" className="size-4" />
                </button>
              </span>
            </div>
          </li>
        ))}
      </ul>
      {hidden.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm text-chalk-2">
            {T.hiddenTitle(hidden.length)}
          </summary>
          <ul data-testid="hidden-actions" className="mt-2 space-y-2">
            {hidden.map((a) => (
              <li
                key={a.fingerprint}
                className="flex flex-wrap items-center gap-2 rounded-md border border-line p-2 text-sm text-chalk-2"
              >
                <span>{a.title}</span>
                <button
                  type="button"
                  onClick={() => vote(a, null)}
                  className="ml-auto text-marker hover:underline"
                >
                  {T.showAgain}
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
      {closed.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm text-chalk-2">
            {T.handledTitle(closed.length)}
          </summary>
          <ul data-testid="handled-actions" className="mt-2 space-y-2">
            {closed.map((a) => (
              <li
                key={a.fingerprint}
                className="flex flex-wrap items-center gap-2 rounded-md border border-line p-2 text-sm text-chalk-2"
              >
                <span className="rounded border border-line px-1.5 py-0.5 text-sm">
                  {handled.get(a.fingerprint)?.state === 'done' ? T.stateDone : T.stateDismissed}
                </span>
                <span>{a.title}</span>
                <button
                  type="button"
                  onClick={() => mark(a, null)}
                  className="ml-auto text-marker hover:underline"
                >
                  {T.undo}
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
      {open.length > 0 && terms.length > 0 && (
        <section aria-label={T.terms} data-testid="action-terms" className="space-y-1">
          <h3 className="text-sm font-medium text-chalk">{T.terms}</h3>
          <dl className="space-y-1 text-sm text-chalk-2">
            {terms.map((t) => (
              <div key={t.term}>
                <dt className="inline font-medium text-chalk">{t.term}: </dt>
                <dd className="inline">{t.short}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      <p className="text-sm text-chalk-2">{T.dispositionNote}</p>
      <p className="text-sm text-chalk-2">{T.feedbackNote}</p>
    </div>
  );
}
