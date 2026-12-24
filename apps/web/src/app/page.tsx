import { HealthStatus } from "./health-status";

// Temporary setup page (Phase 0). Replaced by login and dashboard in Phase 2 and Phase 5.
export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-6 p-8">
      <div>
        <h1 className="text-3xl font-semibold">StockLayer</h1>
        <p className="mt-2 text-sm opacity-70">Setup check: is the API reachable and can it reach PostgreSQL?</p>
      </div>
      <HealthStatus />
    </main>
  );
}
