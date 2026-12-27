import type { Locale, Theme } from "@workspace/contracts";
import { createI18n } from "@workspace/sdk/react";
import { createContext, use, useLayoutEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { messages } from "./messages.ts";

const i18n = createI18n(messages);

interface Preferences {
  theme: Theme;
  locale: Locale;
  setTheme: (theme: Theme) => void;
  setLocale: (locale: Locale) => void;
}
const PreferencesContext = createContext<Preferences | null>(null);

function useStored<T extends string>(key: string, allowed: readonly T[], initial: T) {
  const [value, setValue] = useState<T>(
    () => allowed.find((option) => option === localStorage.getItem(key)) ?? initial,
  );
  const update = (next: T) => {
    localStorage.setItem(key, next);
    setValue(next);
  };
  return [value, update] as const;
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useStored<Theme>(
    "workspace.theme",
    ["light", "dark"],
    matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light",
  );
  const [locale, setLocale] = useStored<Locale>("workspace.locale", ["zh-TW", "en"], "zh-TW");
  useLayoutEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    document.documentElement.lang = locale === "zh-TW" ? "zh-Hant-TW" : "en";
  }, [theme, locale]);
  return (
    <PreferencesContext value={{ theme, locale, setTheme, setLocale }}>
      {children}
    </PreferencesContext>
  );
}

export function usePreferences() {
  const value = use(PreferencesContext);
  if (!value) throw new Error("PreferencesProvider is missing");
  const { t } = useTranslation(undefined, { i18n, lng: value.locale });
  return { ...value, t };
}
