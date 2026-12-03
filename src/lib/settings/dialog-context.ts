import { createContext } from "svelte";

export type SettingsCategory = "general" | "dictionaries";

export const [getOpenSettings, setOpenSettings] =
  createContext<(category?: SettingsCategory) => void>();
