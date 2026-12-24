import { HttpException, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { AllExceptionsFilter } from './all-exceptions.filter.js';
import { Errors } from './app-error.js';

const prismaError = (code: string) =>
  new Prisma.PrismaClientKnownRequestError('db error with secret details', { code, clientVersion: '7.10.1' });

describe('AllExceptionsFilter.toResponse', () => {
  const filter = new AllExceptionsFilter();

  it('passes AppError code, message and fields through', () => {
    const r = filter.toResponse(Errors.validation({ email: 'Enter a valid email address.' }));
    expect(r.status).toBe(400);
    expect(r.body.error).toEqual({ code: 'VALIDATION_FAILED', message: 'Some fields need attention.', fields: { email: 'Enter a valid email address.' } });
  });

  it('maps Prisma "record not found" to 404 and unique violations to 409, without DB details', () => {
    expect(filter.toResponse(prismaError('P2025'))).toMatchObject({ status: 404, body: { error: { code: 'NOT_FOUND' } } });
    const conflict = filter.toResponse(prismaError('P2002'));
    expect(conflict.status).toBe(409);
    expect(JSON.stringify(conflict.body)).not.toContain('secret');
  });

  it('maps Nest HTTP exceptions to stable codes', () => {
    expect(filter.toResponse(new NotFoundException())).toMatchObject({ status: 404, body: { error: { code: 'NOT_FOUND' } } });
    expect(filter.toResponse(new HttpException('Slow down', 429))).toMatchObject({ status: 429, body: { error: { code: 'TOO_MANY_REQUESTS', message: 'Slow down' } } });
    expect(filter.toResponse(new HttpException('boom', 503)).body.error.message).toBe('Something went wrong.');
  });

  it('hides unexpected errors behind a general message', () => {
    const r = filter.toResponse(new Error('connection string postgres://user:pw@host'));
    expect(r.status).toBe(500);
    expect(r.body.error.code).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(r.body)).not.toContain('postgres://');
    expect(filter.toResponse(prismaError('P9999')).status).toBe(500);
  });
});
