import { ParseUUIDPipe } from '@nestjs/common';
import { Errors } from '../errors/app-error.js';

/** Validates an :id route parameter. A malformed id is just "not found" (404), like a missing one. */
export const IdParam = () => new ParseUUIDPipe({ exceptionFactory: () => Errors.notFound() });
