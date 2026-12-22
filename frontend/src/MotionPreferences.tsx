import { MotionConfig, MotionGlobalConfig } from "framer-motion";
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from "react";

export const motionOptions = [
  ["feedback", "按钮悬停与按压"],
  ["pages", "页面与面板切换"],
  ["menus", "菜单与对话框"],
  ["particles", "背景粒子与欢迎页标题"],
  ["graph", "关系网布局与缩放"],
  ["timeline", "时间线切换与缩放"],
  ["notices", "提醒弹出与堆叠"],
] as const;

type Option = typeof motionOptions[number][0];
type Preferences = Record<Option | "all", boolean>;
const key = (option: keyof Preferences) => option === "all" ? "aethercod-transitions" : "aethercod-motion-" + option;
const system = window.matchMedia("(prefers-reduced-motion: reduce)");

function defaults() {
  const settings = { all: localStorage.getItem(key("all")) !== "off" } as Preferences;
  for (const [option] of motionOptions) settings[option] = localStorage.getItem(key(option)) !== "off";
  return settings;
}

function usePreferences() {
  const [settings, setSettings] = useState(defaults);
  const [reduced, setReduced] = useState(system.matches);
  useEffect(() => {
    const sync = () => setReduced(system.matches);
    system.addEventListener("change", sync);
    return () => system.removeEventListener("change", sync);
  }, []);
  const enabled = settings.all && !reduced;
  useLayoutEffect(() => {
    MotionGlobalConfig.skipAnimations = !enabled;
    return () => { MotionGlobalConfig.skipAnimations = false; };
  }, [enabled]);

  return useMemo(() => {
    const active = { ...settings, all: enabled };
    for (const [option] of motionOptions) active[option] = enabled && settings[option];
    const change = (option: keyof Preferences, checked: boolean) => {
      localStorage.setItem(key(option), checked ? "on" : "off");
      setSettings(previous => ({ ...previous, [option]: checked }));
    };
    return { settings, active, change, reduced };
  }, [settings, enabled, reduced]);
}

const PreferencesContext = createContext<ReturnType<typeof usePreferences> | null>(null);

export function MotionPreferencesProvider({ children }: { children: ReactNode }) {
  const preferences = usePreferences();
  return (
    <PreferencesContext.Provider value={preferences}>
      <MotionConfig reducedMotion={preferences.active.all ? "never" : "always"}>{children}</MotionConfig>
    </PreferencesContext.Provider>
  );
}

export function useMotionPreferences() {
  const preferences = useContext(PreferencesContext);
  if (!preferences) throw new Error("MotionPreferencesProvider is missing");
  return preferences;
}
