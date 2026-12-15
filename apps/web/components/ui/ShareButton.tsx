'use client';

import { Link2 } from 'lucide-react';
import { copyLink } from '@/lib/share';
import { strings } from '@/lib/strings';
import { Button } from './Button';

/** Copies the address of the page it sits on, query string included, so a filtered view can be shared. */
export function ShareButton({ url, className }: { url?: string; className?: string }) {
  return (
    <Button
      size="sm"
      variant="secondary"
      className={className}
      icon={<Link2 aria-hidden="true" className="size-4" />}
      onClick={() => void copyLink(url)}
    >
      {strings.share.copyLink}
    </Button>
  );
}
