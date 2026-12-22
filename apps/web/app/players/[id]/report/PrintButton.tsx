'use client';

import { Printer } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { strings } from '@/lib/strings';

export function PrintButton() {
  return (
    <Button
      size="sm"
      variant="primary"
      icon={<Printer aria-hidden="true" className="size-4" />}
      onClick={() => window.print()}
    >
      {strings.report.save}
    </Button>
  );
}
