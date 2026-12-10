'use client';

import { Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Input } from '@/components/ui/Input';
import { useHomeParams } from '@/lib/use-home-params';
import { strings } from '@/lib/strings';

/** Quiet period before a keystroke becomes a request; short enough to feel live, long enough to batch typing. */
const DEBOUNCE_MS = 300;

/** The large search field that anchors Home. */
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
    <label className="relative block">
      <span className="sr-only">{strings.home.searchLabel}</span>
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-ink-muted"
      />
      <Input
        type="search"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={strings.home.searchPlaceholder}
        className="py-3 pl-12 text-base"
      />
    </label>
  );
}
