import { useId, type ReactNode } from 'react';

/**
 * One top-level section of a screen: a heading, the one-line finding the data supports (when there
 * is one), then the content. The finding is what you would say to a colleague about this section.
 */
export function BoardSection({
  title,
  finding,
  children,
  id,
}: {
  title: string;
  finding?: ReactNode;
  children: ReactNode;
  id?: string;
}) {
  const auto = useId();
  const headingId = `${id ?? auto}-title`;
  return (
    <section id={id} aria-labelledby={headingId} className="scroll-mt-20">
      <h2 id={headingId} className="text-2xl text-chalk">
        {title}
      </h2>
      {finding ? <p className="mt-1 max-w-prose text-base text-chalk-2">{finding}</p> : null}
      <div className="mt-4">{children}</div>
    </section>
  );
}
