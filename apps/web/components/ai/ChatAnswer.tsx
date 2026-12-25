'use client';

/**
 * One answer of Scout Desk. A data answer a model wrote comes line by line (`blocks`): the verdict
 * is the one large line, the points are a list, and a caution says "Watch" or "Against" as well as
 * turning the warning colour. Everything else (general knowledge, a definition, a computed summary,
 * a conversation saved before there were blocks) is one passage with its line breaks kept.
 *
 * The text is typed out over what already passed the grounding gates; the badge, the evidence links
 * and the rest appear once it is complete.
 */
import { m } from 'motion/react';
import { useEffect, useState } from 'react';
import { DataCard } from '@/components/cards/DataCard';
import { Button } from '@/components/ui/Button';
import type { ChatBlock, ChatResponse } from '@/lib/api';
import { spring } from '@/lib/motion';
import { strings } from '@/lib/strings';
import { AiBadge, type AiBadgeKind } from './AiBadge';
import { FactText } from './FactText';
import { ToolTrace } from './ToolTrace';

const CAUTION = /^(?:watch|against)\b[^:{]{0,20}:\s*/i;

/** The word a caution opens with, apart from the rest of the line, so it can be set off. */
export function splitCaution(template: string): { label: string; rest: string } {
  const found = CAUTION.exec(template)?.[0];
  if (!found) return { label: strings.chat.watch, rest: template };
  const label = found.trim();
  return { label: label[0]?.toUpperCase() + label.slice(1), rest: template.slice(found.length) };
}

type Line = Extract<ChatBlock['type'], 'point' | 'caution'>;
type Group = { list: ChatBlock[] } | { block: ChatBlock };

/** Neighbouring points and cautions share one list; the follow-up line is a button, not text. */
function grouped(blocks: readonly ChatBlock[]): Group[] {
  const out: Group[] = [];
  for (const block of blocks) {
    if (block.type === 'next') continue;
    const last = out.at(-1);
    if (block.type !== 'point' && block.type !== 'caution') out.push({ block });
    else if (last && 'list' in last) last.list.push(block);
    else out.push({ list: [block] });
  }
  return out;
}

function Item({ block, facts }: { block: ChatBlock; facts: ChatResponse['facts'] }) {
  const type = block.type as Line;
  const caution = type === 'caution' ? splitCaution(block.template) : null;
  return (
    <li data-block={type} className={caution ? 'marker:text-warn' : 'marker:text-chalk-2'}>
      {caution && <span className="font-semibold text-warn">{caution.label} </span>}
      <FactText template={caution ? caution.rest : block.template} facts={facts} />
    </li>
  );
}

/** The words of an answer. `text` is what is shown when no model wrote them. */
export function AnswerText({ response: r, text }: { response?: ChatResponse; text: string }) {
  const ai = r?.insight_source === 'ai';
  if (ai && r.blocks && r.blocks.length > 0)
    return (
      <div className="space-y-2 break-words" data-testid="answer-blocks">
        {grouped(r.blocks).map((group, i) =>
          'list' in group ? (
            <ul key={i} className="list-disc space-y-1.5 pl-5">
              {group.list.map((block, j) => (
                <Item key={j} block={block} facts={r.facts} />
              ))}
            </ul>
          ) : group.block.type === 'verdict' ? (
            <p key={i} data-block="verdict" className="text-lg leading-snug font-semibold">
              <FactText template={group.block.template} facts={r.facts} className="text-chalk" />
            </p>
          ) : (
            <p key={i} data-block={group.block.type}>
              <FactText template={group.block.template} facts={r.facts} />
            </p>
          ),
        )}
      </div>
    );
  return (
    <p className="break-words whitespace-pre-line">
      {ai ? <FactText template={r.template} facts={r.facts} /> : text}
    </p>
  );
}

/** How much of `text` to show: all of it unless `enabled`, then a few characters at a time. */
function useTypewriter(text: string, enabled: boolean): number {
  const [shown, setShown] = useState(0);
  const done = shown >= text.length;
  useEffect(() => {
    if (!enabled || done) return;
    const id = window.setInterval(() => setShown((n) => n + 5), 20);
    return () => window.clearInterval(id);
  }, [enabled, done]);
  return enabled ? Math.min(shown, text.length) : text.length;
}

function badgeKind(r: ChatResponse): AiBadgeKind {
  if (r.insight_source !== 'ai') return 'computed';
  if (r.kind === 'general') return 'general';
  return r.evidenced ? 'evidenced' : 'ai';
}

function badgeHint(r: ChatResponse): { hint?: string } {
  if (r.insight_source === 'ai') return { hint: r.insight_basis };
  if (!r.reason) return {};
  // A rejected draft has a reason too, with the AI still on.
  return { hint: r.available ? r.reason : strings.chat.unavailable(r.reason) };
}

export function ChatAnswer({
  content,
  response: r,
  animate = false,
  earlierBuild,
  onFollowUp,
}: {
  content: string;
  response?: ChatResponse | undefined;
  /** True for an answer that just arrived, so it is typed out once and never again on a reload. */
  animate?: boolean | undefined;
  earlierBuild: boolean;
  /** Present on the latest answer only: earlier follow-ups are stale. */
  onFollowUp?: ((question: string) => void) | undefined;
}) {
  const shown = useTypewriter(content, animate);
  if (shown < content.length)
    return (
      <div data-testid="chat-answer" data-typing="true" className="space-y-2">
        <p className="text-sm font-medium text-chalk-2">{strings.chat.analyst}</p>
        <p className="break-words whitespace-pre-line">
          <span aria-hidden="true">
            {content.slice(0, shown)}
            <span className="sl-caret" />
            {/* Holds the answer's height from the start, so the log does not move while it types. */}
            <span className="invisible">{content.slice(shown)}</span>
          </span>
          <span className="sr-only">{content}</span>
        </p>
      </div>
    );
  const followUps = onFollowUp ? (r?.follow_ups ?? []) : [];
  return (
    <div data-testid="chat-answer" className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <p className="text-sm font-medium text-chalk-2">{strings.chat.analyst}</p>
        {r && (
          // Only an answer that was just typed out pops its badge; a restored one is already there.
          <m.span
            className="inline-block"
            data-reveal=""
            initial={animate ? { opacity: 0, scale: 0.6 } : false}
            animate={{ opacity: 1, scale: 1 }}
            transition={spring.magnet}
          >
            <AiBadge kind={badgeKind(r)} {...badgeHint(r)} />
          </m.span>
        )}
      </div>
      {earlierBuild && (
        <p data-testid="chat-earlier-build" className="text-sm text-warn">
          {strings.chat.earlierBuild}
        </p>
      )}
      <AnswerText {...(r ? { response: r } : {})} text={content} />
      {r && r.insight_source !== 'ai' && r.reason && (
        <p data-testid="chat-reason" className="text-sm text-chalk-2">
          {r.reason}
        </p>
      )}
      {r && r.caveats.length > 0 && (
        <ul aria-label={strings.chat.caveatLabel} className="text-sm text-chalk-2">
          {r.caveats.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      )}
      {r && r.cards.length > 0 && (
        <div className="space-y-2">
          {r.cards.map((c, i) => (
            <DataCard key={`${c.id}-${i}`} card={c} noAsk />
          ))}
        </div>
      )}
      {r && <ToolTrace tools={r.tools_used} />}
      {followUps.length > 0 && (
        <div data-testid="chat-follow-ups">
          <p className="text-sm text-chalk-2">{strings.chat.followUpLabel}</p>
          <ul className="mt-1 space-y-1">
            {followUps.map((q) => (
              <li key={q}>
                <Button
                  size="sm"
                  onClick={() => onFollowUp?.(q)}
                  className="w-full justify-start text-left"
                >
                  {q}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
