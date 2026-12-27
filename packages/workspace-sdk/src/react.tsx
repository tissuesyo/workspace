import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Locale, RemoteAppProps, WorkspaceContext } from "@workspace/contracts";
import { ModuleScope } from "@workspace/ui";
import { createInstance, type i18n } from "i18next";
import { createContext, use, type ComponentType } from "react";
import { useTranslation } from "react-i18next";
import { isApiError } from "./index.ts";

type Messages = Record<string, string>;

export function createI18n(resources: Record<Locale, Messages>): i18n {
  const instance = createInstance();
  void instance.init({
    lng: "zh-TW",
    fallbackLng: "en",
    initAsync: false,
    interpolation: { escapeValue: false },
    resources: { "zh-TW": { translation: resources["zh-TW"] }, en: { translation: resources.en } },
  });
  return instance;
}

interface RemoteValue {
  workspace: WorkspaceContext;
  basePath: string;
  i18n: i18n;
}
const RemoteContext = createContext<RemoteValue | null>(null);

export function useRemote() {
  const value = use(RemoteContext);
  if (!value) throw new Error("useRemote must be used inside a component from defineRemoteApp");
  const { t } = useTranslation(undefined, { i18n: value.i18n, lng: value.workspace.locale });
  return { ...value.workspace, basePath: value.basePath, t };
}

/**
 * Builds a remote's exposed component. Context, query cache and translations belong to this bundle;
 * the Shell passes everything shared through props.
 */
export function defineRemoteApp(options: {
  id: string;
  version: string;
  messages: Record<Locale, Messages>;
  View: ComponentType;
}): ComponentType<RemoteAppProps> {
  const { id, version, messages, View } = options;
  const i18n = createI18n(messages);
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: (count, error) => count < 1 && !(isApiError(error) && error.status < 500),
        staleTime: 10_000,
      },
    },
  });
  return function RemoteApp({ workspace, basePath }: RemoteAppProps) {
    return (
      <RemoteContext value={{ workspace, basePath, i18n }}>
        <QueryClientProvider client={queryClient}>
          <ModuleScope id={id} version={version}>
            <View />
          </ModuleScope>
        </QueryClientProvider>
      </RemoteContext>
    );
  };
}
