/**
 * The shell every link preview shares: the dark board, the ScoutLens mark, and the footer with the
 * StatsBomb attribution and logo (licence section 1.4 covers every image the app produces).
 * Satori only lays out flexbox, so every container with more than one child is `display: flex`.
 */
import type { ReactNode } from 'react';
import { strings } from '@/lib/strings';
import { LOGO_SIZE } from './assets';
import { OG_COLORS, OG_FONT, OG_SIZE } from './theme';

const LOGO_HEIGHT = 34;
const LOGO_WIDTH = Math.round((LOGO_HEIGHT * LOGO_SIZE.width) / LOGO_SIZE.height);

function Mark() {
  // The two magnets of the wordmark: a red and a blue disc, overlapping.
  return (
    <div
      style={{ display: 'flex', alignItems: 'center', width: 46, height: 28, position: 'relative' }}
    >
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: 28,
          height: 28,
          borderRadius: 14,
          background: OG_COLORS.red,
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: 18,
          top: 0,
          width: 28,
          height: 28,
          borderRadius: 14,
          background: OG_COLORS.blue,
          opacity: 0.92,
        }}
      />
    </div>
  );
}

export function OgFrame({
  kicker,
  logo,
  children,
}: {
  /** The competition and season, top right. */
  kicker: string;
  /** The StatsBomb logo as a data URI. */
  logo: string;
  children: ReactNode;
}) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        width: OG_SIZE.width,
        height: OG_SIZE.height,
        padding: '44px 64px 40px',
        background: OG_COLORS.board,
        color: OG_COLORS.chalk,
        fontFamily: OG_FONT,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          height: 40,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <Mark />
          <div style={{ display: 'flex', fontSize: 30, fontWeight: 800 }}>{strings.appName}</div>
        </div>
        <div style={{ display: 'flex', fontSize: 24, color: OG_COLORS.chalk2 }}>{kicker}</div>
      </div>
      <div style={{ display: 'flex', flex: 1, paddingTop: 16, paddingBottom: 16 }}>{children}</div>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          height: 46,
          borderTop: `2px solid ${OG_COLORS.line}`,
          paddingTop: 12,
        }}
      >
        <div style={{ display: 'flex', fontSize: 22, color: OG_COLORS.chalk2 }}>
          {strings.footer.attribution}
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element -- Satori renders plain img elements. */}
        <img src={logo} alt={strings.footer.logoAlt} width={LOGO_WIDTH} height={LOGO_HEIGHT} />
      </div>
    </div>
  );
}
