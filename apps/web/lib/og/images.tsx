/**
 * The three link-preview compositions (player, team, match), 1200 x 630, dark board colours.
 * `renderPreview` is what the opengraph-image routes call: it loads the fonts and the logo and
 * returns the PNG, or the site-wide /og.png when the page's data could not be read.
 */
import { ImageResponse } from 'next/og';
import type { ReactNode } from 'react';
import { strings } from '@/lib/strings';
import { fallbackImage, loadLogoDataUri } from './assets';
import { loadOgFonts } from './fonts';
import { OgFrame } from './frame';
import type { MatchPreview, PlayerPreview, TeamPreview } from './preview-data';
import { OgRadar } from './radar';
import { OG_COLORS, OG_SIZE } from './theme';

/** Long names step down in size so they stay on two lines. */
export function nameSize(name: string, large = 72): number {
  if (name.length > 26) return Math.round(large * 0.66);
  if (name.length > 18) return Math.round(large * 0.78);
  return large;
}

export function PlayerImage({ p, logo }: { p: PlayerPreview; logo: string }) {
  return (
    <OgFrame kicker={p.comp} logo={logo}>
      <div style={{ display: 'flex', width: '100%', alignItems: 'center' }}>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            width: p.radar ? 430 : '100%',
            gap: 18,
          }}
        >
          <div
            style={{
              display: 'flex',
              fontSize: nameSize(p.name, p.radar ? 64 : 88),
              fontWeight: 800,
              lineHeight: 1.02,
              letterSpacing: -1,
            }}
          >
            {p.name}
          </div>
          <div style={{ display: 'flex', fontSize: 25, fontWeight: 600, color: OG_COLORS.chalk2 }}>
            {p.line}
          </div>
          {p.finding && (
            <div
              style={{
                display: 'flex',
                fontSize: p.radar ? 27 : 34,
                lineHeight: 1.25,
                paddingTop: 16,
                borderTop: `2px solid ${OG_COLORS.line}`,
              }}
            >
              {p.finding}
            </div>
          )}
        </div>
        {p.radar && (
          <div style={{ display: 'flex', flex: 1, justifyContent: 'center' }}>
            <OgRadar axes={p.radar.axes} values={p.radar.values} width={620} height={400} />
          </div>
        )}
      </div>
    </OgFrame>
  );
}

function Bar({
  label,
  value,
  max,
  color,
}: {
  label: string;
  value: number;
  max: number;
  color: string;
}) {
  const pct = max > 0 ? Math.max(2, (value / max) * 100) : 2;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 16 }}>
        <div style={{ display: 'flex', fontSize: 52, fontWeight: 800, lineHeight: 1 }}>
          {Number.isInteger(value) ? String(value) : value.toFixed(1)}
        </div>
        <div style={{ display: 'flex', fontSize: 26, color: OG_COLORS.chalk2 }}>{label}</div>
      </div>
      <div style={{ display: 'flex', width: '100%', height: 22, background: OG_COLORS.slate }}>
        <div style={{ display: 'flex', width: `${pct}%`, height: 22, background: color }} />
      </div>
    </div>
  );
}

export function TeamImage({ t, logo }: { t: TeamPreview; logo: string }) {
  const max = t.figures ? Math.max(t.figures.pts, t.figures.xpts) : 0;
  return (
    <OgFrame kicker={t.comp} logo={logo}>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          width: '100%',
          gap: 22,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 24 }}>
          <div
            style={{
              display: 'flex',
              fontSize: nameSize(t.name, 84),
              fontWeight: 800,
              lineHeight: 1.02,
              letterSpacing: -1,
            }}
          >
            {t.name}
          </div>
          <div style={{ display: 'flex', fontSize: 32, fontWeight: 600, color: OG_COLORS.chalk2 }}>
            {t.rankLine}
          </div>
        </div>
        {t.figures && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <Bar
              label={strings.og.team.won}
              value={t.figures.pts}
              max={max}
              color={OG_COLORS.red}
            />
            <Bar
              label={strings.og.team.expected}
              value={t.figures.xpts}
              max={max}
              color={OG_COLORS.blue}
            />
          </div>
        )}
        {t.sentence && (
          <div style={{ display: 'flex', fontSize: 30, lineHeight: 1.25 }}>{t.sentence}</div>
        )}
      </div>
    </OgFrame>
  );
}

