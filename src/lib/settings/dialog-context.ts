import { createContext } from "svelte";

export type SettingsCategory = "general" | "dictionaries";

export const [, setOpenSettings] = createContext<(category?: SettingsCategory) => void>();
