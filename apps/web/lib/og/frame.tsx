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

/** The floodlight of the night surface (`.hero-night` in globals.css); Satori has no variables. */
const FLOODLIGHT =
  'radial-gradient(ellipse 90% 70% at 60% -10%, rgba(242, 201, 76, 0.1), transparent 70%)';
const MARK_SIZE = 40;

/** The header logo's glass (components/brand/GlassMark.tsx), in the dark board's colours. */
function Mark() {
  return (
    <svg width={MARK_SIZE} height={MARK_SIZE} viewBox="0 0 32 32">
      <circle cx={13} cy={13} r={10} fill={OG_COLORS.slate} />
      <path
        d="M13 3V23"
        stroke={OG_COLORS.chalk2}
        strokeWidth={1.2}
        strokeOpacity={0.55}
        fill="none"
      />
      <circle
        cx={13}
        cy={13}
        r={4.2}
        stroke={OG_COLORS.chalk2}
        strokeWidth={1.2}
        strokeOpacity={0.55}
        fill="none"
      />
      <circle cx={8.6} cy={14.2} r={3} fill={OG_COLORS.red} />
      <circle cx={17.6} cy={11.4} r={3} fill={OG_COLORS.blue} />
      <circle cx={13} cy={13} r={10} fill="none" stroke={OG_COLORS.chalk} strokeWidth={2.6} />
      <path
        d="M20.6 20.6L28 28"
        stroke={OG_COLORS.marker}
        strokeWidth={4.2}
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}

export function OgFrame({
  kicker,
  logo,
  night = false,
  children,
}: {
  /** The competition and season, top right. */
  kicker: string;
  /** The StatsBomb logo as a data URI. */
  logo: string;
  /** The floodlit night surface instead of the board. */
  night?: boolean;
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
        backgroundColor: night ? OG_COLORS.night0 : OG_COLORS.board,
        ...(night && { backgroundImage: FLOODLIGHT }),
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
          justifyContent: 'flex-end',
          gap: 18,
          height: 46,
          borderTop: `2px solid ${OG_COLORS.line}`,
          paddingTop: 12,
        }}
      >
        <div style={{ display: 'flex', fontSize: 22, color: OG_COLORS.chalk2 }}>
          {strings.footer.attribution}
        </div>
        <img src={logo} alt={strings.footer.logoAlt} width={LOGO_WIDTH} height={LOGO_HEIGHT} />
      </div>
    </div>
  );
}
