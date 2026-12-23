'use client';

import { useQuery } from '@tanstack/react-query';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { CHAT_TOGGLE_EVENT } from '@/components/ai/chat-events';
import { formatCardDate } from '@/components/home/hero/hero-data';
import { NAV } from '@/components/layout/nav-items';
import { startFromHome } from '@/components/tour/tour-store';
import { useTheme } from '@/components/ui/ThemeProvider';
import { fetchLeagueTable, fetchMatches, fetchPlayerSearch, type PlayerSearchRow } from '@/lib/api';
import { displayName, positionLabel } from '@/lib/format';
import { copyLink } from '@/lib/share';
import { keyCaps, useModLabel, useShortcuts } from '@/lib/shortcuts';
import { strings } from '@/lib/strings';
import { hasWords, queryWords, teamNickname } from './match-words';

export type PaletteGroup = 'recent' | 'players' | 'teams' | 'matches' | 'pages' | 'actions';

export interface PaletteItem {
  /** Stable across sessions, so a recent can be matched with the item it came from. */
  id: string;
  group: PaletteGroup;
  label: string;
  hint?: string;
  /** Navigate here. Items without one run `run` instead. */
  href?: string;
  run?: () => void;
  /** The hint is a key to press, which a phone has no use for. */
  keyHint?: boolean;
}

export interface PaletteSources {
  players: PaletteItem[];
  teams: PaletteItem[];
  matches: PaletteItem[];
  pages: PaletteItem[];
  actions: PaletteItem[];
  /** State of the player search, which is the only source that depends on what was typed. */
  playerStatus: 'idle' | 'loading' | 'done' | 'failed';
}

const DEBOUNCE_MS = 250;
const MIN_QUERY_CHARS = 2;
const GROUP_LIMIT = 5;

// Words people type for an action that its label does not say. Here so they load with the palette.
const THEME_WORDS = ['theme', 'dark mode', 'light mode'];
const CHAT_WORDS = ['chat', 'ai', 'question'];
const SHORTCUT_WORDS = ['help', 'keyboard'];
const TOUR_WORDS = ['tour', 'guide', 'demo'];

export function profileHref(row: Pick<PlayerSearchRow, 'player_id' | 'comp_season'>): string {
  return `/players/${row.player_id}?comp=${encodeURIComponent(row.comp_season)}`;
}

/**
 * Everything the palette can offer, in its five groups. Players come from a debounced
 * `/players/search`; teams and matches are loaded once from `/teams` and `/matches` (react-query
 * keeps them for the session) and filtered here; pages and actions are local. Call it only while
 * the palette is open, so a closed palette costs nothing.
 */
