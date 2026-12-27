import { roundMoney } from '@stocklayer/shared';

/** A goods receipt with everything that was sent back from it. */
export interface ReceiptForAccount {
  taxRatePercent: number;
  lines: { quantity: number; unitCost: number }[];
  returns: { id: string; at: Date; lines: { quantity: number; unitCost: number }[] }[];
}

export interface AccountAmount {
  /** Goods without tax. */
  goods: number;
  tax: number;
  total: number;
}

const goodsValue = (lines: { quantity: number; unitCost: number }[]) => lines.reduce((s, l) => s + l.quantity * l.unitCost, 0);

function withTax(goods: number, ratePercent: number): AccountAmount {
  const net = roundMoney(goods);
  const tax = roundMoney((net * ratePercent) / 100);
  return { goods: net, tax, total: roundMoney(net + tax) };
}

/**
 * What one goods receipt adds to the supplier account, and what each return takes off (D94, D95).
 * Tax uses the rate saved on the purchase order and the REAL cost of the goods received.
 * Each return is the difference between "all sent back so far" before and after it, so several
 * small returns of a whole receipt take off exactly what the receipt added, without a lost paisa.
 */
export function receiptAmounts(r: ReceiptForAccount): { received: AccountAmount; returns: ({ id: string } & AccountAmount)[] } {
  let sentBack = 0;
  let before = withTax(0, r.taxRatePercent);
  const returns = [...r.returns]
    .sort((a, b) => a.at.getTime() - b.at.getTime() || a.id.localeCompare(b.id))
    .map((ret) => {
      sentBack += goodsValue(ret.lines);
      const after = withTax(sentBack, r.taxRatePercent);
      const amount = {
        id: ret.id,
        goods: roundMoney(after.goods - before.goods),
        tax: roundMoney(after.tax - before.tax),
        total: roundMoney(after.total - before.total),
      };
      before = after;
      return amount;
    });
  return { received: withTax(goodsValue(r.lines), r.taxRatePercent), returns };
}
