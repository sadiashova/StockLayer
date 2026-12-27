import { HttpStatus } from '@nestjs/common';

/**
 * An expected, user-facing error. The message is shown to the user, so it must
 * be clear and must not leak internal details.
 */
export class AppError extends Error {
  constructor(
    readonly status: HttpStatus,
    readonly code: string,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const Errors = {
  validation: (fields: Record<string, string>) =>
    new AppError(HttpStatus.BAD_REQUEST, 'VALIDATION_FAILED', 'Some fields need attention.', fields),
  unauthenticated: () =>
    new AppError(HttpStatus.UNAUTHORIZED, 'AUTH_REQUIRED', 'Please log in to continue.'),
  forbidden: (message = 'You do not have permission to do this.') =>
    new AppError(HttpStatus.FORBIDDEN, 'FORBIDDEN', message),
  /** Used for missing records AND for other tenants' records (rule 3: do not reveal existence). */
  notFound: (what = 'Record') => new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', `${what} not found.`),
  conflict: (code: string, message: string, fields?: Record<string, string>) =>
    new AppError(HttpStatus.CONFLICT, code, message, fields),
  csrf: () =>
    new AppError(
      HttpStatus.FORBIDDEN,
      'CSRF_INVALID',
      'Your session security token is missing or out of date. Refresh the page and try again.',
    ),
};
