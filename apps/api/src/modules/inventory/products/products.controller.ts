import {
  Body, Controller, Delete, Get, HttpCode, HttpStatus,
  Param, Patch, Post, Put, Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { RequirePermissions } from '../../../core/auth/access.decorators.js';
import { IdParam } from '../../../core/validation/id-param.pipe.js';
import { ZodValidationPipe } from '../../../core/validation/zod-validation.pipe.js';
import { unitName } from './units.js';
import { ProductsService } from './products.service.js';

// ---------------------------------------------------------------------------
// Inline Zod schemas (shared package can absorb these later)
// ---------------------------------------------------------------------------

const createProductSchema = z.object({
  /** Empty = a SKU like GRO-MIN-0001 is made automatically. */
  sku: z.string().trim().max(100).optional(),
  name: z.string().min(1).max(200),
  description: z.string().max(1000).optional(),
  categoryId: z.string().uuid().nullable().optional(),
  unitLabel: unitName,
  unitFactor: z.number().positive().optional(),
  barcode: z.string().max(100).optional(),
  imageUrl: z.string().url().optional(),
  minStockLevel: z.number().min(0).optional(),
  maxStockLevel: z.number().min(0).optional(),
  hasExpiry: z.boolean().optional(),
  hasBatch: z.boolean().optional(),
});

const updateProductSchema = createProductSchema.partial().extend({ sku: z.string().trim().min(1).max(100).optional() });

const productUnitsSchema = z.object({
  units: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(20),
        /** Base units in one of this unit. The base unit must be the smallest one. */
        factor: z.number().gt(1, 'Must be more than 1: choose the smallest unit as the base unit.').max(1_000_000),
      }),
    )
    .max(10),
});

const productListQuerySchema = z.object({
  search: z.string().optional(),
  categoryId: z.string().uuid().optional(),
  status: z.enum(['ACTIVE', 'INACTIVE', 'DISCONTINUED']).optional(),
  sort: z.enum(['name', 'sku']).default('name'),
  dir: z.enum(['asc', 'desc']).default('asc'),
  page: z.coerce.number().int().min(1).default(1),
  // 200 so the product pickers on the sales, returns, stock and count pages get one full page.
  pageSize: z.coerce.number().int().min(1).max(200).default(20),
});

const createCategorySchema = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().max(500).optional(),
  parentId: z.string().uuid().optional(),
});

export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
export type ProductUnitsInput = z.infer<typeof productUnitsSchema>;
export type ProductListQuery = z.infer<typeof productListQuerySchema>;
export type CreateCategoryInput = z.infer<typeof createCategorySchema>;

// ---------------------------------------------------------------------------
// Controller
// ---------------------------------------------------------------------------

@ApiTags('inventory/products')
@Controller('inventory/products')
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  @Get()
  @RequirePermissions('inventory.read')
  @ApiOperation({ summary: 'List products (search, filter by category/status, paginated)' })
  list(@Query(new ZodValidationPipe(productListQuerySchema)) query: ProductListQuery) {
    return this.products.list(query);
  }

  // Declared before ':id' so "categories" is not read as a product id.
  @Get('categories')
  @RequirePermissions('inventory.read')
  @ApiOperation({ summary: 'List product categories' })
  categories() {
    return this.products.categories();
  }

  @Post('categories')
  @RequirePermissions('inventory.manage')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a product category' })
  createCategory(@Body(new ZodValidationPipe(createCategorySchema)) body: CreateCategoryInput) {
    return this.products.createCategory(body);
  }

  @Get(':id')
  @RequirePermissions('inventory.read')
  @ApiOperation({ summary: 'Get one product with stock balances across all warehouses' })
  get(@Param('id', IdParam()) id: string) {
    return this.products.get(id);
  }

  @Post()
  @RequirePermissions('inventory.manage')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new product in the catalog' })
  create(@Body(new ZodValidationPipe(createProductSchema)) body: CreateProductInput) {
    return this.products.create(body);
  }

  @Patch(':id')
  @RequirePermissions('inventory.manage')
  @ApiOperation({ summary: 'Update product details' })
  update(
    @Param('id', IdParam()) id: string,
    @Body(new ZodValidationPipe(updateProductSchema)) body: UpdateProductInput,
  ) {
    return this.products.update(id, body);
  }

  @Put(':id/units')
  @RequirePermissions('inventory.manage')
  @ApiOperation({ summary: 'Set the bigger units of a product (e.g. carton = 24); replaces the whole list' })
  setUnits(@Param('id', IdParam()) id: string, @Body(new ZodValidationPipe(productUnitsSchema)) body: ProductUnitsInput) {
    return this.products.setUnits(id, body);
  }

  @Patch(':id/status')
  @RequirePermissions('inventory.manage')
  @ApiOperation({ summary: 'Set product status (ACTIVE / INACTIVE / DISCONTINUED)' })
  setStatus(
    @Param('id', IdParam()) id: string,
    @Body(new ZodValidationPipe(z.object({ status: z.enum(['ACTIVE', 'INACTIVE', 'DISCONTINUED']) })))
    body: { status: 'ACTIVE' | 'INACTIVE' | 'DISCONTINUED' },
  ) {
    return this.products.setStatus(id, body.status);
  }

  @Delete(':id')
  @RequirePermissions('inventory.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a product (only if it has no stock movements)' })
  remove(@Param('id', IdParam()) id: string) {
    return this.products.remove(id);
  }
}
