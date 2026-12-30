/** The demo's result card: the pick and the guess inside the shared frame, with its attribution. */
import type { Result } from '@/lib/demo/result';
import { OgFrame } from './frame';
import { nameSize, renderPreview } from './images';
import { OG_COLORS } from './theme';
import { demoStrings as S } from '@/lib/strings-demo';

/** Each job's magnet, as on the opening card. */
const MAGNET = { scout: OG_COLORS.red, analyst: OG_COLORS.blue, fan: OG_COLORS.yellow };

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', width: 250, gap: 2 }}>
      <div style={{ display: 'flex', fontSize: 50, fontWeight: 800, lineHeight: 1.05 }}>
        {value}
      </div>
      <div style={{ display: 'flex', fontSize: 22, color: OG_COLORS.chalk2 }}>{label}</div>
    </div>
  );
}

export function ResultImage({ r, logo }: { r: Result; logo: string }) {
  return (
    <OgFrame kicker={S.result.kicker(r.job, r.title)} logo={logo} night>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          width: '100%',
          gap: r.large ? 26 : 40,
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', fontSize: 28, color: OG_COLORS.marker }}>{r.heading}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
            <div
              style={{
                display: 'flex',
                width: 40,
                height: 40,
                borderRadius: 20,
                background: MAGNET[r.query.route],
              }}
            />
            <div
              style={{
                display: 'flex',
                fontSize: nameSize(r.name, r.large ? 120 : 76),
                fontWeight: 800,
              }}
            >
              {r.name}
            </div>
          </div>
          <div style={{ display: 'flex', fontSize: 28, color: OG_COLORS.chalk2 }}>{r.sub}</div>
        </div>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            borderTop: `2px solid ${OG_COLORS.line}`,
            paddingTop: 22,
          }}
        >
          {r.figures.map((f) => (
            <Figure key={f.label} {...f} />
          ))}
          {r.guess && <Figure {...r.guess} />}
        </div>
      </div>
    </OgFrame>
  );
}

export function renderResult(load: () => Promise<Result | null>): Promise<Response> {
  return renderPreview(load, (r, logo) => <ResultImage r={r} logo={logo} />);
}
