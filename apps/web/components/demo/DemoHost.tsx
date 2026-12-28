'use client';

/**
 * The shell's holder for the demo card. It sits above the pages, so the card stays mounted from stop
 * to stop, and the card's code is fetched only once a demo is running.
 */
import { useEffect } from 'react';
import { onSplashDone } from '@/components/brand/splash';
import { onDemand, useOnDemand } from '@/components/search/CommandPaletteLoader';
import { closeDemo, resumeDemo, useDemo } from './demo-store';

const loadModule = onDemand(() => import('./DemoCard'));
const loadCard = () => loadModule().then((m) => m.DemoCard);
const onOpenChange = (open: boolean) => {
  if (!open) closeDemo();
};

export function DemoHost() {
  const demo = useDemo();
  useEffect(() => onSplashDone(() => resumeDemo(window.location.pathname)), []);
  const Card = useOnDemand(demo !== null, onOpenChange, loadCard);
  return Card && demo ? <Card demo={demo} /> : null;
}
