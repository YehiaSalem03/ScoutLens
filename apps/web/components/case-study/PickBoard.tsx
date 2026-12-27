'use client';

/**
 * The pick board's interactive layer: a switch between the lists and one button per player, which
 * shows the player on hover, focus or tap. The lanes and the hit line behind are server drawn and
 * passed in; positions and every word arrive as plain data (see pick-board-data.ts), so neither
 * the study nor the case study's copy is downloaded.
 *
 * Design position: each player has one button, moved by CSS between the flat place (from `lg`) and
 * the upright one, so a player on two lists stays put when the list changes.
 */
import Link from 'next/link';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { cn } from '@/components/ui/cn';
import { initialsOf } from '@/components/ui/MagnetToken';
import type { PickBoardData, PickMagnet } from './pick-board-data';
import type { ListRule } from './story';

export function PickBoard({ data, children }: { data: PickBoardData; children: ReactNode }) {
  const [rule, setRule] = useState<ListRule>(data.lists[0]!.rule);
  const [open, setOpen] = useState<number | null>(null);
  // The hero's link to the combined list lands here, so the board must show that list.
  const { combinedAnchor } = data;
  const hasCombined = data.lists.some((l) => l.rule === 'combined');
  useEffect(() => {
    if (!hasCombined) return;
    const show = () => {
      if (window.location.hash !== `#${combinedAnchor}`) return;
      setRule('combined');
      setOpen(null);
    };
    // A second click on the link changes no hash, so the link itself is watched too.
    const clicked = (e: MouseEvent) => {
      if ((e.target as Element).closest?.(`a[href="#${combinedAnchor}"]`)) setTimeout(show);
    };
    show();
    window.addEventListener('hashchange', show);
    document.addEventListener('click', clicked);
    return () => {
      window.removeEventListener('hashchange', show);
      document.removeEventListener('click', clicked);
    };
  }, [combinedAnchor, hasCombined]);
  const shown = data.magnets.filter((m) => m.ranks[rule] !== undefined);
  const list = data.lists.find((l) => l.rule === rule)!;
  const nudged = shown.some((m) => m.nudged);

  return (
    <div className="space-y-3">
      <fieldset>
        <legend className="mb-1 text-sm font-semibold text-chalk">{data.switchLabel}</legend>
        <div className="flex flex-wrap gap-2">
          {data.lists.map((l) => (
            <label
              key={l.rule}
              className="flex min-h-11 cursor-pointer items-center rounded-ctl border border-line-strong bg-slate px-3 text-sm font-medium text-chalk has-checked:border-marker has-checked:bg-marker has-checked:text-marker-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-3 has-focus-visible:outline-magnet-blue"
            >
              <input
                type="radio"
                name="case-study-list"
                value={l.rule}
                checked={rule === l.rule}
                onChange={() => {
                  setRule(l.rule);
                  setOpen(null);
                }}
                className="sr-only"
              />
              {l.label}{' '}
              {l.tag && (
                <span className="ml-2 rounded-full border border-current px-2 text-sm font-normal">
                  {l.tag}
                </span>
              )}
            </label>
          ))}
        </div>
      </fieldset>
      <p aria-live="polite" className="text-sm text-chalk-2">
        {list.note} {data.hitLineNote}
      </p>
      <div
        data-part="pick-board"
        className="relative mx-auto aspect-(--upright) w-full max-w-md lg:mt-8 lg:aspect-(--flat) lg:max-w-none"
        style={
          {
            '--upright': `${data.upright.width} / ${data.upright.height}`,
            '--flat': `${data.flat.width} / ${data.flat.height}`,
          } as CSSProperties
        }
      >
        {children}
        {shown.map((m) => (
          <Magnet
            key={m.id}
            magnet={m}
            data={data}
            rule={rule}
            picked={m.ranks.scoutlens !== undefined}
            open={open === m.id}
            onOpen={() => setOpen(m.id)}
            onClose={() => setOpen((id) => (id === m.id ? null : id))}
          />
        ))}
      </div>
      {nudged && <p className="hidden text-sm text-chalk-2 lg:block">{data.nudgedNote}</p>}
      {list.sources && (
        <div data-part="sources" className="grid gap-3 border-t-2 border-line pt-3 md:grid-cols-3">
          {list.sources.map((s) => (
            <Names key={s.title} title={s.title} names={s.names} empty={data.none} />
          ))}
        </div>
      )}
      <div className="grid gap-3 border-t-2 border-line pt-3 md:grid-cols-2">
        <Names title={data.benchLabel} names={list.bench} empty={data.none} />
        {list.notScored.length > 0 && (
          <Names title={data.notScoredLabel} names={list.notScored} empty={data.none} />
        )}
      </div>
    </div>
  );
}

