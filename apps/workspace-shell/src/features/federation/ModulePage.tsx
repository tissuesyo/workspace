import type { ModuleEntry, RegistryResult, WorkspaceContext } from "@workspace/contracts";
import { Button, StatePanel } from "@workspace/ui";
import { lazy, Suspense, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { usePreferences } from "../../app/preferences.tsx";
import { api } from "../../app/session.ts";
import { loadModule } from "./load-module.ts";
import { RemoteBoundary } from "./RemoteBoundary.tsx";

type User = WorkspaceContext["user"];

function RemoteModule({ entry, user }: { entry: ModuleEntry; user: User }) {
  const { t, locale, theme } = usePreferences();
  const navigate = useNavigate();
  const name = entry.label[locale];
  const [Remote, setRemote] = useState(() => lazy(() => loadModule(entry)));
  const [attempt, setAttempt] = useState(0);
  const retry = () => {
    setRemote(() => lazy(() => loadModule(entry)));
    setAttempt(attempt + 1);
  };

  return (
    <RemoteBoundary
      key={attempt}
      moduleId={entry.id}
      version={entry.version}
      fallback={
        <StatePanel kind="error" title={t("moduleUnavailable", { name })}>
          <Button variant="outline" onClick={retry}>
            {t("retry")}
          </Button>
        </StatePanel>
      }
    >
      <Suspense fallback={<StatePanel kind="loading" title={t("loadingModule", { name })} />}>
        <Remote
          basePath={entry.route}
          workspace={{ api, user, locale, theme, navigate: (path) => void navigate(path) }}
        />
      </Suspense>
    </RemoteBoundary>
  );
}

export function ModulePage({ user, registry }: { user: User; registry: RegistryResult }) {
  const { t, locale } = usePreferences();
  const { moduleId } = useParams();
  const entry = registry.modules.find((module) => module.id === moduleId);
  if (entry) return <RemoteModule key={entry.id} entry={entry} user={user} />;

  const incompatible = registry.incompatible.find((module) => module.id === moduleId);
  return (
    <StatePanel
      kind="error"
      title={
        incompatible ? t("moduleIncompatible", { name: incompatible.label[locale] }) : t("noAccess")
      }
    >
      <Button variant="outline" asChild>
        <Link to="/">{t("backHome")}</Link>
      </Button>
    </StatePanel>
  );
}
