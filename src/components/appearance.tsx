"use client";

import { ThemeProvider, useTheme } from "next-themes";
import { Toaster } from "sonner";
import { useId, useSyncExternalStore } from "react";

const subscribe = () => () => {};

export function AppearanceControl() {
  const { theme, setTheme } = useTheme();
  const group = useId();
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  return <fieldset className="appearance"><legend className="sr-only">Appearance</legend>
    {(["system", "light", "dark"] as const).map(mode => <label key={mode} title={mode[0].toUpperCase() + mode.slice(1) + " appearance"}>
      <input type="radio" name={group} value={mode} checked={mounted && theme === mode} onChange={() => setTheme(mode)} />
      <span>{mode[0].toUpperCase() + mode.slice(1)}</span>
    </label>)}
  </fieldset>;
}

function Notifications() {
  const { resolvedTheme } = useTheme();
  return <Toaster theme={resolvedTheme === "dark" ? "dark" : "light"} richColors closeButton position="top-center" duration={7000} />;
}

export function AppearanceProvider({ children }: { children: React.ReactNode }) {
  return <ThemeProvider attribute="data-theme" storageKey="kairos-appearance" defaultTheme="system" enableSystem>
    <Notifications />{children}
  </ThemeProvider>;
}