function Names({ title, names, empty }: { title: string; names: string[]; empty: string }) {
  return (
    <div>
      <h4 className="text-sm font-semibold text-chalk">{title}</h4>
      {names.length === 0 ? (
        <p className="text-sm text-chalk-2">{empty}</p>
      ) : (
        <ul className="mt-1 flex flex-wrap gap-2">
          {names.map((name, i) => (
            <li
              key={`${name}-${i}`}
              className="rounded-token border border-line-strong px-2.5 py-0.5 text-sm text-chalk"
            >
              {name}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Magnet({
  magnet,
  data,
  rule,
  picked,
  open,
  onOpen,
  onClose,
}: {
  magnet: PickMagnet;
  data: PickBoardData;
  /** The list on show. */
  rule: ListRule;
  picked: boolean;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // A tap outside closes it; a touch screen does not always move focus, so blur is not enough.
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open, onClose]);

  const { flat, upright } = magnet;
  const id = `pick-${magnet.id}`;
  return (
    <div
      ref={ref}
      data-part="pick"
      data-player={magnet.id}
      className={cn(
        'absolute top-(--uy) left-(--ux) size-11 -translate-x-1/2 -translate-y-1/2 lg:top-(--y) lg:left-(--x)',
        open && 'z-20',
      )}
      style={
        {
          '--x': `${flat.x}%`,
          '--y': `${flat.y}%`,
          '--ux': `${upright.x}%`,
          '--uy': `${upright.y}%`,
        } as CSSProperties
      }
      onPointerEnter={(e) => e.pointerType === 'mouse' && onOpen()}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse' && !ref.current?.contains(document.activeElement)) onClose();
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) onClose();
      }}
    >
      <button
        type="button"
        aria-label={magnet.label}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onFocus={onOpen}
        onClick={onOpen}
        data-tone={picked ? 'red' : 'blue'}
        data-hit={magnet.hit}
        className={cn(
          'grid size-11 cursor-pointer place-items-center rounded-token text-sm font-semibold',
          magnet.hit
            ? 'text-magnet-ink shadow-[0_0_0_3px_var(--magnet-yellow)]'
            : 'border-[3px] bg-board text-chalk',
          picked
            ? magnet.hit
              ? 'bg-magnet-red'
              : 'border-magnet-red'
            : magnet.hit
              ? 'bg-magnet-blue'
              : 'border-magnet-blue',
        )}
      >
        {/* Drawn by CSS: as text, the initials would be a visible label that the name lacks. */}
        <span
          aria-hidden="true"
          data-initials={initialsOf(magnet.name)}
          className="before:content-[attr(data-initials)]"
        />
      </button>
      {open && (
        <div
          id={id}
          role="group"
          aria-label={magnet.name}
          className={cn(
            'absolute z-20 w-48',
            upright.x > 50 ? 'right-0' : 'left-0',
            flat.x > 50 ? 'lg:right-0 lg:left-auto' : 'lg:right-auto lg:left-0',
            upright.y > 70 ? 'bottom-full pb-1' : 'top-full pt-1',
            flat.y > 55
              ? 'lg:top-auto lg:bottom-full lg:pt-0 lg:pb-1'
              : 'lg:top-full lg:bottom-auto lg:pt-1 lg:pb-0',
          )}
        >
          <div className="space-y-1 rounded-board border border-line-strong bg-slate p-3 text-sm text-chalk shadow-magnet">
            <p className="font-semibold">{magnet.name}</p>
            {magnet.team && <p className="text-chalk-2">{magnet.team}</p>}
            <p className="font-semibold">{magnet.hit ? data.hit : data.miss}</p>
            <p>{magnet.percentile}</p>
            {rule === 'combined' && magnet.source && <p>{magnet.source}</p>}
            <ul className="text-chalk-2">
              {/* The combined list's place is its own order, so it shows only with that list. */}
              {Object.entries(magnet.ranks)
                .filter(([list]) => list !== 'combined' || rule === 'combined')
                .map(([list, line]) => (
                  <li key={list}>{line}</li>
                ))}
            </ul>
            <Link href={magnet.href} className="inline-flex min-h-11 items-center underline">
              {data.profile}
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
