export type DictionaryPackCatalogEntry = {
  id: string;
  name: string;
  description: string;
  version: string;
  sizeBytes: number;
  url: string;
  sha256: string;
};

/**
 * Dictionaries known to the app. The English Wiktionary pack is bundled
 * with the app (built by scripts/setup-kaikki-pack.mjs from the pinned
 * snapshot, hash asserted against this catalog) and enabled by default
 * behind the KRDict pack; its entry here provides the display name and
 * remains the manual-install download path. Future downloadable packs
 * get entries here too.
 */
export const DICTIONARY_PACK_CATALOG: DictionaryPackCatalogEntry[] = [
  {
    id: "en-wiktionary",
    name: "Wiktionary",
    description: "English definitions from Wiktionary, available offline.",
    version: "2026-10",
    sizeBytes: 7217152,
    url: "https://github.com/chengggit/sori/releases/download/v0.4.0/en-wiktionary.sqlite3",
    sha256: "d376447fa811374951e6001260a5d9c9f85264774067c540c97ee8908511cb2c",
  },
];
