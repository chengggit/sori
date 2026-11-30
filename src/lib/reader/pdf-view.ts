import { writable } from "svelte/store";

/** True while a PDF is mounted, so app-wide zoom keys yield to PDF zoom. */
export const pdfViewActive = writable(false);
