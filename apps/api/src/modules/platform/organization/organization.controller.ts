import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { updateOrganizationSchema, type OrderTaxResponse, type OrganizationResponse, type UpdateOrganizationInput } from '@stocklayer/shared';
import { AuditService } from '../../../core/audit/audit.service.js';
import { RequirePermissions } from '../../../core/auth/access.decorators.js';
import { currentTaxRate } from '../../../core/tax/order-tax.js';
import { Errors } from '../../../core/errors/app-error.js';
import { TenantPrismaService } from '../../../core/tenancy/tenant-prisma.service.js';
import { ZodValidationPipe } from '../../../core/validation/zod-validation.pipe.js';

@ApiTags('organization')
@Controller('organization')
export class OrganizationController {
  constructor(
    private readonly tenant: TenantPrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @RequirePermissions('org.settings.read')
  @ApiOperation({ summary: 'The logged-in organization and its settings' })
  async get(): Promise<OrganizationResponse> {
    return this.load();
  }

  /** Sales and purchasing staff may not read all settings, but their order forms show the tax. */
  @Get('order-tax')
  @RequirePermissions('dashboard.read')
  @ApiOperation({ summary: 'Tax rate for new orders (0 when tax is off)' })
  async orderTax(): Promise<OrderTaxResponse> {
    return { taxRatePercent: await currentTaxRate(this.tenant.db) };
  }

  @Patch()
  @RequirePermissions('org.settings.update')
  @ApiOperation({ summary: 'Update the organization name and settings (currency, timezone, tax, ...)' })
  async update(@Body(new ZodValidationPipe(updateOrganizationSchema)) body: UpdateOrganizationInput): Promise<OrganizationResponse> {
    const before = await this.load();
    await this.audit.track({ action: 'organization.settings.update', entityType: 'Organization', entityId: before.id }, () =>
      this.tenant.db.$transaction(async (tx) => {
        await tx.organization.update({ where: { id: before.id }, data: { name: body.name } });
        await tx.organizationSettings.update({
          where: { organizationId: before.id },
          data: { ...body.settings, taxRegistrationNo: body.settings.taxRegistrationNo ?? null },
        });
      }),
    );
    return this.load();
  }

  private async load(): Promise<OrganizationResponse> {
    const org = await this.tenant.db.organization.findFirst({ include: { settings: true } });
    if (!org?.settings) throw Errors.notFound('Organization');
    const s = org.settings;
    return {
      id: org.id, name: org.name, email: org.email, businessType: org.businessType, status: org.status,
      createdAt: org.createdAt.toISOString(),
      settings: {
        currency: s.currency, timezone: s.timezone, dateFormat: s.dateFormat, taxEnabled: s.taxEnabled,
        taxRatePercent: Number(s.taxRatePercent), pricesIncludeTax: s.pricesIncludeTax,
        taxRegistrationNo: s.taxRegistrationNo, defaultUnit: s.defaultUnit,
      },
    };
  }
}