export function usePaletteSources(
  query: string,
  { onShowShortcuts }: { onShowShortcuts?: () => void } = {},
): PaletteSources {
  const q = query.trim();
  const { resolved, setChoice } = useTheme();
  const pathname = usePathname();
  const router = useRouter();
  const shortcuts = useShortcuts();
  const mod = useModLabel();

  // The last answer, and the text it answered.
  const [answer, setAnswer] = useState<{
    q: string;
    rows: PlayerSearchRow[];
    failed: boolean;
  } | null>(null);
  useEffect(() => {
    if (q.length < MIN_QUERY_CHARS) {
      setAnswer(null);
      return;
    }
    let live = true;
    // A failed text typed again is searched again, not reported from last time.
    setAnswer((a) => (a?.failed ? null : a));
    const id = setTimeout(() => {
      fetchPlayerSearch({
        q,
        minMinutes: 0,
        sort: 'minutes',
        dir: 'desc',
        page: 1,
        pageSize: 24,
      })
        .then((page) => {
          if (!live) return;
          // One row per player: with no competition filter the search returns a row per season.
          const seen = new Set<number>();
          const rows = page.items
            .filter((r) => !seen.has(r.player_id) && !!seen.add(r.player_id))
            .slice(0, GROUP_LIMIT);
          setAnswer({ q, rows, failed: false });
        })
        .catch(() => live && setAnswer({ q, rows: [], failed: true }));
    }, DEBOUNCE_MS);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [q]);

  const words = queryWords(q);
  const searchable = q.length >= MIN_QUERY_CHARS;
  const current = searchable && answer?.q === q ? answer : null;
  const playerStatus: PaletteSources['playerStatus'] = !searchable
    ? 'idle'
    : !current
      ? 'loading'
      : current.failed
        ? 'failed'
        : 'done';
  // Until the answer for this text is in, only the old rows that also match it stay listed.
  const rows = !searchable
    ? []
    : current
      ? current.rows
      : (answer?.rows ?? []).filter((r) => hasWords(words, r.name, r.nickname));

  const league = useQuery({ queryKey: ['palette', 'league'], queryFn: () => fetchLeagueTable() });
  const allMatches = useQuery({ queryKey: ['palette', 'matches'], queryFn: () => fetchMatches() });

  const players: PaletteItem[] = rows.map((r) => ({
    id: `player:${r.player_id}`,
    group: 'players',
    label: displayName(r),
    hint: [r.team_name, r.position_group ? positionLabel(r.position_group) : null]
      .filter(Boolean)
      .join(' · '),
    href: profileHref(r),
  }));

  const comp = league.data?.comp_season;
  const teams: PaletteItem[] =
    q === ''
      ? []
      : (league.data?.rows ?? [])
          .filter((t) => hasWords(words, t.name, teamNickname(t.name)))
          .slice(0, GROUP_LIMIT)
          .map((t) => ({
            id: `team:${t.team_id}`,
            group: 'teams' as const,
            label: t.name,
            hint: `${strings.nav.teams} · ${t.pts} pts`,
            href: `/teams/${t.team_id}${comp ? `?comp=${encodeURIComponent(comp)}` : ''}`,
          }));

  const matchItems: PaletteItem[] =
    q === ''
      ? []
      : (allMatches.data ?? [])
          .filter((m) =>
            hasWords(
              words,
              m.home.name,
              m.away.name,
              teamNickname(m.home.name),
              teamNickname(m.away.name),
            ),
          )
          .slice(0, GROUP_LIMIT)
          .map((m) => ({
            id: `match:${m.match_id}`,
            group: 'matches' as const,
            label: strings.search.matchLabel(m.home.name, m.away.name),
            hint:
              m.home_score !== null && m.away_score !== null
                ? `${m.home_score}-${m.away_score} · ${formatCardDate(m.match_date)}`
                : formatCardDate(m.match_date),
            href: `/matches/${m.match_id}/replay?comp=${encodeURIComponent(m.comp_season)}`,
          }));

  const pages: PaletteItem[] = [
    ...NAV.filter((n) => hasWords(words, n.label, ...(n.keywords ?? []))).map((n) => ({
      id: `page:${n.href}`,
      group: 'pages' as const,
      label: n.label,
      hint: keyCaps(n.keys, mod).caps.join(' '),
      keyHint: true,
      href: n.href,
    })),
  ];

  const A = strings.search.actions;
  const playerId = /^\/players\/(\d+)/.exec(pathname ?? '')?.[1];
  const all: (PaletteItem & { keywords?: readonly string[] })[] = [
    {
      id: 'action:tour',
      group: 'actions',
      label: strings.tour.start,
      keywords: TOUR_WORDS,
      run: () => {
        if (!startFromHome()) router.push('/?tour=1');
      },
    },
    // Whatever the current page registered (for a profile, "Add to shortlist"), first.
    ...shortcuts
      .filter((s) => s.scope === 'profile')
      .map((s) => ({
        id: `action:shortcut:${s.keys}:${s.label}`,
        group: 'actions' as const,
        label: s.label,
        run: s.run,
      })),
    ...(playerId
      ? [
          {
            id: 'action:compare',
            group: 'actions' as const,
            label: A.comparePlayer,
            href: `/compare?ids=${playerId}`,
          },
        ]
      : []),
    {
      id: 'action:theme',
      group: 'actions',
      label: A.toggleTheme,
      keywords: THEME_WORDS,
      run: () => setChoice(resolved === 'dark' ? 'light' : 'dark'),
    },
    {
      id: 'action:chat',
      group: 'actions',
      label: A.openChat,
      keywords: CHAT_WORDS,
      run: () => window.dispatchEvent(new Event(CHAT_TOGGLE_EVENT)),
    },
    {
      id: 'action:copy',
      group: 'actions',
      label: A.copyLink,
      run: () => void copyLink(),
    },
    ...(onShowShortcuts
      ? [
          {
            id: 'action:shortcuts',
            group: 'actions' as const,
            label: A.showShortcuts,
            hint: '?',
            keyHint: true,
            keywords: SHORTCUT_WORDS,
            run: onShowShortcuts,
          },
        ]
      : []),
  ];
  const actions = all.filter((a) => hasWords(words, a.label, ...(a.keywords ?? [])));

  return { players, teams, matches: matchItems, pages, actions, playerStatus };
}
