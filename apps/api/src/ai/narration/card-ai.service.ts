import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { displayName, TUNABLES, type Card, type Dashboard } from '@scoutlens/shared';
import { CompareService } from '../../compare/compare.service';
import { parseIds } from '../../compare/compare.schemas';
import { DataVersionService } from '../../data/data-version.service';
import { PlayersService } from '../../players/players.service';
import { TeamsService } from '../../teams/teams.service';
import { LlmClient } from '../llm/llm-client';
import {
  NON_NARRATABLE_TYPES,
  buildCardFacts,
  cardEvidence,
  type CardFacts,
  type Subject,
} from './card-facts';
import { KnownNamesService } from './known-names.service';
import { Limiter } from './limiter';
import { confidenceOf, consideredOf, narrate, sentencesOf, type NarrationOutcome } from './narrate';
import { NarrativeCache, isCacheable, narrationKey } from './narrative-cache';
import type { NarrationResult } from './narration.schemas';
import { PROMPT_VERSION, sanitiseUserText, type Feature } from './prompt';

export interface CardRef {
  view: 'player' | 'team' | 'compare';
  id: number;
  /** `compare` only: every compared player's id, comma-separated, starting with `id`. */
  ids?: string | undefined;
  comp?: string | undefined;
  window?: string | undefined;
  card_id: string;
}

/** What Ask-why adds to the shared pipeline: evidence lines, a deterministic answer, a caveat. */
export interface WhyExtension {
  notes: string[];
  template: string;
  corpus: unknown[];
  caveats: string[];
  basis: string;
}

export interface GenerateArgs {
  feature: Feature;
  ref: CardRef;
  question?: string | undefined;
  /** Called with the card's facts so Ask-why can register its cause facts before the prompt is built. */
  extend?: (card: Card, facts: CardFacts) => WhyExtension;
}

const AI_BASIS =
  "Written by AI from this card's figures. Every number and name is substituted from the card, not typed by the model.";
const MAX_DASHBOARDS = 50;

/**
 * Resolves a card, builds its fact registry, and runs the grounded pipeline behind a cache and a
 * concurrency limit.
 *
 * Design position: the card is rebuilt server-side from (view, id, comp, window), never accepted
 * from the client. A client-supplied payload would let anyone have the model "narrate" figures
 * nobody computed, and the Corpus gate would then bless them against that same forged payload.
 * Dashboards are memoised per data version (a small bounded map) so a page asking for eight
 * cards builds its dashboard once, not eight times.
 */
@Injectable()
export class CardAiService {
  private readonly logger = new Logger('CardAi');
  private readonly cache = new NarrativeCache();
  private readonly limiter = new Limiter(TUNABLES.ai.narrationConcurrency.value);
  private readonly dashboards = new Map<string, Promise<Dashboard>>();

  constructor(
    @Inject(PlayersService) private readonly players: PlayersService,
    @Inject(TeamsService) private readonly teams: TeamsService,
    @Inject(CompareService) private readonly compare: CompareService,
    @Inject(LlmClient) private readonly llm: LlmClient,
    @Inject(KnownNamesService) private readonly names: KnownNamesService,
    @Inject(DataVersionService) private readonly dataVersion: DataVersionService,
  ) {}

  async generate(args: GenerateArgs): Promise<NarrationResult> {
    const { ref, feature } = args;
    const dataVersion = await this.dataVersion.get();
    const { card, subject, others } = await this.resolve(ref, dataVersion);
    const facts = buildCardFacts(card, subject);
    registerCompared(facts, card.id, others);
    const question = args.question ? sanitiseUserText(args.question) : undefined;
    const extension = args.extend?.(card, facts);
    const caveats = [...card.caveats, ...(extension?.caveats ?? [])];
    const fallbackText =
      feature === 'ask_why' ? (extension?.template ?? card.insight) : card.insight;

    if (NON_NARRATABLE_TYPES.has(card.type) || !card.has_data || facts.noFigures) {
      const outcome: NarrationOutcome = {
        source: 'deterministic',
        text: fallbackText,
        template: fallbackText,
        facts: [],
        available: this.llm.availability().available,
        reason: 'This card has no written commentary: its content is a map or has no figures.',
        fallback_cause: 'not_applicable',
        attempts: 0,
      };
      return this.result(card, outcome, args, extension, caveats, false, facts);
    }

    const key = narrationKey({
      feature,
      promptVersion: PROMPT_VERSION,
      dataVersion,
      payload: [facts.lines, question ?? null, extension?.notes ?? null],
    });
    const hit = this.cache.get(key);
    if (hit) return this.result(card, hit, args, extension, caveats, true, facts);

    const names = await this.names.get();
    const outcome = await this.limiter.run(() =>
      narrate({
        feature,
        llm: this.llm,
        registry: facts.registry,
        promptData: {
          card: {
            id: card.id,
            title: card.title,
            subtitle: card.subtitle,
            type: card.type,
            caveats: card.caveats,
          },
          facts: facts.lines,
          ...(question ? { question } : {}),
          ...(extension ? { evidenceNotes: extension.notes } : {}),
        },
        evidence: [...cardEvidence(card), ...(extension?.corpus ?? [])],
        names,
        fallbackText,
        ...(feature === 'ask_why'
          ? { maxSentences: TUNABLES.narration.maxSentences.value + 1 }
          : {}),
      }),
    );
    if (outcome.fallback_cause === 'validation' || outcome.fallback_cause === 'grounding') {
      // A rejection is the number to watch on the eval dashboard; log the cause, never the model text.
      this.logger.warn(
        `${feature} for card "${card.id}" rejected (${outcome.fallback_cause}); served the computed text`,
      );
    }
    if (isCacheable(outcome)) this.cache.set(key, outcome);
    return this.result(card, outcome, args, extension, caveats, false, facts);
  }

