'use client';

import { strings } from '@/lib/strings';

export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="rounded-md border border-line px-3 py-1.5 text-sm hover:bg-slate-2"
    >
      {strings.report.print}
    </button>
  );
}
