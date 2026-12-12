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
 * Optional dictionaries offered for download in Settings. The built-in
 * KRDict pack is not listed here — it ships with the app. Entry hashes are
 * of the packs built by scripts/build-kaikki-pack.mjs from the pinned
 * snapshots; the release workflow verifies its built pack against this
 * catalog before publishing.
 */
export const DICTIONARY_PACK_CATALOG: DictionaryPackCatalogEntry[] = [
  {
    id: "en-wiktionary",
    name: "English Wiktionary",
    description: "English definitions from Wiktionary, available offline.",
    version: "2026-10",
    sizeBytes: 7217152,
    url: "https://github.com/chengggit/sori/releases/download/v0.4.0/en-wiktionary.sqlite3",
    sha256: "d376447fa811374951e6001260a5d9c9f85264774067c540c97ee8908511cb2c",
  },
];
