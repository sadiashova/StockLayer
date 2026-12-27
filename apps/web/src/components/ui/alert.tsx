import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

type Tone = "info" | "success" | "warning" | "danger";

const tones: Record<Tone, string> = {
  info: "border-primary/40 bg-info-bg",
  success: "border-success/40 bg-success-bg",
  warning: "border-warning/40 bg-warning-bg",
  danger: "border-danger/40 bg-danger-bg",
};

const titleTones: Record<Tone, string> = {
  info: "text-fg",
  success: "text-success",
  warning: "text-warning",
  danger: "text-danger",
};

export function Alert({
  tone = "info",
  title,
  children,
  action,
  className,
}: {
  tone?: Tone;
  title?: string;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cn("flex flex-col gap-2 rounded-lg border p-4 sm:flex-row sm:items-start sm:justify-between", tones[tone], className)}
    >
      <div className="text-sm">
        {title && <p className={cn("font-semibold", titleTones[tone])}>{title}</p>}
        {children && <div className={cn(title && "mt-1", "text-fg")}>{children}</div>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
