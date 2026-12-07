/**
 * One error shape for every failure: `{statusCode, error, message, requestId}`.
 *
 * Design position: a client (and the generated api-client) needs a single parseable error
 * type, and a stack trace or driver message must never leave the process (it leaks file paths
 * and SQL). Unknown errors become a generic 500 and the detail goes to the log, tied to the
 * request by `requestId`.
 */
import {
  Catch,
  HttpException,
  HttpStatus,
  Inject,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { PinoLogger } from 'nestjs-pino';
import { ZodValidationException } from 'nestjs-zod';
import { NotModifiedException } from './not-modified';

export interface ErrorBody {
  statusCode: number;
  error: string;
  message: string;
  requestId: string;
  /** Field-level reasons for a 400 from request validation. */
  issues?: { path: string; message: string }[];
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(@Inject(PinoLogger) private readonly logger: PinoLogger) {
    this.logger.setContext(AllExceptionsFilter.name);
  }

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const res = http.getResponse<Response>();
    const req = http.getRequest<Request & { id?: string | number }>();
    const requestId = String(req.id ?? res.getHeader('x-request-id') ?? 'unknown');

    if (exception instanceof NotModifiedException) {
      res.status(304).end();
      return;
    }

    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR as number;
    let message = 'Internal server error';
    let issues: ErrorBody['issues'];

    if (exception instanceof ZodValidationException) {
      statusCode = 400;
      message = 'Request validation failed';
      const zodError = exception.getZodError() as {
        issues?: { path: PropertyKey[]; message: string }[];
      };
      issues = (zodError.issues ?? []).map((i) => ({
        path: i.path.map(String).join('.'),
        message: i.message,
      }));
    } else if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      // A 5xx HttpException message is internal (e.g. a serialisation failure): keep it out.
      if (statusCode < 500) message = messageOf(exception.getResponse(), exception.message);
    } else if (isExposedClientError(exception)) {
      // body-parser / http-errors (payload too large, malformed JSON).
      statusCode = exception.status;
      message = exception.message;
    }

    if (statusCode >= 500) this.logger.error({ err: exception, requestId }, 'unhandled error');

    const body: ErrorBody = {
      statusCode,
      error: HttpStatus[statusCode]?.replaceAll('_', ' ').toLowerCase() ?? 'error',
      message,
      requestId,
      ...(issues ? { issues } : {}),
    };
    res.status(statusCode).json(body);
  }
}

function messageOf(response: string | object, fallback: string): string {
  if (typeof response === 'string') return response;
  const m = (response as { message?: unknown }).message;
  if (typeof m === 'string') return m;
  if (Array.isArray(m)) return m.join('; ');
  return fallback;
}

function isExposedClientError(e: unknown): e is { status: number; message: string } {
  const x = e as { status?: unknown; expose?: unknown };
  return typeof x?.status === 'number' && x.status >= 400 && x.status < 500 && x.expose === true;
}
