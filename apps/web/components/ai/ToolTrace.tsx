import type { CSSProperties } from 'react';
import type { ChatToolTrace } from '@/lib/api';
import { strings } from '@/lib/strings';

/**
 * What the analyst looked up to answer, so a reader can see an answer rests on tool results and
 * not on the model's memory. Shows tool names and outcomes only: never data, so it cannot leak
 * a figure that bypassed the placeholder layer.
 */
export function ToolTrace({ tools }: { tools: readonly ChatToolTrace[] }) {
  if (tools.length === 0) return null;
  return (
    <details className="sl-trace mt-2 text-sm text-chalk-2" data-testid="tool-trace">
      <summary className="cursor-pointer">{strings.chat.toolsUsed(tools.length)}</summary>
      <ol className="mt-1 list-decimal space-y-0.5 pl-5">
        {tools.map((t, i) => (
          <li key={`${t.tool}-${i}`} style={{ '--i': i } as CSSProperties}>
            <code>{t.tool}</code>
            {t.handle ? <span> ({t.handle})</span> : null}:{' '}
            {t.ok ? strings.chat.toolOk : strings.chat.toolFailed}. {t.note}
          </li>
        ))}
      </ol>
    </details>
  );
}
