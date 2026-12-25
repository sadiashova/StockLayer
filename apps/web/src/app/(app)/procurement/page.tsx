import { ModulePlaceholder } from "@/components/module-placeholder";

export default function ProcurementPage() {
  return (
    <ModulePlaceholder
      title="Procurement & finance"
      owner="Member 3"
      items={["suppliers", "purchase orders", "goods receiving", "FIFO / weighted average cost", "reorder suggestions", "profit reports"]}
    />
  );
}
