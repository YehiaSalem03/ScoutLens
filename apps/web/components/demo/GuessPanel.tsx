'use client';

/** Guess the xG: a slider until the answer is locked in, then the guess drawn beside the truth. */
import { demoStrings as S } from '@/lib/strings-demo';

const G = S.guess;

export function GuessSlider({
  value,
  onChange,
}: {
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block space-y-1">
      <span className="flex items-baseline justify-between gap-3">
        <span className="text-sm text-chalk-2">{G.label}</span>
        <span className="type-display num text-3xl leading-none text-chalk">{G.value(value)}</span>
      </span>
      <input
        type="range"
        min={1}
        max={99}
        value={value}
        aria-valuetext={G.value(value)}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-11 w-full accent-(--handle)"
      />
    </label>
  );
}

/** A magnet on the 0 to 100 line; `below` keeps the two words apart when the figures are close. */
function Mark({
  at,
  label,
  tone,
  below,
}: {
  at: number;
  label: string;
  tone: string;
  below?: boolean;
}) {
  return (
    <span className="absolute top-1/2" style={{ left: `${at}%` }}>
      <span className={`absolute -top-2 -left-2 size-4 rounded-full shadow-magnet ${tone}`} />
      <span
        className={`num absolute text-sm font-bold whitespace-nowrap text-chalk ${below ? 'top-3' : 'bottom-3'} ${at > 70 ? 'right-0' : at < 30 ? 'left-0' : '-translate-x-1/2'}`}
      >
        {label}
      </span>
    </span>
  );
}

export function GuessResult({
  guess,
  xg,
  scorer,
}: {
  guess: number;
  xg: number;
  scorer: string | number;
}) {
  return (
    <div data-testid="guess-result" className="space-y-2">
      <div aria-hidden="true" className="relative mx-2 h-16">
        <span className="absolute inset-x-0 top-1/2 h-0.5 bg-line-strong" />
        <Mark at={guess} label={G.yours(guess)} tone="bg-magnet-blue" />
        <Mark at={xg} label={G.real(xg)} tone="bg-magnet-red" below />
      </div>
      <p className="sr-only">
        {G.yours(guess)}. {G.real(xg)}.
      </p>
      <p className="text-base text-chalk">{G.verdict(guess, xg, scorer)}</p>
    </div>
  );
}
