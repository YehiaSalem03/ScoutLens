'use client';

/**
 * The shell's holder for the tour card. It sits above the pages, so the card stays mounted from stop
 * to stop, and the card's code is fetched only once a tour is running.
 */
import { useEffect } from 'react';
import { onSplashDone } from '@/components/brand/splash';
import { onDemand, useOnDemand } from '@/components/search/CommandPaletteLoader';
import { closeTour, resumeTour, useTour } from './tour-store';

const loadModule = onDemand(() => import('./TourCard'));
const loadCard = () => loadModule().then((m) => m.TourCard);
const onOpenChange = (open: boolean) => {
  if (!open) closeTour();
};

export function TourHost() {
  const tour = useTour();
  useEffect(() => onSplashDone(() => resumeTour(window.location.pathname)), []);
  const Card = useOnDemand(tour !== null, onOpenChange, loadCard);
  return Card && tour ? <Card tour={tour} /> : null;
}
