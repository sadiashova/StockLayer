import type { ReactNode } from "react";
import { Badge } from "@/components/ui/card";
import { cn } from "@/lib/cn";

/**
 * Frame for every dashboard widget. Widgets that still show SAMPLE data are
 * clearly labelled, so nobody mistakes them for real numbers in the demo.
 */
export function WidgetFrame({
  title,
  owner,
  sample,
  asOfNow = false,
  children,
  className,
}: {
  title: string;
  owner: string;
  sample: boolean;
  /** The numbers do not follow the date filter. */
  asOfNow?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      aria-label={sample ? `${title} (sample data)` : title}
      className={cn(
        "flex flex-col rounded-xl border bg-surface p-5 shadow-sm",
        sample ? "border-dashed border-warning/60" : "border-border",
        className,
      )}
    >
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <h2 className="text-base font-semibold">{title}</h2>
        {sample ? <Badge tone="warning">Sample data</Badge> : asOfNow ? <Badge>As of now</Badge> : null}
      </div>
      <div className="flex-1">{children}</div>
      {sample && (
        <p className="mt-3 text-xs text-muted">
          Placeholder for {owner}&apos;s module. These numbers are not real and will be replaced by live data.
        </p>
      )}
    </section>
  );
}
