import { HttpStatus } from '@nestjs/common';
import type { Response } from 'express';
import type { PrismaService } from '../core/prisma/prisma.service.js';
import { HealthController } from './health.controller.js';

function makeResponse() {
  return { status: vi.fn() } as unknown as Response & { status: ReturnType<typeof vi.fn> };
}

describe('HealthController', () => {
  it('reports ok when the database answers', async () => {
    const prisma = { $queryRaw: vi.fn().mockResolvedValue([{ '?column?': 1 }]) };
    const controller = new HealthController(prisma as unknown as PrismaService);
    const res = makeResponse();

    const result = await controller.check(res);

    expect(result.status).toBe('ok');
    expect(result.database).toBe('up');
    expect(res.status).not.toHaveBeenCalled();
  });

  it('reports 503 and database "down" when the database fails, without leaking the error', async () => {
    const prisma = { $queryRaw: vi.fn().mockRejectedValue(new Error('password authentication failed for user "postgres"')) };
    const controller = new HealthController(prisma as unknown as PrismaService);
    const res = makeResponse();

    const result = await controller.check(res);

    expect(result).toMatchObject({ status: 'error', database: 'down' });
    expect(JSON.stringify(result)).not.toContain('password');
    expect(res.status).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
  });
});
