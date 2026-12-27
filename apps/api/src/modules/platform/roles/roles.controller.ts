import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { RolesResponse } from '@stocklayer/shared';
import { CurrentAuth, RequirePermissions } from '../../../core/auth/access.decorators.js';
import type { AuthContext } from '../../../core/context/request-context.js';
import { TenantPrismaService } from '../../../core/tenancy/tenant-prisma.service.js';
import { actorOf } from '../users/users.service.js';
import { canAssignRole } from '../users/role-rules.js';

@ApiTags('roles')
@Controller('roles')
export class RolesController {
  constructor(private readonly tenant: TenantPrismaService) {}

  @Get()
  @RequirePermissions('roles.read')
  @ApiOperation({ summary: 'Roles of the organization with their permissions (the permission matrix)' })
  async list(@CurrentAuth() auth: AuthContext): Promise<RolesResponse> {
    const [roles, permissions] = await Promise.all([
      this.tenant.db.role.findMany({
        orderBy: [{ rank: 'desc' }, { name: 'asc' }],
        include: {
          permissions: { include: { permission: { select: { key: true } } } },
          _count: { select: { users: true } },
        },
      }),
      this.tenant.db.permission.findMany({ orderBy: { key: 'asc' }, select: { key: true, description: true } }),
    ]);
    const actor = actorOf(auth);
    return {
      roles: roles.map((r) => {
        const keys = r.permissions.map((p) => p.permission.key).sort();
        return {
          id: r.id, key: r.key, name: r.name, rank: r.rank, description: r.description, isSystem: r.isSystem,
          permissions: keys, userCount: r._count.users,
          assignable: canAssignRole(actor, { rank: r.rank, permissions: keys }).ok,
        };
      }),
      permissions,
    };
  }
}
