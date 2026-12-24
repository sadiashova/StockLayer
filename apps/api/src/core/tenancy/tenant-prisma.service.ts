import { Injectable } from '@nestjs/common';
import { RequestContext } from '../context/request-context.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { scopeArgs, TenantScopeError } from './scope-args.js';

function buildTenantClient(prisma: PrismaService) {
  return prisma.$extends({
    name: 'tenant-scope',
    query: {
      $allModels: {
        $allOperations({ model, operation, args, query }) {
          // The organization comes ONLY from the verified session (rule 1).
          const organizationId = RequestContext.auth()?.organizationId;
          return query(scopeArgs(model, operation, args as Record<string, unknown>, organizationId) as typeof args);
        },
      },
    },
  });
}

export type TenantClient = ReturnType<typeof buildTenantClient>;

/**
 * THE way feature code reads and writes tenant data (rule 2).
 *
 *   constructor(private readonly tenant: TenantPrismaService) {}
 *   this.tenant.db.user.findMany()            // only the logged-in organization's users
 *   this.tenant.db.user.findUnique({ where: { id } })   // null if the id belongs to another tenant
 *   this.tenant.db.$transaction(async (tx) => { ... })  // tx is scoped too
 *
 * Do not inject PrismaService in feature code; it is for platform internals
 * (sessions, login, Super Admin) only.
 */
@Injectable()
export class TenantPrismaService {
  readonly db: TenantClient;

  constructor(prisma: PrismaService) {
    this.db = buildTenantClient(prisma);
  }
}

/** The `tx` inside `this.tenant.db.$transaction(async (tx) => ...)`: tenant-scoped too. */
export type TenantTx = Parameters<Extract<Parameters<TenantClient['$transaction']>[0], (...args: never[]) => unknown>>[0];

/**
 * The logged-in organization's id (from the verified session only).
 * Prisma's types ask for `organizationId` on create; pass this. The tenant
 * client would set the same value anyway and overrides anything else.
 *
 *   this.tenant.db.product.create({ data: { organizationId: currentOrganizationId(), sku, name } })
 */
export function currentOrganizationId(): string {
  const id = RequestContext.auth()?.organizationId;
  if (!id) throw new TenantScopeError('Tenant context missing: no logged-in organization.');
  return id;
}
