import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Response } from 'express';
import type { ApiErrorBody } from '@stocklayer/shared';
import { Prisma } from '../../generated/prisma/client.js';
import { RequestContext } from '../context/request-context.js';
import { AppError } from './app-error.js';

/**
 * Turns every error into the same JSON shape: { error: { code, message, fields? }, requestId }.
 * Unexpected errors are logged with the request id and the user only sees a
 * general message (no stack traces, SQL or connection details).
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Errors');

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    const requestId = RequestContext.store()?.requestId;
    const { status, body } = this.toResponse(exception);

    if (status >= 500) {
      this.logger.error(
        `[${requestId ?? '-'}] ${exception instanceof Error ? exception.stack : String(exception)}`,
      );
    }
    res.status(status).json({ ...body, requestId } satisfies ApiErrorBody);
  }

  toResponse(exception: unknown): { status: number; body: ApiErrorBody } {
    if (exception instanceof AppError) {
      return {
        status: exception.status,
        body: { error: { code: exception.code, message: exception.message, fields: exception.fields } },
      };
    }
    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2025') {
        return { status: 404, body: { error: { code: 'NOT_FOUND', message: 'Record not found.' } } };
      }
      if (exception.code === 'P2002') {
        return {
          status: 409,
          body: { error: { code: 'ALREADY_EXISTS', message: 'A record with these details already exists.' } },
        };
      }
    }
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const codes: Record<number, string> = {
        400: 'BAD_REQUEST', 401: 'AUTH_REQUIRED', 403: 'FORBIDDEN', 404: 'NOT_FOUND',
        405: 'METHOD_NOT_ALLOWED', 413: 'PAYLOAD_TOO_LARGE', 429: 'TOO_MANY_REQUESTS',
      };
      const message =
        status === 404 ? 'The requested resource was not found.' : status < 500 ? exception.message : 'Something went wrong.';
      return { status, body: { error: { code: codes[status] ?? 'HTTP_ERROR', message } } };
    }
    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      body: {
        error: {
          code: 'INTERNAL_ERROR',
          message: 'Something went wrong on our side. Please try again. If it keeps happening, share the request id with support.',
        },
      },
    };
  }
}
