"use client";

import { useState } from "react";
import { describeInUnits, toBaseQuantity } from "@stocklayer/shared";
import { SelectField } from "@/components/ui/form";
import { useApi, useDebounced } from "@/lib/use-api";

export interface PickedProduct {
  id: string;
  sku: string;
  name: string;
  unitLabel: string;
  avgCostPerUnit: string;
  units: { name: string; factor: string }[];
}

/** Below this number of products a plain list is quicker than searching. */
const SEARCH_FROM = 5;

/**
 * Product picker for forms: a list with a search box above it. The search runs on the
 * server (name, SKU, barcode), so it also works with thousands of products.
 */
export function ProductSelect({ label = "Product", value, onChange, activeOnly = true, required }: {
  label?: string;
  value: string;
  onChange: (id: string, product: PickedProduct | null) => void;
  activeOnly?: boolean;
  required?: boolean;
}) {
  const [text, setText] = useState("");
  const search = useDebounced(text.trim());
  const [picked, setPicked] = useState<PickedProduct | null>(null);
  const status = activeOnly ? "ACTIVE" : undefined;
  const all = useApi<{ items: PickedProduct[]; total: number }>("/inventory/products", { search, status, pageSize: 50 });
  // Filled from a link (e.g. "Create PO"): load that one product, it may not be on the first page.
  const preset = useApi<PickedProduct>(value && picked?.id !== value ? `/inventory/products/${value}` : null);

  const items = all.data?.items ?? [];
  const current = picked?.id === value ? picked : preset.data?.id === value ? preset.data : null;
  const options = current && !items.some((p) => p.id === current.id) ? [current, ...items] : items;
  const more = (all.data?.total ?? 0) - items.length;
  const showSearch = text !== "" || (all.data?.total ?? 0) >= SEARCH_FROM;

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <SelectField
        label={label}
        value={value}
        required={required}
        onChange={(e) => {
          const product = options.find((p) => p.id === e.target.value) ?? null;
          setPicked(product);
          onChange(e.target.value, product);
        }}
        placeholder={!all.data ? "Loading…" : items.length === 0 ? "No match" : "Select product"}
        options={options.map((p) => ({ value: p.id, label: `${p.sku} — ${p.name}` }))}
        error={all.error ?? undefined}
        hint={more > 0 ? `${more.toLocaleString("en-US")} more: type to search.` : undefined}
      />
      {showSearch && (
        <input
          type="search"
          aria-label="Filter the list by name, SKU or barcode"
          placeholder="Type to search the list"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
          className="h-8 w-full rounded-md border border-border bg-surface px-2 text-xs text-fg placeholder:text-muted"
        />
      )}
    </div>
  );
}

/** The unit of a typed quantity. Shown only when the product has bigger units (box, carton). */
export function UnitSelect({ product, value, onChange }: {
  product: Pick<PickedProduct, "unitLabel" | "units"> | null | undefined;
  value: string;
  onChange: (unit: string) => void;
}) {
  if (!product || product.units.length === 0) return null;
  return (
    <SelectField
      label="Unit"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      options={[
        { value: "", label: product.unitLabel },
        ...product.units.map((u) => ({ value: u.name, label: `${u.name} (${Number(u.factor).toLocaleString("en-US")} ${product.unitLabel})` })),
      ]}
    />
  );
}

/** The typed quantity in base units; 0 while nothing valid is typed. Prices are per base unit. */
export function baseQuantity(product: Pick<PickedProduct, "units"> | null | undefined, unit: string, quantity: string): number {
  const rule = product?.units.find((u) => u.name === unit);
  return toBaseQuantity(Number(quantity) || 0, rule ? Number(rule.factor) : 1);
}

/** "= 48 pcs" under a quantity typed in a bigger unit, so nobody has to calculate. */
export function BaseQuantity({ product, unit, quantity }: { product: Pick<PickedProduct, "unitLabel" | "units"> | null | undefined; unit: string; quantity: string }) {
  const rule = product?.units.find((u) => u.name === unit);
  const typed = Number(quantity);
  if (!product || !rule || !typed) return null;
  return (
    <p className="text-xs text-muted" aria-live="polite">
      = {toBaseQuantity(typed, Number(rule.factor)).toLocaleString("en-US")} {product.unitLabel} (stock is saved in {product.unitLabel}; prices are per {product.unitLabel})
    </p>
  );
}

/** "2 carton + 1 box", or null when the product has no bigger units or the number is below all of them. */
export function inBiggerUnits(quantity: number, product: { unitLabel: string; units?: { name: string; factor: string }[] }): string | null {
  const units = (product.units ?? []).map((u) => ({ name: u.name, factor: Number(u.factor) }));
  if (!units.some((u) => Math.abs(quantity) >= u.factor)) return null;
  return describeInUnits(quantity, product.unitLabel, units);
}
