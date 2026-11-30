import { createContext } from "svelte";

export type SettingsCategory = "general" | "dictionaries" | "connections";

export const [getOpenSettings, setOpenSettings] =
  createContext<(category?: SettingsCategory) => void>();
