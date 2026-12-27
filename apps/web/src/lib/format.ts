/** Date-time for tables, in the organization's default timezone (Asia/Dhaka). */
export function formatDateTime(iso: string | null | undefined, timeZone = "Asia/Dhaka"): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone }).format(new Date(iso));
}

export function formatDate(iso: string | null | undefined, timeZone = "Asia/Dhaka"): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone }).format(new Date(iso));
}

/** ৳1,000 or ৳1,000.50: whole amounts without decimals, others always with two. */
export function formatMoney(amount: number): string {
  const digits = Number.isInteger(amount) ? 0 : 2;
  return `৳${amount.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

/** ৳1,000 */
export function formatBdt(amount: number): string {
  return `৳${amount.toLocaleString("en-US")}`;
}
