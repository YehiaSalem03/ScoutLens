// @vitest-environment node
import { ImageResponse } from 'next/og';
import { describe, expect, it } from 'vitest';
import type { HeroData } from '@/components/home/hero/hero-data';
import { loadLogoDataUri } from './assets';
import { loadOgFonts } from './fonts';
import { HomeImage } from './home';
import { OG_SIZE } from './theme';

const at = { x: 100, y: 40, xg: 0.2, endX: 110, endY: 30 };
const hero = {
  shots: [
    { ...at, id: 'goal', card: { isGoal: true } },
    { ...at, id: 'miss', card: { isGoal: false } },
  ],
  passes: [{ ...at, id: 'pass' }],
  goals: 1,
  npxg: 0.4,
  label: '',
} as unknown as HeroData;

// Satori refuses much that React accepts, and the route would answer that with og.png in silence.
describe('HomeImage', () => {
  it.each([
    ['with the top scorer', { name: 'Sam Striker', hero }],
    ['with an empty pitch', null],
  ])('draws a PNG %s', async (_, scorer) => {
    const [fonts, logo] = await Promise.all([loadOgFonts(), loadLogoDataUri()]);
    const png = await new ImageResponse(
      <HomeImage p={{ headline: 'A headline', comp: 'A league', scorer }} logo={logo} />,
      { ...OG_SIZE, fonts },
    ).arrayBuffer();
    expect(Buffer.from(png).readUInt32BE(16)).toBe(OG_SIZE.width);
  });
});
