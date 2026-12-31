import { CallHandler, ExecutionContext, Injectable, Logger, NestInterceptor } from '@nestjs/common';
import type { Response } from 'express';
import { Observable, tap } from 'rxjs';
import type { RequestWithCorrelation } from '../middleware/correlation-id.middleware';

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const http = context.switchToHttp();
    const request = http.getRequest<RequestWithCorrelation>();
    const response = http.getResponse<Response>();
    const startedAt = Date.now();
    const method = request.method;
    const path = request.originalUrl?.split('?')[0] ?? request.url;
    const requestId = request.correlationId ?? 'unknown';

    return next.handle().pipe(
      tap({
        next: () => {
          const durationMs = Date.now() - startedAt;
          this.logger.log(
            JSON.stringify({
              event: 'http_request',
              requestId,
              method,
              path,
              statusCode: response.statusCode,
              durationMs,
            }),
          );
        },
        error: () => {
          const durationMs = Date.now() - startedAt;
          this.logger.warn(
            JSON.stringify({
              event: 'http_request_error',
              requestId,
              method,
              path,
              statusCode: response.statusCode,
              durationMs,
            }),
          );
        },
      }),
    );
  }
}
