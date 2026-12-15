'use client';

import { Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useHomeParams } from '@/lib/use-home-params';
import { strings } from '@/lib/strings';
import { DescribeSearch } from './DescribeSearch';

/** Quiet period before a keystroke becomes a request; short enough to feel live, long enough to batch typing. */
const DEBOUNCE_MS = 300;

type Mode = 'name' | 'describe';

/** The name field: its text is the URL's `q`. */
function NameSearch() {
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
        className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-chalk-2"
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

/**
 * The large search field that anchors Home, with a Name / Describe switch. Name filters by a
 * name fragment; Describe reads a sentence into filters. The mode is not in the URL: the filters it
 * produces are.
 */
export function SearchBar() {
  const [mode, setMode] = useState<Mode>('name');
  const H = strings.home.describe;
  return (
    <div className="space-y-3">
      <div role="group" aria-label={H.modeLabel} className="flex gap-1">
        {(['name', 'describe'] as const).map((m) => (
          <Button
            key={m}
            size="sm"
            variant={mode === m ? 'primary' : 'secondary'}
            aria-pressed={mode === m}
            onClick={() => setMode(m)}
          >
            {m === 'name' ? H.modeName : H.modeDescribe}
          </Button>
        ))}
      </div>
      {mode === 'name' ? <NameSearch /> : <DescribeSearch />}
    </div>
  );
}
