'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { Toaster } from 'sonner';

export type ThemeChoice = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'scoutlens-theme';

/**
 * Runs inline in <head> before first paint: reads the stored choice (default: dark when nothing is stored) and sets
 * `.dark` on <html>, so there is no flash of the wrong theme. Kept as a string because it must
 * execute before React hydrates; it mirrors `resolve()` below.
 */
export const THEME_SCRIPT = `(function(){try{var c=localStorage.getItem('${THEME_STORAGE_KEY}');var d=c==='system'?window.matchMedia('(prefers-color-scheme: dark)').matches:c!=='light';document.documentElement.classList.toggle('dark',d);}catch(e){}})();`;

function resolve(choice: ThemeChoice): ResolvedTheme {
  if (choice === 'light' || choice === 'dark') return choice;
  return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

function readChoice(): ThemeChoice {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return stored === 'light' || stored === 'system' ? stored : 'dark';
  } catch {
    return 'dark';
  }
}

/**
 * Applies a new theme. Where the browser has the View Transitions API the page cross-fades from
 * the old colours to the new over `--dur-2` (240 ms, set in globals.css); everywhere else, and
 * with reduced motion, the change is instant. The class on <html> is flipped inside the
 * transition's callback, which is the moment the browser takes its "after" picture; `commit` then
 * updates React's state to match (the effect that follows sets the same class again, harmlessly).
 */
function swapTheme(next: ThemeChoice, commit: () => void): void {
  const apply = () => {
    document.documentElement.classList.toggle('dark', resolve(next) === 'dark');
    commit();
  };
  const reduced = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (reduced || typeof document.startViewTransition !== 'function') {
    commit();
    return;
  }
  document.startViewTransition(apply);
}

interface ThemeContextValue {
  choice: ThemeChoice;
  resolved: ResolvedTheme;
  setChoice: (choice: ThemeChoice) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  choice: 'dark',
  resolved: 'dark',
  setChoice: () => undefined,
});

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}

/**
 * Holds the system / light / dark choice, persists it, and keeps `<html class="dark">` in step.
 * The first render reports `dark` (the default, what the server knows); the effect then reads the
 * stored choice, so hydration never mismatches and the inline script already painted correctly.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [choice, setChoiceState] = useState<ThemeChoice>('dark');
  const [resolved, setResolved] = useState<ResolvedTheme>('dark');

  useEffect(() => {
    const stored = readChoice();
    setChoiceState(stored);
    setResolved(resolve(stored));
  }, []);

  useEffect(() => {
    const apply = () => {
      const next = resolve(choice);
      document.documentElement.classList.toggle('dark', next === 'dark');
      setResolved(next);
    };
    apply();
    if (choice !== 'system') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [choice]);

  const setChoice = useCallback((next: ThemeChoice) => {
    swapTheme(next, () => setChoiceState(next));
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      /* storage blocked: the choice still applies for this session */
    }
  }, []);

  const value = useMemo(() => ({ choice, resolved, setChoice }), [choice, resolved, setChoice]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/** The toast host follows the active theme. */
export function ThemedToaster() {
  const { resolved } = useTheme();
  return <Toaster theme={resolved} position="bottom-right" />;
}
