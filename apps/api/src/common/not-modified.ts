import { HttpException } from '@nestjs/common';

/**
 * Thrown by the cache interceptor when `If-None-Match` matches. Nest's router would overwrite a
 * 304 set on the response with the route's 200 and then try to send a body, so the conditional
 * response goes through the exception filter, which ends it with no body.
 */
export class NotModifiedException extends HttpException {
  constructor() {
    super('Not Modified', 304);
  }
}
