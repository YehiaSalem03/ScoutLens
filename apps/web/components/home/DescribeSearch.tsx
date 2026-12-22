'use client';

import { useMutation } from '@tanstack/react-query';
import { ListChecks, Sparkles } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { limitMessage } from '@/components/ai/api-message';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/ErrorState';
import { Input } from '@/components/ui/Input';
import { ApiError, fetchSearchIntent, type SearchIntent } from '@/lib/api';
import { serialisePairs } from '@/lib/home-params';
import { strings } from '@/lib/strings';
import { useHomeParams } from '@/lib/use-home-params';

/** Longest description the API accepts. */
const MAX_CHARS = 200;

type Filters = SearchIntent['filters'];

/** True when the description produced at least one thing to filter on. */
export function hasAnyFilter(f: Filters): boolean {
  return (
    f.pos !== null ||
    f.ageMin !== null ||
    f.ageMax !== null ||
    f.minMinutes !== null ||
    f.weights.length > 0 ||
    f.min.length > 0
  );
}

/**
 * The URL state a description writes. A new description replaces the earlier criteria, so every
 * field is set, to null when the description did not mention it. The sentence itself is never
 * written: a shared link holds the filters and never calls the model.
 */
export function intentParams(f: Filters) {
  return {
    q: null,
    pos: f.pos,
    ageMin: f.ageMin,
    ageMax: f.ageMax,
    // null returns the minutes bar to its default.
    minMinutes: f.minMinutes,
    role: null,
    weights: serialisePairs(f.weights.map((w) => ({ metric_id: w.metric_id, n: w.weight }))),
    min: serialisePairs(f.min.map((m) => ({ metric_id: m.metric_id, n: m.min }))),
    profile: f.archetype,
    sort: null,
    dir: 'desc' as const,
    page: null,
  };
}

/**
 * The Describe mode of the Home search: one sentence in, editable filters out. The filters land in
 * the URL (the position, ages and minutes in the filter bar, the metrics as chips), so the result
 * of reading the sentence is always something the scout can change. It says whether an AI or the
 * fixed rules read it, and lists words the data cannot answer.
 */
export function DescribeSearch() {
  const [{ comp }, setParams] = useHomeParams();
  const [text, setText] = useState('');
  const H = strings.home.describe;

  const read = useMutation({
    mutationFn: (sentence: string) => fetchSearchIntent(sentence, comp ?? undefined),
    onSuccess: (intent) => {
      if (!intent.refusal && hasAnyFilter(intent.filters))
        void setParams(intentParams(intent.filters));
    },
  });

  function submit(sentence: string) {
    const t = sentence.trim();
    if (t !== '' && !read.isPending) read.mutate(t);
  }
  function onSubmit(e: FormEvent) {
    e.preventDefault();
    submit(text);
  }

  const intent = read.data;
  return (
    <div className="space-y-3">
      <form onSubmit={onSubmit} className="space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row">
          <label className="relative block flex-1">
            <span className="sr-only">{H.label}</span>
            <Sparkles
              aria-hidden="true"
              className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-chalk-2"
            />
            <Input
              type="text"
              value={text}
              maxLength={MAX_CHARS}
              onChange={(e) => setText(e.target.value)}
              placeholder={H.placeholder}
              className="py-3 pl-12 text-base"
            />
          </label>
          <Button type="submit" variant="primary" disabled={text.trim() === '' || read.isPending}>
            {H.submit}
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm text-chalk-2" id="describe-examples">
            {H.examplesLabel}
          </p>
          <ul aria-labelledby="describe-examples" className="flex flex-wrap gap-2">
            {H.examples.map((example) => (
              <li key={example}>
                <Button
                  size="sm"
                  disabled={read.isPending}
                  onClick={() => {
                    setText(example);
                    submit(example);
                  }}
                >
                  {example}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      </form>

      <div aria-live="polite" className="space-y-2">
        {read.isPending && <p className="text-base text-chalk-2">{H.reading}</p>}
        {read.isError && (
          <ErrorState title={H.failedTitle} onRetry={() => submit(text)}>
            {read.error instanceof ApiError && read.error.status === 429
              ? (limitMessage(read.error) ?? H.tooFast)
              : H.failedBody}
          </ErrorState>
        )}
        {intent && !read.isPending && <IntentSummary intent={intent} />}
      </div>
    </div>
  );
}

function IntentSummary({ intent }: { intent: SearchIntent }) {
  const H = strings.home.describe;
  if (intent.refusal) {
    return (
      <div role="note" className="rounded-board border-2 border-line p-3">
        <p className="font-semibold text-chalk">{H.refusedTitle}</p>
        <p className="mt-1 max-w-prose text-base text-chalk-2">{intent.refusal}</p>
      </div>
    );
  }
  const applied = hasAnyFilter(intent.filters);
  const byAi = intent.source === 'model';
  return (
    <div
      className="space-y-1.5 rounded-board border-2 border-line p-3"
      data-testid="describe-result"
    >
      <p className="flex flex-wrap items-center gap-2">
        <Badge
          tone={byAi ? 'ai' : 'neutral'}
          icon={
            byAi ? (
              <Sparkles aria-hidden="true" className="size-3" />
            ) : (
              <ListChecks aria-hidden="true" className="size-3" />
            )
          }
        >
          {byAi ? H.readByAi : H.readByRules}
        </Badge>
        <span className="text-base text-chalk-2">{applied ? H.appliedNote : H.nothingFound}</span>
      </p>
      {!byAi && (
        <p className="max-w-prose text-sm text-chalk-2">
          {intent.available ? H.fallbackNote(intent.reason) : H.aiOffNote(intent.reason)}
        </p>
      )}
      {intent.notes.length > 0 && (
        <ul aria-label={H.notesLabel} className="list-disc space-y-0.5 pl-5 text-sm text-chalk-2">
          {intent.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
      {intent.unsupported.length > 0 && (
        <p className="text-base text-chalk" data-testid="describe-unsupported">
          {H.notInData(intent.unsupported)}
        </p>
      )}
    </div>
  );
}
