import type { RegistryResult, WorkspaceContext } from "@workspace/contracts";
import { Button, Card, StatePanel } from "@workspace/ui";
import { Link } from "react-router";
import { usePreferences } from "../../app/preferences.tsx";
import { useDashboard } from "../../app/session.ts";
import { ModuleIcon } from "../layout/module-icon.tsx";

export function Home({
  user,
  registry,
}: {
  user: WorkspaceContext["user"];
  registry: RegistryResult;
}) {
  const { t, locale } = usePreferences();
  const dashboard = useDashboard();
  const cards = registry.modules.flatMap((module) => {
    const section = dashboard.data?.sections[module.id];
    return section ? [{ module, section }] : [];
  });

  return (
    <section className="mx-auto flex max-w-4xl flex-col gap-6">
      <header>
        <h1 className="text-2xl font-semibold">{t("greeting", { name: user.displayName })}</h1>
        <p className="text-sm text-muted-foreground">{t("overview")}</p>
      </header>
      {dashboard.isPending ? (
        <StatePanel kind="loading" title={t("loading")} />
      ) : dashboard.isError ? (
        <StatePanel kind="error" title={t("unavailable")}>
          <Button variant="outline" onClick={() => void dashboard.refetch()}>
            {t("retry")}
          </Button>
        </StatePanel>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-3">
          {cards.map(({ module, section }) => (
            <li key={module.id}>
              <Card className="flex h-full flex-col gap-3">
                <h2 className="flex items-center gap-2 text-sm font-medium">
                  <ModuleIcon name={module.icon} className="size-4 text-primary" />
                  {module.label[locale]}
                </h2>
                {section.status === "ok" ? (
                  <p className="text-3xl font-semibold tabular-nums">{section.count}</p>
                ) : (
                  <p className="text-sm text-muted-foreground">{t("unavailable")}</p>
                )}
                <Link
                  to={module.route}
                  className="mt-auto text-sm font-medium text-primary underline-offset-4 hover:underline"
                >
                  {t("open", { name: module.label[locale] })}
                </Link>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
