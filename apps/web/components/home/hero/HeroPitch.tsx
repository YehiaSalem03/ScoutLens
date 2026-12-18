'use client';

import dynamic from 'next/dynamic';
import { HeroPitchStatic } from './HeroPitchStatic';
import type { HeroData } from './hero-data';

// The animation is its own chunk: the headline is the first paint, the pitch fills in after it.
const LivePitch = dynamic(() => import('./LivePitch').then((mod) => mod.LivePitch), {
  ssr: false,
});

/** The static lines now, the live pitch drawn over them once its code has loaded. */
export function HeroPitch({ hero, playerName }: { hero: HeroData; playerName: string }) {
  return (
    <>
      <HeroPitchStatic dim />
      <LivePitch hero={hero} playerName={playerName} />
    </>
  );
}
