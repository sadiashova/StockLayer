import { Injectable } from '@nestjs/common';
import { roundMoney } from '@stocklayer/shared';
import { AuditService } from '../../core/audit/audit.service.js';
import { Errors } from '../../core/errors/app-error.js';
import type { ReportInput } from '../../core/reports/report.service.js';
import { TenantPrismaService, currentOrganizationId, type TenantClient, type TenantTx } from '../../core/tenancy/tenant-prisma.service.js';
import { toBaseQuantities } from '../inventory/products/units.js';
import { lockDocument, lockProducts, nextDocumentNumber } from '../inventory/stock/locks.js';
import { StockService } from '../inventory/stock/stock.service.js';
import { calculateWacAfterPurchaseReturn } from './costing.service.js';
import { receiptAmounts } from './supplier-account.js';
import type { CreatePaymentInput, CreatePurchaseReturnInput, PaymentListQuery } from './procurement.schemas.js';

export const r2 = roundMoney;

export interface SupplierBalance {
  received: number;
  returned: number;
  paid: number;
  /** received - returned - paid. Below 0 = the supplier owes us (credit). */
  owed: number;
}

/**
 * SUPPLIER ACCOUNTS (Member 3): payments and goods sent back (decisions D93, D94, D95).
 * What is owed is always calculated, never stored:
 *   goods received (quantity x real cost) - goods sent back - payments that are not voided.
 * Received and sent-back goods count WITH the tax rate saved on their purchase order (D95).
 * Payments and purchase returns both lock the supplier row first, so two of them at the
 * same moment run one after the other and the second one sees the new amount.
 */
@Injectable()
export class PayablesService {
  constructor(
    private readonly tenant: TenantPrismaService,
    private readonly stock: StockService,
    private readonly audit: AuditService,
  ) {}

  /** Amounts per supplier, or of one supplier. */
  async balances(db: TenantClient | TenantTx = this.tenant.db, supplierId?: string): Promise<Map<string, SupplierBalance>> {
    const [receipts, payments] = await Promise.all([
      this.receipts(db, supplierId),
      db.supplierPayment.groupBy({ by: ['supplierId'], where: { voidedAt: null, ...(supplierId ? { supplierId } : {}) }, _sum: { amount: true } }),
    ]);
    const out = new Map<string, SupplierBalance>();
    const of = (id: string) => {
      let b = out.get(id);
      if (!b) out.set(id, (b = { received: 0, returned: 0, paid: 0, owed: 0 }));
      return b;
    };
    for (const { grn, amounts } of receipts) {
      const b = of(grn.purchaseOrder.supplierId);
      b.received += amounts.received.total;
      for (const r of amounts.returns) b.returned += r.total;
    }
    for (const p of payments) of(p.supplierId).paid += Number(p._sum.amount ?? 0);
    for (const b of out.values()) {
      b.received = r2(b.received);
      b.returned = r2(b.returned);
      b.paid = r2(b.paid);
      b.owed = r2(b.received - b.returned - b.paid);
    }
    return out;
  }

  /** Goods receipts with their amounts; the balance and the statement both use these, so they always agree. */
  private async receipts(db: TenantClient | TenantTx, supplierId?: string) {
    const line = { select: { quantity: true, unitCost: true } };
    const rows = await db.goodsReceiptNote.findMany({
      where: supplierId ? { purchaseOrder: { supplierId } } : {},
      select: {
        grnNumber: true, receivedAt: true,
        purchaseOrder: { select: { poNumber: true, supplierId: true, taxRatePercent: true } },
        costLayers: { where: { source: 'GRN' }, select: { receivedQty: true, unitCost: true } },
        returns: { select: { id: true, returnNumber: true, createdAt: true, reason: true, items: line } },
      },
    });
    return rows.map((grn) => ({
      grn,
      amounts: receiptAmounts({
        taxRatePercent: Number(grn.purchaseOrder.taxRatePercent),
        lines: grn.costLayers.map((l) => ({ quantity: Number(l.receivedQty), unitCost: Number(l.unitCost) })),
        returns: grn.returns.map((r) => ({ id: r.id, at: r.createdAt, lines: r.items.map((i) => ({ quantity: Number(i.quantity), unitCost: Number(i.unitCost) })) })),
      }),
    }));
  }

