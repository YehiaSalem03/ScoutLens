import { useId, type ReactNode } from 'react';
import { Reveal } from '@/components/motion/Reveal';

/**
 * One top-level section of a screen: a heading, the one-line finding the data supports (when there
 * is one), then the content. The finding is what you would say to a colleague about this section.
 * With `reveal` the section fades in as it scrolls into view.
 */
export function BoardSection({
  title,
  finding,
  children,
  id,
  reveal = false,
}: {
  title: string;
  finding?: ReactNode;
  children: ReactNode;
  id?: string;
  reveal?: boolean;
}) {
  const auto = useId();
  const headingId = `${id ?? auto}-title`;
  const section = (
    <section id={id} aria-labelledby={headingId} className="scroll-mt-20">
      <h2 id={headingId} className="text-2xl text-chalk">
        {title}
      </h2>
      {finding ? <p className="mt-1 max-w-prose text-base text-chalk-2">{finding}</p> : null}
      <div className="mt-4">{children}</div>
    </section>
  );
  // The How it works sections are far taller than a phone screen, so a sliver is enough.
  return reveal ? <Reveal amount={0.02}>{section}</Reveal> : section;
}