function Side({
  name,
  color,
  align,
}: {
  name: string;
  color: string;
  align: 'flex-start' | 'flex-end';
}) {
  return (
    <div style={{ display: 'flex', flex: 1, alignItems: 'center', justifyContent: align, gap: 14 }}>
      {align === 'flex-start' && (
        <div
          style={{ display: 'flex', width: 18, height: 18, borderRadius: 9, background: color }}
        />
      )}
      <div
        style={{
          display: 'flex',
          fontSize: nameSize(name, 46),
          fontWeight: 800,
          textAlign: align === 'flex-end' ? 'right' : 'left',
          lineHeight: 1.05,
        }}
      >
        {name}
      </div>
      {align === 'flex-end' && (
        <div
          style={{ display: 'flex', width: 18, height: 18, borderRadius: 9, background: color }}
        />
      )}
    </div>
  );
}

export function MatchImage({ m, logo }: { m: MatchPreview; logo: string }) {
  const figure = (n: number | string) => (
    <div style={{ display: 'flex', fontSize: 140, fontWeight: 800, lineHeight: 1 }}>{n}</div>
  );
  return (
    <OgFrame kicker={m.comp} logo={logo}>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          width: '100%',
          gap: 26,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
          <Side name={m.home} color={OG_COLORS.red} align="flex-end" />
          {m.score ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
              {figure(m.score.home)}
              <div style={{ display: 'flex', fontSize: 80, color: OG_COLORS.chalk2 }}>-</div>
              {figure(m.score.away)}
            </div>
          ) : (
            <div style={{ display: 'flex', fontSize: 80, color: OG_COLORS.chalk2 }}>v</div>
          )}
          <Side name={m.away} color={OG_COLORS.blue} align="flex-start" />
        </div>
        {m.xg && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 28,
              paddingTop: 22,
              borderTop: `2px solid ${OG_COLORS.line}`,
            }}
          >
            <div style={{ display: 'flex', fontSize: 64, fontWeight: 800 }}>
              {m.xg.home.toFixed(1)}
            </div>
            <div style={{ display: 'flex', fontSize: 28, color: OG_COLORS.chalk2 }}>
              {strings.og.match.xg}
            </div>
            <div style={{ display: 'flex', fontSize: 64, fontWeight: 800 }}>
              {m.xg.away.toFixed(1)}
            </div>
          </div>
        )}
        <div
          style={{
            display: 'flex',
            justifyContent: 'center',
            fontSize: 28,
            color: OG_COLORS.chalk2,
          }}
        >
          {m.subtitle}
        </div>
      </div>
    </OgFrame>
  );
}

/**
 * The PNG for a loaded preview. The image is rendered to bytes here, not streamed, so a render
 * error is thrown where `renderPreview` can turn it into the fallback.
 */
async function draw(build: (logo: string) => ReactNode): Promise<Response> {
  const [fonts, logo] = await Promise.all([loadOgFonts(), loadLogoDataUri()]);
  const png = await new ImageResponse(<>{build(logo)}</>, { ...OG_SIZE, fonts }).arrayBuffer();
  return new Response(png, {
    headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=300, s-maxage=300' },
  });
}

/**
 * The preview image of a page. Any failure (the API down, an unknown id, a missing font) serves
 * the site-wide /og.png instead, so a shared link always has a picture.
 */
export async function renderPreview<T>(
  load: () => Promise<T | null>,
  compose: (data: T, logo: string) => ReactNode,
): Promise<Response> {
  try {
    const data = await load();
    if (!data) return await fallbackImage();
    return await draw((logo) => compose(data, logo));
  } catch {
    return fallbackImage();
  }
}
