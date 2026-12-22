import { buttonClass } from '@/components/ui/Button';
import { strings } from '@/lib/strings';
import { Wordmark } from './Wordmark';

const REPO_URL = process.env.NEXT_PUBLIC_REPO_URL ?? 'https://github.com/YehiaSalem03/ScoutLens';

/**
 * The whole site while the public demo is switched off (PUBLIC_DEMO=false, ADR 0007). It stands
 * in for the shell, so there is no navigation to pages that would have nothing to show, and it
 * asks search engines not to keep it.
 */
export function DemoOff() {
  const D = strings.demoOff;
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col items-start justify-center gap-4 px-4 py-10">
      <meta name="robots" content="noindex" />
      <Wordmark />
      <h1 className="type-display text-3xl text-chalk">{D.title}</h1>
      <p className="text-base text-chalk-2">{D.body}</p>
      <a href={REPO_URL} className={buttonClass('primary')}>
        {D.link}
      </a>
    </main>
  );
}
