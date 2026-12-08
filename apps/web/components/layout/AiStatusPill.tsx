'use client';

import { Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Badge } from '@/components/ui/Badge';
import { fetchAiStatus, type AiStatus } from '@/lib/api';
import { strings } from '@/lib/strings';

/**
 * Whether the AI layer is on, read once in the browser from /ai/status. Nothing renders until the
 * answer arrives (or when the call fails), so a slow or dead API never shows a wrong state. The
 * reason AI is off is in the tooltip, and in development it says how to switch it on.
 */
export function AiStatusPill() {
  const [status, setStatus] = useState<AiStatus | null>(null);
  useEffect(() => {
    let live = true;
    fetchAiStatus()
      .then((s) => live && setStatus(s))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  if (!status) return null;
  return (
    <Badge
      data-testid="ai-status"
      data-state={status.available ? 'on' : 'off'}
      tone={status.available ? 'ai' : 'neutral'}
      icon={<Sparkles aria-hidden="true" className="size-3" />}
      title={status.available ? strings.shell.aiOnHint : strings.shell.aiOffHint(status.reason)}
    >
      {status.available ? strings.shell.aiOn : strings.shell.aiOff}
    </Badge>
  );
}
