import { ModulePlaceholder } from "@/components/module-placeholder";

export default function InventoryPage() {
  return (
    <ModulePlaceholder
      title="Inventory"
      owner="Member 2"
      items={["products", "warehouses", "stock levels", "transfers", "sales orders", "returns"]}
    />
  );
}
