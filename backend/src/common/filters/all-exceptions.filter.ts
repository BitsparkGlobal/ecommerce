import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import type { RequestWithCorrelation } from '../middleware/correlation-id.middleware';
import { redactString } from '../utils/redact.util';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const response = context.getResponse<Response>();
    const request = context.getRequest<RequestWithCorrelation>();

    const isHttpException = exception instanceof HttpException;
    const status = isHttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;

    let message: string | string[] = 'Internal server error';
    if (isHttpException) {
      const payload = exception.getResponse();
      if (typeof payload === 'string') {
        message = payload;
      } else if (typeof payload === 'object' && payload !== null && 'message' in payload) {
        const raw = (payload as { message?: unknown }).message;
        if (typeof raw === 'string' || Array.isArray(raw)) {
          message = raw as string | string[];
        }
      }
    }

    const sanitizedLogMessage =
      exception instanceof Error ? redactString(exception.message) : 'Unexpected non-error thrown';

    if (status >= 500) {
      this.logger.error(
        JSON.stringify({
          event: 'unhandled_exception',
          requestId: request.correlationId ?? 'unknown',
          method: request.method,
          path: request.originalUrl?.split('?')[0] ?? request.url,
          statusCode: status,
          error: sanitizedLogMessage,
        }),
      );
    }

    const isProduction = process.env.NODE_ENV === 'production';

    response.status(status).json({
      statusCode: status,
      message: isProduction && status >= 500 ? 'Internal server error' : message,
      requestId: request.correlationId ?? undefined,
      timestamp: new Date().toISOString(),
    });
  }
}
