'use client';

import { useId, useState } from 'react';
import { Button } from '@/components/ui/Button';
import {
  parseShortlistImport,
  serializeShortlist,
  type ShortlistData,
} from '@/lib/storage/shortlist-schema';
import { strings } from '@/lib/strings';

/** Export downloads a versioned JSON file; import validates the whole file first and lists every problem. */
export function ExportImport({
  data,
  onImport,
}: {
  data: ShortlistData;
  onImport: (data: ShortlistData) => void;
}) {
  const inputId = useId();
  const [errors, setErrors] = useState<string[]>([]);
  const [done, setDone] = useState<string | null>(null);
  const T = strings.shortlist.transfer;

  function download() {
    const url = URL.createObjectURL(
      new Blob([serializeShortlist(data)], { type: 'application/json' }),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = T.filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function read(file: File | undefined) {
    if (!file) return;
    const result = parseShortlistImport(await file.text());
    if (result.ok) {
      setErrors([]);
      setDone(T.imported(result.data.entries.length));
      onImport(result.data);
    } else {
      setDone(null);
      setErrors(result.errors);
    }
  }

  return (
    <section
      aria-labelledby="transfer-title"
      className="space-y-2 rounded-lg border border-line bg-surface p-4"
    >
      <h2 id="transfer-title" className="font-medium">
        {T.title}
      </h2>
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={download}>{T.export}</Button>
        <label
          htmlFor={inputId}
          className="cursor-pointer rounded-md border border-line px-3 py-1.5 text-sm hover:bg-surface-raised"
        >
          {T.import}
        </label>
        <input
          id={inputId}
          type="file"
          accept="application/json,.json"
          className="sr-only"
          data-testid="import-input"
          onChange={(e) => {
            void read(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <span className="text-xs text-ink-muted">{T.importHint}</span>
      </div>
      {errors.length > 0 && (
        <div role="alert" className="text-sm text-negative">
          <p>{T.importErrors}</p>
          <ul className="list-disc pl-5">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}
      {done && (
        <p role="status" className="text-sm text-positive">
          {done}
        </p>
      )}
    </section>
  );
}
