'use client';

/** One team's pass network up to the cursor, with its players as links. */
import { TUNABLES } from '@scoutlens/shared';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { buildPassNetwork, PassNetwork } from '@/components/pitch/PassNetwork';
import { Select } from '@/components/ui/Input';
import type { ReplayFrame } from '@/lib/api';
import { strings } from '@/lib/strings';
import { playerHref } from './follow-model';
import { ReplayAsk } from './ReplayAsk';
import { passesOf, type nameIndex, type Side } from './replay-model';

const R = strings.replay;

export function NetworkPanel({
  frames: view,
  names,
  teamNames,
  comp,
}: {
  frames: ReplayFrame[];
  names: ReturnType<typeof nameIndex>;
  teamNames: Record<Side, string>;
  comp: string;
}) {
  const [networkSide, setNetworkSide] = useState<Side>('home');
  const network = useMemo(
    () =>
      buildPassNetwork(
        passesOf(view, networkSide),
        names,
        TUNABLES.replay.passNetworkMinPasses.value,
      ),
    [view, networkSide, names],
  );
  return (
    <section
      aria-labelledby="network-title"
      className="space-y-2 rounded-board border border-line bg-slate p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="network-title" className="flex items-center gap-2 text-lg">
          {R.networkTitle}
          <ReplayAsk cardId="replay_network" title={R.networkTitle} />
        </h2>
        <label className="flex items-center gap-2 text-sm">
          <span className="text-chalk-2">{R.networkTeam}</span>
          <Select value={networkSide} onChange={(e) => setNetworkSide(e.target.value as Side)}>
            <option value="home">{teamNames.home}</option>
            <option value="away">{teamNames.away}</option>
          </Select>
        </label>
      </div>
      {network.nodes.length === 0 ? (
        <p className="text-sm text-chalk-2">{R.networkEmpty}</p>
      ) : (
        <PassNetwork data={network} />
      )}
      {network.nodes.length > 0 && (
        <ul aria-label={R.networkPlayers} className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {network.nodes.map((n) => (
            <li key={n.id}>
              <Link
                href={playerHref(n.id, comp)}
                aria-label={R.networkPlayerLink(n.name, n.touches)}
                className="underline decoration-chalk-2 decoration-dotted underline-offset-2 hover:decoration-solid"
              >
                {n.name}
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm text-chalk-2">
        {R.networkNote(TUNABLES.replay.passNetworkMinPasses.value)}
      </p>
    </section>
  );
}
