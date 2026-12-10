import { FlaskConical } from 'lucide-react';
import Link from 'next/link';
import { buttonClass } from '@/components/ui/Button';
import { strings } from '@/lib/strings';

/**
 * The What-if tab: the squad lab is its own screen, so this tab states what it does and links
 * there with this team (and season) already chosen.
 */
export function WhatIfPanel({ teamId, comp }: { teamId: number; comp: string }) {
  const T = strings.teams.whatIf;
  return (
    <section
      data-testid="tab-whatif"
      className="flex flex-col items-start gap-3 rounded-lg border border-line bg-surface p-4"
    >
      <h2 className="text-base font-semibold">{T.title}</h2>
      <p className="max-w-prose text-sm text-ink-muted">{T.body}</p>
      <Link
        href={`/squad-lab?team=${teamId}&comp=${encodeURIComponent(comp)}`}
        className={buttonClass('primary', 'md')}
      >
        <FlaskConical aria-hidden="true" className="size-4" />
        {T.cta}
      </Link>
    </section>
  );
}
