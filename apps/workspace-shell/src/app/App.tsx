import { QueryClientProvider } from "@tanstack/react-query";
import { isApiError } from "@workspace/sdk";
import { Button, StatePanel } from "@workspace/ui";
import { BrowserRouter, Route, Routes } from "react-router";
import { ModulePage } from "../features/federation/ModulePage.tsx";
import { Home } from "../features/home/Home.tsx";
import { Layout } from "../features/layout/Layout.tsx";
import { PreferencesProvider, usePreferences } from "./preferences.tsx";
import { queryClient, signIn, useMe, useRegistry } from "./session.ts";

function Workspace() {
  const { t } = usePreferences();
  const me = useMe();
  const registry = useRegistry();
  const error = me.error ?? registry.error;

  if (error) {
    const signedOut = isApiError(error) && error.status === 401;
    if (signedOut) {
      const failed = new URLSearchParams(location.search).get("signin") === "failed";
      return (
        <main className="mx-auto max-w-lg p-6 pt-24">
          <StatePanel kind="error" title={t(failed ? "signInFailed" : "signInRequired")}>
            <Button onClick={signIn}>{t("signIn")}</Button>
          </StatePanel>
        </main>
      );
    }
    return (
      <main className="mx-auto max-w-lg p-6 pt-24">
        <StatePanel kind="error" title={t("startupError")}>
          <Button
            variant="outline"
            onClick={() => {
              void me.refetch();
              void registry.refetch();
            }}
          >
            {t("retry")}
          </Button>
        </StatePanel>
      </main>
    );
  }
  if (!me.data || !registry.data) {
    return (
      <main className="mx-auto max-w-lg p-6 pt-24">
        <StatePanel kind="loading" title={t("loading")} />
      </main>
    );
  }
  return (
    <Routes>
      <Route element={<Layout user={me.data} registry={registry.data} />}>
        <Route index element={<Home user={me.data} registry={registry.data} />} />
        <Route
          path=":moduleId/*"
          element={<ModulePage user={me.data} registry={registry.data} />}
        />
      </Route>
    </Routes>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <PreferencesProvider>
        <BrowserRouter>
          <Workspace />
        </BrowserRouter>
      </PreferencesProvider>
    </QueryClientProvider>
  );
}
