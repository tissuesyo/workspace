import { CircleAlert, Inbox, LoaderCircle, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "./cn.ts";

const ICONS: Record<"loading" | "empty" | "error", LucideIcon> = {
  loading: LoaderCircle,
  empty: Inbox,
  error: CircleAlert,
};

export function StatePanel({
  kind,
  title,
  children,
}: {
  kind: keyof typeof ICONS;
  title: string;
  children?: ReactNode;
}) {
  const Icon = ICONS[kind];
  return (
    <div
      role={kind === "error" ? "alert" : "status"}
      className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border px-4 py-12 text-center text-sm"
    >
      <Icon
        aria-hidden
        className={cn(
          "size-6 text-muted-foreground",
          kind === "loading" && "animate-spin motion-reduce:animate-none",
          kind === "error" && "text-destructive",
        )}
      />
      <p>{title}</p>
      {children}
    </div>
  );
}
