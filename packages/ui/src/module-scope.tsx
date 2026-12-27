import { createContext, use, type ReactNode } from "react";

const ModuleIdContext = createContext<string | null>(null);
export const useModuleId = () => use(ModuleIdContext);

/**
 * Marks the DOM that belongs to one module. Each remote's utilities are wrapped in
 * `@scope ([data-module="<id>"])`, so its CSS cannot reorder rules in the Shell or another remote.
 */
export function ModuleScope({
  id,
  version,
  children,
}: {
  id: string;
  version: string;
  children: ReactNode;
}) {
  return (
    <ModuleIdContext value={id}>
      <div data-module={id} data-version={version}>
        {children}
      </div>
    </ModuleIdContext>
  );
}
