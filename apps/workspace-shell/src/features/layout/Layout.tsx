import type { Locale, RegistryResult, WorkspaceContext } from "@workspace/contracts";
import { Button, cn } from "@workspace/ui";
import { House, LogOut, Menu, Moon, Sun, X } from "lucide-react";
import { useState } from "react";
import { NavLink, Outlet } from "react-router";
import { usePreferences } from "../../app/preferences.tsx";
import { signOut } from "../../app/session.ts";
import { ModuleIcon } from "./module-icon.tsx";

const linkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    "flex h-10 items-center gap-3 rounded-md px-3 text-sm hover:bg-muted",
    isActive && "bg-muted font-medium text-primary",
  );

export function Layout({
  user,
  registry,
}: {
  user: WorkspaceContext["user"];
  registry: RegistryResult;
}) {
  const { t, theme, locale, setTheme, setLocale } = usePreferences();
  const [menuOpen, setMenuOpen] = useState(false);
  const [signOutState, setSignOutState] = useState<"idle" | "busy" | "failed">("idle");
  const dark = theme === "dark";

  return (
    <div className="grid min-h-dvh grid-rows-[auto_auto_1fr] md:grid-cols-[14rem_1fr] md:grid-rows-[auto_1fr]">
      <header className="flex h-14 items-center gap-2 border-b border-border bg-card px-4 md:col-span-2">
        <Button
          variant="ghost"
          size="icon"
          className="md:hidden"
          aria-expanded={menuOpen}
          aria-controls="module-navigation"
          aria-label={t(menuOpen ? "closeMenu" : "openMenu")}
          onClick={() => setMenuOpen(!menuOpen)}
        >
          {menuOpen ? <X aria-hidden /> : <Menu aria-hidden />}
        </Button>
        <span className="font-semibold">Workspace</span>
        <span className="ml-auto hidden text-sm text-muted-foreground sm:inline">
          {t("mockNotice")}
        </span>
        <select
          aria-label={t("language")}
          className="ml-auto h-10 rounded-md border border-border bg-card px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring sm:ml-2"
          value={locale}
          onChange={(event) => setLocale(event.target.value as Locale)}
        >
          <option value="zh-TW">繁體中文</option>
          <option value="en">English</option>
        </select>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t(dark ? "toLight" : "toDark")}
          onClick={() => setTheme(dark ? "light" : "dark")}
        >
          {dark ? <Sun aria-hidden /> : <Moon aria-hidden />}
        </Button>
        <span className="hidden text-sm font-medium sm:inline">{user.displayName}</span>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t("signOut")}
          disabled={signOutState === "busy"}
          onClick={() => {
            setSignOutState("busy");
            signOut().catch(() => setSignOutState("failed"));
          }}
        >
          <LogOut aria-hidden />
        </Button>
      </header>
      <nav
        id="module-navigation"
        aria-label={t("navigation")}
        className={cn(
          "flex-col gap-1 border-b border-border bg-card p-3 md:flex md:border-r md:border-b-0",
          menuOpen ? "flex" : "hidden",
        )}
        onClick={() => setMenuOpen(false)}
      >
        <NavLink to="/" end className={linkClass}>
          <House aria-hidden className="size-4" />
          {t("home")}
        </NavLink>
        {[...registry.modules, ...registry.incompatible].map((module) => (
          <NavLink key={module.id} to={module.route} className={linkClass}>
            <ModuleIcon name={module.icon} className="size-4" />
            {module.label[locale]}
          </NavLink>
        ))}
      </nav>
      <main className="min-w-0 p-4 md:p-8">
        {signOutState === "failed" && (
          <p role="alert" className="mb-4 text-sm">
            {t("signOutFailed")}
          </p>
        )}
        <Outlet />
      </main>
    </div>
  );
}
