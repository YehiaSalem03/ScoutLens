/**
 * The takedown switch (ADR 0007, docs/DATA_LICENCES.md). With PUBLIC_DEMO=false every route
 * answers 451 with no data, so a request to remove the data is met by one variable and a restart.
 * It is a global guard, not a check in each controller, so a route added later is covered too.
 */
import {
  HttpException,
  Inject,
  Injectable,
  Logger,
  SetMetadata,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import { APP_CONFIG } from '../config/config.module';
import type { Env } from '../config/env';

const ALWAYS_ON = 'scoutlens:always-on';

/** Keeps a route answering when the demo is off; for the health probe, which holds no data. */
export const AlwaysOn = () => SetMetadata(ALWAYS_ON, true);

const UNAVAILABLE_FOR_LEGAL_REASONS = 451;

@Injectable()
export class PublicDemoGuard implements CanActivate {
  constructor(
    @Inject(APP_CONFIG) private readonly env: Env,
    @Inject(Reflector) private readonly reflector: Reflector,
  ) {
    if (!env.PUBLIC_DEMO) {
      new Logger(PublicDemoGuard.name).warn(
        'PUBLIC_DEMO is off: every route but /health answers 451.',
      );
    }
  }

  canActivate(context: ExecutionContext): boolean {
    if (this.env.PUBLIC_DEMO) return true;
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(ALWAYS_ON, targets)) return true;
    context.switchToHttp().getResponse<Response>().setHeader('Cache-Control', 'no-store');
    throw new HttpException('The public demo is switched off.', UNAVAILABLE_FOR_LEGAL_REASONS);
  }
}
