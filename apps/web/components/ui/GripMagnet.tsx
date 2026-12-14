import { GripVertical } from 'lucide-react';
import { MagnetToken, type MagnetSize, type MagnetTone } from './MagnetToken';

/**
 * A magnet that is also a drag handle: the disc carries a grip instead of initials, so the button
 * around it has no visible text to disagree with its accessible name ("Move Name ..."). The
 * player's name sits beside it, in the list.
 */
export function GripMagnet({ tone, size = 'md' }: { tone: MagnetTone; size?: MagnetSize }) {
  return (
    <span className="relative inline-flex">
      <MagnetToken name="" initials="" tone={tone} size={size} />
      <GripVertical aria-hidden="true" className="absolute inset-0 m-auto size-4 text-magnet-ink" />
    </span>
  );
}
