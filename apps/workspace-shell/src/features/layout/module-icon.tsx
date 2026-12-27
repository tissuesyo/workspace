import {
  Blocks,
  CalendarDays,
  ChartColumn,
  FileText,
  Folder,
  ListChecks,
  MessageSquare,
  type LucideIcon,
} from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  calendar: CalendarDays,
  chart: ChartColumn,
  document: FileText,
  folder: Folder,
  message: MessageSquare,
  task: ListChecks,
};

export function ModuleIcon({ name, className }: { name: string; className?: string }) {
  const Icon = (Object.hasOwn(ICONS, name) ? ICONS[name] : undefined) ?? Blocks;
  return <Icon aria-hidden className={className} />;
}