  async payables() {
    const [suppliers, balances] = await Promise.all([
      this.tenant.db.supplier.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true, isActive: true } }),
      this.balances(),
    ]);
    const items = suppliers.map((s) => ({ supplierId: s.id, name: s.name, isActive: s.isActive, ...(balances.get(s.id) ?? { received: 0, returned: 0, paid: 0, owed: 0 }) }));
    return {
      items,
      totals: {
        owed: r2(items.reduce((s, i) => s + Math.max(0, i.owed), 0)),
        credit: r2(items.reduce((s, i) => s + Math.max(0, -i.owed), 0)),
      },
    };
  }

  // ── Payments ────────────────────────────────────────────────────────────────

  listPayments(query: PaymentListQuery) {
    return this.tenant.db.supplierPayment.findMany({
      where: query.supplierId ? { supplierId: query.supplierId } : {},
      orderBy: [{ paidAt: 'desc' }, { createdAt: 'desc' }],
      take: 200,
      include: { supplier: { select: { id: true, name: true } } },
    });
  }

  /** Refused when it is more than what is owed at this moment (409 PAYMENT_TOO_HIGH). */
  async createPayment(input: CreatePaymentInput, actorUserId: string) {
    const organizationId = currentOrganizationId();
    return this.audit.track(
      { action: 'supplier.payment', entityType: 'Supplier', entityId: input.supplierId, metadata: { amount: input.amount, method: input.method } },
      () =>
        this.tenant.db.$transaction(async (tx) => {
          await lockDocument(tx, 'Supplier', input.supplierId, 'Supplier');
          const owed = (await this.balances(tx, input.supplierId)).get(input.supplierId)?.owed ?? 0;
          if (input.amount > owed) {
            const message = owed > 0 ? `Only ${owed.toLocaleString('en-US')} is owed to this supplier.` : 'Nothing is owed to this supplier.';
            throw Errors.conflict('PAYMENT_TOO_HIGH', message, { amount: message });
          }
          const paymentNumber = await nextDocumentNumber(tx, 'PAY', async (start) =>
            (await tx.supplierPayment.findFirst({ where: { paymentNumber: { startsWith: start } }, orderBy: { paymentNumber: 'desc' } }))?.paymentNumber,
          );
          return tx.supplierPayment.create({
            data: {
              organizationId, paymentNumber, supplierId: input.supplierId, amount: input.amount, method: input.method,
              reference: input.reference, note: input.note, createdById: actorUserId,
              paidAt: input.paidAt ? new Date(`${input.paidAt}T00:00:00+06:00`) : new Date(),
            },
            include: { supplier: { select: { id: true, name: true } } },
          });
        }),
    );
  }

  /** A wrong payment stays in the history, marked as void; the amount is owed again. */
  async voidPayment(id: string, reason: string, actorUserId: string) {
    return this.audit.track({ action: 'supplier.payment.void', entityType: 'SupplierPayment', entityId: id, metadata: { reason } }, () =>
      this.tenant.db.$transaction(async (tx) => {
        const payment = await tx.supplierPayment.findUnique({ where: { id } });
        if (!payment) throw Errors.notFound('Payment');
        await lockDocument(tx, 'Supplier', payment.supplierId, 'Supplier');
        const fresh = await tx.supplierPayment.findUniqueOrThrow({ where: { id } });
        if (fresh.voidedAt) throw Errors.conflict('ALREADY_VOID', 'This payment was already voided.');
        return tx.supplierPayment.update({ where: { id }, data: { voidedAt: new Date(), voidedById: actorUserId, voidReason: reason } });
      }),
    );
  }

  /** Everything that changed the account of one supplier, with the running amount owed. */
  async statement(supplierId: string): Promise<ReportInput> {
    const db = this.tenant.db;
    const supplier = await db.supplier.findUnique({ where: { id: supplierId } });
    if (!supplier) throw Errors.notFound('Supplier');
    const [receipts, payments] = await Promise.all([this.receipts(db, supplierId), db.supplierPayment.findMany({ where: { supplierId } })]);
    const lines = [
      ...receipts.map(({ grn, amounts }) => ({
        at: grn.receivedAt, type: 'Goods received', number: grn.grnNumber, details: grn.purchaseOrder.poNumber,
        goods: amounts.received.goods, tax: amounts.received.tax, charge: amounts.received.total, credit: 0,
      })),
      ...receipts.flatMap(({ grn, amounts }) =>
        amounts.returns.map((a) => {
          const r = grn.returns.find((x) => x.id === a.id)!;
          return { at: r.createdAt, type: 'Goods sent back', number: r.returnNumber, details: r.reason, goods: -a.goods, tax: -a.tax, charge: 0, credit: a.total };
        }),
      ),
      ...payments.map((p) => ({
        at: p.paidAt, type: p.voidedAt ? 'Payment (void)' : 'Payment', number: p.paymentNumber,
        details: p.voidedAt ? `Void: ${p.voidReason ?? ''}` : [p.method.replaceAll('_', ' ').toLowerCase(), p.reference].filter(Boolean).join(', '),
        goods: null, tax: null, charge: 0, credit: p.voidedAt ? 0 : Number(p.amount),
      })),
    ].sort((a, b) => a.at.getTime() - b.at.getTime() || a.number.localeCompare(b.number));
    let owed = 0;
    const rows = lines.map(({ at, ...l }) => ({ date: at.toISOString(), ...l, owed: (owed = r2(owed + l.charge - l.credit)) }));
    return {
      key: 'supplier-statement',
      title: `Supplier statement: ${supplier.name}`,
      filters: [{ label: 'Supplier', value: supplier.name }],
      notes: ['Owed = goods received - goods sent back - payments, with the tax of the purchase order. Goods and Tax show the two parts. A negative amount is a credit with the supplier. Void payments are shown but not counted.'],
      columns: [
        { key: 'date', label: 'Date', type: 'date' },
        { key: 'type', label: 'Type', type: 'text' },
        { key: 'number', label: 'Number', type: 'text' },
        { key: 'details', label: 'Details', type: 'text' },
        { key: 'goods', label: 'Goods without tax', type: 'money' },
        { key: 'tax', label: 'Tax', type: 'money' },
        { key: 'charge', label: 'Received with tax', type: 'money' },
        { key: 'credit', label: 'Paid / sent back', type: 'money' },
        { key: 'owed', label: 'Owed after', type: 'money' },
      ],
      rows,
      totals: { charge: r2(rows.reduce((s, r) => s + r.charge, 0)), credit: r2(rows.reduce((s, r) => s + r.credit, 0)), owed: r2(owed) },
    };
  }

  // ── Purchase returns ────────────────────────────────────────────────────────

  listReturns() {
    return this.tenant.db.purchaseReturn.findMany({
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: {
        supplier: { select: { id: true, name: true } },
        warehouse: { select: { id: true, name: true } },
        goodsReceiptNote: { select: { grnNumber: true } },
        items: { include: { product: { select: { id: true, sku: true, name: true, unitLabel: true } } } },
      },
    });
  }

  /** Goods receipts of one supplier that still have units in the warehouse they arrived in. */
  async returnableReceipts(supplierId: string) {
    const supplier = await this.tenant.db.supplier.findUnique({ where: { id: supplierId } });
    if (!supplier) throw Errors.notFound('Supplier');
    return this.tenant.db.goodsReceiptNote.findMany({
      where: { purchaseOrder: { supplierId }, costLayers: { some: { remainingQty: { gt: 0 } } } },
      orderBy: { receivedAt: 'desc' },
      take: 100,
      select: {
        id: true, grnNumber: true, receivedAt: true,
        warehouse: { select: { id: true, name: true } },
        purchaseOrder: { select: { poNumber: true } },
        costLayers: {
          where: { remainingQty: { gt: 0 } },
          select: {
            id: true, receivedQty: true, remainingQty: true, unitCost: true, expiresAt: true,
            batch: { select: { batchNumber: true } },
            product: { select: { id: true, sku: true, name: true, unitLabel: true, units: { select: { name: true, factor: true } } } },
          },
        },
      },
    });
  }

  /**
   * Sends goods back. In ONE transaction: the units leave AVAILABLE stock and exactly the cost
   * layer they came with, the average cost is corrected, and the amount owed becomes lower.
   */
  async createReturn(input: CreatePurchaseReturnInput, actorUserId: string) {
    const organizationId = currentOrganizationId();
    const layerIds = input.items.map((i) => i.costLayerId);
    if (new Set(layerIds).size !== layerIds.length) throw Errors.validation({ items: 'The same line is listed more than once.' });
    const grn = await this.tenant.db.goodsReceiptNote.findUnique({
      where: { id: input.goodsReceiptNoteId },
      include: { purchaseOrder: { select: { supplierId: true } }, costLayers: { select: { id: true, productId: true } } },
    });
    if (!grn) throw Errors.notFound('Goods receipt');
    const productOf = new Map(grn.costLayers.map((l) => [l.id, l.productId]));
    if (layerIds.some((id) => !productOf.has(id))) throw Errors.validation({ items: 'A line does not belong to this goods receipt.' });
    const quantities = await toBaseQuantities(
      this.tenant.db,
      input.items.map((i) => ({ productId: productOf.get(i.costLayerId)!, quantity: i.quantity, unit: i.unit })),
      'items',
    );
    const supplierId = grn.purchaseOrder.supplierId;

    return this.audit.track(
      { action: 'purchase.return', entityType: 'GoodsReceiptNote', entityId: grn.id, metadata: { reason: input.reason, lines: input.items.length } },
      () =>
        this.tenant.db.$transaction(async (tx) => {
          await lockDocument(tx, 'Supplier', supplierId, 'Supplier');
          await lockProducts(tx, [...productOf.values()]);
          const returnNumber = await nextDocumentNumber(tx, 'PRET', async (start) =>
            (await tx.purchaseReturn.findFirst({ where: { returnNumber: { startsWith: start } }, orderBy: { returnNumber: 'desc' } }))?.returnNumber,
          );
          const ret = await tx.purchaseReturn.create({
            data: { organizationId, returnNumber, supplierId, goodsReceiptNoteId: grn.id, warehouseId: grn.warehouseId, reason: input.reason, createdById: actorUserId },
          });
          for (const [i, item] of input.items.entries()) {
            const quantity = quantities[i]!;
            const productId = productOf.get(item.costLayerId)!;
            const product = await tx.product.findUniqueOrThrow({ where: { id: productId } });
            const onHand = await tx.costLayer.aggregate({ where: { productId }, _sum: { remainingQty: true } });
            const { unitCost } = await this.stock.removeFromLayer(tx, organizationId, item.costLayerId, quantity, {
              type: 'PURCHASE_RETURN', reason: 'PURCHASE_RETURN', referenceType: 'PurchaseReturn', referenceId: ret.id, note: input.reason, actorUserId,
            });
            await tx.purchaseReturnItem.create({ data: { organizationId, purchaseReturnId: ret.id, productId, costLayerId: item.costLayerId, quantity, unitCost } });
            const avgCostPerUnit = calculateWacAfterPurchaseReturn(Number(onHand._sum.remainingQty ?? 0), Number(product.avgCostPerUnit), quantity, unitCost);
            await tx.product.update({ where: { id: productId }, data: { avgCostPerUnit } });
          }
          return tx.purchaseReturn.findUniqueOrThrow({ where: { id: ret.id }, include: { items: true } });
        }),
    );
  }
}
