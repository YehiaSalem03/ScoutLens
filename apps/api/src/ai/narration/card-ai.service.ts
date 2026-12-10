import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { TUNABLES, type Card, type Dashboard } from '@scoutlens/shared';
import { DataVersionService } from '../../data/data-version.service';
import { PlayersService } from '../../players/players.service';
import { TeamsService } from '../../teams/teams.service';
import { LlmClient } from '../llm/llm-client';
import { NON_NARRATABLE_TYPES, buildCardFacts, cardEvidence, type CardFacts, type Subject } from './card-facts';
import { KnownNamesService } from './known-names.service';
import { Limiter } from './limiter';
import { confidenceOf, consideredOf, narrate, sentencesOf, type NarrationOutcome } from './narrate';
import { NarrativeCache, isCacheable, narrationKey } from './narrative-cache';
import type { NarrationResult } from './narration.schemas';
import { PROMPT_VERSION, sanitiseUserText, type Feature } from './prompt';

export interface CardRef {
  view: 'player' | 'team';
  id: number;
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

const AI_BASIS = "Written by AI from this card's figures. Every number and name is substituted from the card, not typed by the model.";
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
    @Inject(LlmClient) private readonly llm: LlmClient,
    @Inject(KnownNamesService) private readonly names: KnownNamesService,
    @Inject(DataVersionService) private readonly dataVersion: DataVersionService,
  ) {}

  async generate(args: GenerateArgs): Promise<NarrationResult> {
    const { ref, feature } = args;
    const dataVersion = await this.dataVersion.get();
    const { card, subject } = await this.resolve(ref, dataVersion);
    const facts = buildCardFacts(card, subject);
    const question = args.question ? sanitiseUserText(args.question) : undefined;
    const extension = args.extend?.(card, facts);
    const caveats = [...card.caveats, ...(extension?.caveats ?? [])];
    const fallbackText = feature === 'ask_why' ? (extension?.template ?? card.insight) : card.insight;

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
          card: { id: card.id, title: card.title, subtitle: card.subtitle, type: card.type, caveats: card.caveats },
          facts: facts.lines,
          ...(question ? { question } : {}),
          ...(extension ? { evidenceNotes: extension.notes } : {}),
        },
        evidence: [...cardEvidence(card), ...(extension?.corpus ?? [])],
        names,
        fallbackText,
        ...(feature === 'ask_why' ? { maxSentences: TUNABLES.narration.maxSentences.value + 1 } : {}),
      }),
    );
    if (outcome.fallback_cause === 'validation' || outcome.fallback_cause === 'grounding') {
      // A rejection is the number to watch on the eval dashboard; log the cause, never the model text.
      this.logger.warn(`${feature} for card "${card.id}" rejected (${outcome.fallback_cause}); served the computed text`);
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

  private async resolve(ref: CardRef, dataVersion: string): Promise<{ card: Card; subject: Subject }> {
    const window = ref.window ?? 'last_5';
    const key = [dataVersion, ref.view, ref.id, ref.comp ?? '', window].join('|');
    let pending = this.dashboards.get(key);
    if (!pending) {
      pending = ref.view === 'player' ? this.players.dashboard(ref.id, ref.comp, window) : this.teams.dashboard(ref.id, ref.comp, window);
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
    if (!card) throw new NotFoundException(`No card "${ref.card_id}" on this ${ref.view} dashboard.`);
    const header = ref.view === 'player' ? await this.players.header(ref.id, ref.comp) : await this.teams.header(ref.id, ref.comp);
    return { card, subject: { kind: ref.view, id: ref.id, name: header.name } };
  }
}
