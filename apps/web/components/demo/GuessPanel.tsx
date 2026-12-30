'use client';

/**
 * A guess: a slider until the answer is locked in, then the guess drawn beside the truth. A move's
 * xG, or the points a season's chances were worth.
 */
import { demoStrings as S } from '@/lib/strings-demo';
import type { DemoFacts, GuessRange } from './types';

const G = S.guess;

export interface GuessWords {
  label: string;
  value: (n: number) => string;
  yours: (n: number) => string;
  real: (n: number) => string;
  verdict: (guess: number, answer: number, facts: DemoFacts) => string;
}

export const XG_WORDS: GuessWords = {
  ...G,
  verdict: (guess, xg, facts) => G.verdict(guess, xg, facts['scorer']!),
};

export function GuessSlider({
  value,
  onChange,
  range,
  words,
  answer,
}: {
  value: number;
  onChange: (value: number) => void;
  range: GuessRange;
  words: Pick<GuessWords, 'label' | 'value'>;
  /** The slider is the stop's first answer, so focus starts on it. */
  answer?: boolean;
}) {
  return (
    <label className="block space-y-1">
      <span className="flex items-baseline justify-between gap-3">
        <span className="text-sm text-chalk-2">{words.label}</span>
        <span className="type-display num text-3xl leading-none whitespace-nowrap text-chalk">
          {words.value(value)}
        </span>
      </span>
      <input
        type="range"
        min={range.min}
        max={range.max}
        step={range.step}
        {...(answer ? { 'data-answer': true } : {})}
        value={value}
        aria-valuetext={words.value(value)}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-11 w-full accent-(--handle)"
      />
    </label>
  );
}

/** A magnet on the line, `at` per cent along; `below` keeps the two words apart when close. */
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
  range,
  words,
  facts,
}: {
  guess: number;
  range: GuessRange;
  words: GuessWords;
  facts: DemoFacts;
}) {
  const { answer, min, max } = range;
  // The xG's line runs from nought to a hundred; another line from end to end of its slider.
  const floor = min === 1 ? 0 : min;
  const ceiling = max === 99 && min === 1 ? 100 : max;
  const at = (value: number) => ((value - floor) / (ceiling - floor)) * 100;
  return (
    <div data-testid="guess-result" className="space-y-2">
      <div aria-hidden="true" className="relative mx-2 h-16">
        <span className="absolute inset-x-0 top-1/2 h-0.5 bg-line-strong" />
        <Mark at={at(guess)} label={words.yours(guess)} tone="bg-magnet-blue" />
        <Mark at={at(answer)} label={words.real(answer)} tone="bg-magnet-red" below />
      </div>
      <p className="sr-only">
        {words.yours(guess)}. {words.real(answer)}.
      </p>
      <p className="text-base text-chalk">{words.verdict(guess, answer, facts)}</p>
    </div>
  );
}
