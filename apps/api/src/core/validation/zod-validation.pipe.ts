import { PipeTransform } from '@nestjs/common';
import { zodFieldErrors } from '@stocklayer/shared';
import type { z } from 'zod';
import { Errors } from '../errors/app-error.js';

/**
 * Validates and cleans input with a Zod schema from packages/shared.
 * Unknown fields are dropped (Zod objects strip them), so a client cannot
 * sneak in extra fields such as `organizationId` or `isSuperAdmin`.
 *
 *   @Body(new ZodValidationPipe(registerSchema)) body: RegisterInput
 */
export class ZodValidationPipe<S extends z.ZodType> implements PipeTransform<unknown, z.infer<S>> {
  constructor(private readonly schema: S) {}

  transform(value: unknown): z.infer<S> {
    const result = this.schema.safeParse(value);
    if (!result.success) throw Errors.validation(zodFieldErrors(result.error));
    return result.data;
  }
}
