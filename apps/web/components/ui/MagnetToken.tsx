import Link from 'next/link';
import { cn } from './cn';

export type MagnetTone = 'red' | 'blue' | 'yellow' | 'neutral';
export type MagnetSize = 'sm' | 'md' | 'lg';

const TONE: Record<MagnetTone, string> = {
  red: 'bg-magnet-red text-magnet-ink',
  blue: 'bg-magnet-blue text-magnet-ink',
  yellow: 'bg-magnet-yellow text-magnet-yellow-ink',
  neutral: 'bg-magnet-neutral text-magnet-ink',
};
const SIZE: Record<MagnetSize, string> = {
  sm: 'size-8 text-sm',
  md: 'size-11 text-base',
  lg: 'size-16 text-lg',
};

/** Up to two capital letters: the first and last word of a name. */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  const first = words[0]!;
  const last = words.length > 1 ? words[words.length - 1]! : '';
  return `${[...first][0] ?? ''}${[...last][0] ?? ''}`.toUpperCase();
}

/**
 * A player as a board magnet: a coloured disc with initials. Red is the subject and blue the
 * comparison; a magnet means a player and nothing else. The name is always readable by assistive
 * tech (`label` overrides it, for "Harry Kane, striker"); the initials are only a picture of it.
 */
export function MagnetToken({
  name,
  initials,
  tone,
  size = 'md',
  href,
  label,
}: {
  name: string;
  initials?: string;
  tone: MagnetTone;
  size?: MagnetSize;
  href?: string;
  label?: string;
}) {
  const disc = (
    <>
      <span aria-hidden="true" className="font-semibold leading-none tracking-tight">
        {initials ?? initialsOf(name)}
      </span>
      <span className="sr-only">{label ?? name}</span>
    </>
  );
  const base = cn(
    'inline-flex shrink-0 select-none items-center justify-center rounded-token shadow-magnet',
    TONE[tone],
    SIZE[size],
    href &&
      'transition-transform duration-(--dur-1) ease-snap hover:-translate-y-0.5 hover:shadow-magnet-lifted',
  );
  return href ? (
    <Link href={href} className={base} data-tone={tone}>
      {disc}
    </Link>
  ) : (
    <span className={base} data-tone={tone}>
      {disc}
    </span>
  );
}
