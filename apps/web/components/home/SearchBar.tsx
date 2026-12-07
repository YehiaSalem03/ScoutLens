'use client';

import { useEffect, useState } from 'react';
import { useHomeParams } from '@/lib/use-home-params';
import { strings } from '@/lib/strings';

/** Quiet period before a keystroke becomes a request; short enough to feel live, long enough to batch typing. */
const DEBOUNCE_MS = 300;

export function SearchBar() {
  const [{ q }, setParams] = useHomeParams();
  const [text, setText] = useState(q);

  // Follow the URL when it changes elsewhere (back button, a shared link).
  useEffect(() => setText(q), [q]);

  useEffect(() => {
    if (text === q) return;
    const id = setTimeout(() => void setParams({ q: text || null, page: null }), DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [text, q, setParams]);

  return (
    <label className="block">
      <span className="sr-only">{strings.home.searchLabel}</span>
      <input
        type="search"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={strings.home.searchPlaceholder}
        className="w-full rounded-md border border-line bg-surface px-3 py-2 text-ink placeholder:text-ink-muted"
      />
    </label>
  );
}
