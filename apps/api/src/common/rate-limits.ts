/**
 * The two request limits, both counted per client address.
 *
 * Design position: `default` counts a minute. The web server renders every page from one address,
 * so behind a proxy its own requests (no X-Forwarded-For) get a much larger limit than a
 * visitor's. `aiDay` counts the questions a person asks the AI: one count over every marked
 * route, so switching route does not buy more. The throttler checks the shorter window first, so
 * a request refused for speed does not use up a daily question.
 */
import { SetMetadata, type ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import type { ThrottlerModuleOptions } from '@nestjs/throttler';
import type { Request } from 'express';
import { CHAT_LIMITS } from '../ai/limits';
import type { Env } from '../config/env';

const AI_QUESTION = 'scoutlens:ai-question';
const AI_DAY_KEY = 'ai-day:';
const ONE_MINUTE_MS = 60_000;
const ONE_DAY_MS = 86_400_000;

/** Marks a route that spends model calls on a visitor's question; card commentary is not one. */
export const AiQuestion = () => SetMetadata(AI_QUESTION, true);

const NO_MODEL_NEEDED = Symbol('scoutlens:no-model-needed');
type Marked = Request & { [NO_MODEL_NEEDED]?: boolean };

/** Set before the guards run, on a question a saved answer covers: it costs no daily question. */
export function markNoModelNeeded(req: Request): void {
  (req as Marked)[NO_MODEL_NEEDED] = true;
}

const needsNoModel = (context: ExecutionContext): boolean =>
  context.switchToHttp().getRequest<Marked>()[NO_MODEL_NEEDED] === true;

/** A model route's limit a minute. A saved answer makes no model call, so it gets more room. */
export const modelLimit =
  (perMinute: number) =>
  (context: ExecutionContext): number =>
    needsNoModel(context) ? Math.max(perMinute, CHAT_LIMITS.savedPerMin.value) : perMinute;

function isOwnWebRequest(env: Env, context: ExecutionContext): boolean {
  const req = context.switchToHttp().getRequest<Request>();
  return env.TRUST_PROXY && req.headers['x-forwarded-for'] === undefined;
}

export function throttlerOptions(env: Env, reflector: Reflector): ThrottlerModuleOptions {
  return {
    errorMessage: (_context, detail) =>
      detail.key.startsWith(AI_DAY_KEY)
        ? `You have reached the limit of ${detail.limit} AI questions a day. Try again tomorrow. Every figure and chart still works.`
        : 'Too many requests in a short time. Wait a minute and try again.',
    throttlers: [
      {
        name: 'default',
        ttl: ONE_MINUTE_MS,
        limit: (context) =>
          isOwnWebRequest(env, context)
            ? env.RATE_LIMIT_SSR_PER_MIN
            : env.RATE_LIMIT_DEFAULT_PER_MIN,
      },
      {
        name: 'aiDay',
        ttl: ONE_DAY_MS,
        // No block on top: each question frees its place 24 hours after it was asked.
        blockDuration: 0,
        limit: env.AI_QUESTIONS_PER_DAY_PER_IP,
        // With the AI off, describe search still answers by rules, which cost nothing to count.
        skipIf: (context) =>
          !env.AI_ENABLED ||
          needsNoModel(context) ||
          !reflector.getAllAndOverride<boolean>(AI_QUESTION, [
            context.getHandler(),
            context.getClass(),
          ]),
        generateKey: (_context, tracker) => `${AI_DAY_KEY}${tracker}`,
      },
    ],
  };
}