  private result(
    card: Card,
    outcome: NarrationOutcome,
    args: GenerateArgs,
    extension: WhyExtension | undefined,
    caveats: string[],
    cached: boolean,
    facts: CardFacts,
  ): NarrationResult {
    const ai = outcome.source === 'ai';
    const cited = new Set(outcome.facts.map((f) => f.id));
    return {
      card_id: card.id,
      insight_source: outcome.source,
      insight_basis: ai
        ? AI_BASIS
        : args.feature === 'ask_why'
          ? (extension?.basis ?? 'Computed from the card figures.')
          : card.insight_basis || 'Computed from the card figures.',
      text: outcome.text,
      template: outcome.template,
      facts: outcome.facts,
      // AI text keeps its placeholders so a sentence's citations can be drawn; computed text cites nothing.
      sentences: sentencesOf(ai ? outcome.template : outcome.text),
      considered: consideredOf(facts.lines, cited, facts.subjectFactId),
      ...confidenceOf(facts.lines, cited, facts.subjectFactId),
      caveats,
      available: outcome.available,
      reason: outcome.reason,
      evidenced: ai && outcome.facts.some((f) => f.kind === 'cause'),
      cached,
    };
  }

  private async resolve(
    ref: CardRef,
    dataVersion: string,
  ): Promise<{ card: Card; subject: Subject; others: Subject[] }> {
    const window = ref.window ?? 'last_5';
    const ids = ref.view === 'compare' ? this.compareIds(ref) : null;
    const key = [dataVersion, ref.view, ref.id, ids?.join(',') ?? '', ref.comp ?? '', window].join(
      '|',
    );
    let pending = this.dashboards.get(key);
    if (!pending) {
      pending = ids
        ? this.compare.compare(ids.join(','), ref.comp)
        : ref.view === 'player'
          ? this.players.dashboard(ref.id, ref.comp, window)
          : this.teams.dashboard(ref.id, ref.comp, window);
      this.dashboards.set(key, pending);
      pending.catch(() => this.dashboards.delete(key));
      while (this.dashboards.size > MAX_DASHBOARDS) {
        const oldest = this.dashboards.keys().next().value;
        if (oldest === undefined) break;
        this.dashboards.delete(oldest);
      }
    }
    const dashboard = await pending;
    const card = dashboard.charts.find((c) => c.id === ref.card_id);
    if (!card)
      throw new NotFoundException(`No card "${ref.card_id}" on this ${ref.view} dashboard.`);
    if (ids) {
      // Every compare card echoes the players it read, so the names come from the card, not a second lookup.
      const players = compared(card);
      const [first, ...others] = players;
      if (!first)
        throw new NotFoundException(
          `The "${ref.card_id}" card does not name the compared players.`,
        );
      return { card, subject: first, others };
    }
    const header =
      ref.view === 'player'
        ? await this.players.header(ref.id, ref.comp)
        : await this.teams.header(ref.id, ref.comp);
    // A player is called by the known name ("Sergio Agüero"), not the legal one.
    const name = 'nickname' in header ? displayName(header) : header.name;
    return {
      card,
      subject: { kind: ref.view as 'player' | 'team', id: ref.id, name },
      others: [],
    };
  }

  /** The compared ids of a `compare` request; the schema checks their shape, this checks they start with `id`. */
  private compareIds(ref: CardRef): number[] {
    if (!ref.ids) throw new BadRequestException('A compare narration needs `ids`.');
    const ids = parseIds(ref.ids);
    if (ids[0] !== ref.id) throw new BadRequestException('`ids` must start with `id`.');
    if (new Set(ids).size !== ids.length)
      throw new BadRequestException('ids must all be different players.');
    return ids;
  }
}

/** The players a compare card names in `meta.players`, in the order the API read them. */
function compared(card: Card): Subject[] {
  const players = card.meta['players'];
  if (!Array.isArray(players)) return [];
  return players.flatMap((p: unknown) => {
    const r = p as Record<string, unknown> | null;
    return r && typeof r['player_id'] === 'number' && typeof r['name'] === 'string'
      ? [{ kind: 'player' as const, id: r['player_id'], name: r['name'] }]
      : [];
  });
}

/**
 * On a compare card the "subject" is the first player, so the other players are registered as
 * facts too: the model may then cite any of them by placeholder instead of typing a name the
 * validator would reject. The first line is relabelled so the prompt does not call one player
 * "the player this page is about".
 */
function registerCompared(facts: CardFacts, cardId: string, others: readonly Subject[]): void {
  if (others.length === 0) return;
  const first = facts.lines.find((l) => l.id === facts.subjectFactId);
  if (first) first.label = 'the first player being compared';
  others.forEach((p, i) => {
    const fact = facts.registry.register({
      kind: 'player',
      value: p.name,
      display: p.name,
      entityId: String(p.id),
      evidence: { cardRef: cardId, field: `players[${i + 1}]` },
    });
    facts.lines.splice(i + 1, 0, {
      id: fact.id,
      kind: 'player',
      label: 'another player being compared',
      display: p.name,
    });
  });
}
