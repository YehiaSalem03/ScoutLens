'use client';

/**
 * The scenario being tried: who comes into which slot and what is assumed. It is local scratch,
 * mirrored into the address bar so it can be shared.
 */
import type { useQueryStates } from 'nuqs';
import { useEffect, useState } from 'react';
import type { SquadLineup } from '@/lib/api';
import {
  assignmentsFromKeys,
  DEFAULT_ASSUMPTIONS,
  type squadLabParsers,
  type Assumptions,
  type ScenarioAssignment,
} from '@/lib/squad-lab-params';
import { entryKey } from '@/lib/storage/shortlist-schema';
import { placeLinkRefs } from './scenario';
import { isOwnPlayer, type TrayEntry } from './ShortlistTray';

type ScenarioQuery = ReturnType<typeof useQueryStates<typeof squadLabParsers>>;
type ScenarioParams = ScenarioQuery[0];
type SetScenarioParams = ScenarioQuery[1];

/** Quiet period before a slider drag becomes a request. */
const DEBOUNCE_MS = 200;

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

export function useScenario({
  lineup,
  example,
  sample,
  linkRefs,
  byKey,
  params,
  setParams,
}: {
  lineup: SquadLineup;
  /** The slot of the sample swap, with `sample` as the player who takes it. */
  example: { slotId: string } | null;
  sample: TrayEntry | null;
  linkRefs: readonly ScenarioAssignment[];
  byKey: ReadonlyMap<string, TrayEntry>;
  params: ScenarioParams;
  setParams: SetScenarioParams;
}) {
  // slot id -> entry key. The example opens with its swap already made; a scenario link with its own.
  const [assigned, setAssigned] = useState<Record<string, string>>(() => {
    if (example && sample) return { [example.slotId]: entryKey(sample) };
    return placeLinkRefs(
      linkRefs,
      lineup.slots.map((s) => s.slot_id),
    );
  });
  const [selected, setSelected] = useState<string | null>(
    example?.slotId ?? Object.keys(assigned)[0] ?? null,
  );
  const [assumptions, setAssumptions] = useState<Assumptions>({
    ...DEFAULT_ASSUMPTIONS,
    minutesShare: params.ms ?? DEFAULT_ASSUMPTIONS.minutesShare,
    finishingRegresses: params.fr ?? false,
  });
  const settled = useDebounced(assumptions, DEBOUNCE_MS);
  // The slot the visitor last filled, so only his magnet settles; a link's players just appear.
  const [placed, setPlaced] = useState<string | null>(null);

  // A teammate cannot come in for a teammate, so such an assignment is left out everywhere.
  const usable = Object.fromEntries(
    Object.entries(assigned).filter(([, k]) => {
      const e = byKey.get(k);
      return !e || !isOwnPlayer(e, lineup.name);
    }),
  );

  /** The scenario in the address bar: assignments of real players (never the sample) and the toggles. */
  function writeScenario(nextAssigned: Record<string, string>, a: Assumptions) {
    const list = assignmentsFromKeys(
      Object.fromEntries(Object.entries(nextAssigned).filter(([, k]) => !byKey.get(k)?.example)),
    );
    void setParams({
      a: list.length > 0 ? list : null,
      ms: a.minutesShare === DEFAULT_ASSUMPTIONS.minutesShare ? null : a.minutesShare,
      fr: a.finishingRegresses ? true : null,
    });
  }

  function assign(key: string, slotId: string | null) {
    const entry = byKey.get(key);
    if (slotId && entry && isOwnPlayer(entry, lineup.name)) return;
    const next = Object.fromEntries(Object.entries(assigned).filter(([, k]) => k !== key));
    if (slotId) next[slotId] = key;
    setAssigned(next);
    setPlaced(slotId);
    setSelected(slotId);
    writeScenario(next, settled);
  }

  // The sliders reach the address bar once they settle, like the request they drive.
  const urlMs = params.ms ?? DEFAULT_ASSUMPTIONS.minutesShare;
  const urlFr = params.fr ?? false;
  useEffect(() => {
    if (settled.minutesShare !== urlMs || settled.finishingRegresses !== urlFr)
      writeScenario(assigned, settled);
    // Only a settled slider change writes; the URL values are what it is compared with.
  }, [settled.minutesShare, settled.finishingRegresses]);

  return { usable, selected, setSelected, assumptions, setAssumptions, settled, placed, assign };
}
