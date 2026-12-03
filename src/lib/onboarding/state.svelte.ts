import { Subscriptions } from "$lib/youtube/subscriptions.svelte";
import type { Discovery } from "$lib/home/discovery.svelte";
import { platform } from "../../platform";
import { addDocument, importDocument, importVideo } from "$lib/library/commands";
import { openVideoPicker } from "$lib/video/commands";

/** Only welcome visibility is persisted here; service settings stay in Rust. */
export const welcome = $state({
  open: localStorage.getItem("sori-welcome-seen") !== "true",
});

export function finishWelcome() {
  localStorage.setItem("sori-welcome-seen", "true");
  welcome.open = false;
}

export class WelcomeModel {
  step = $state(1);
  subscriptions: Subscriptions;
  documentOpen = $state(false);
  title = $state("");
  text = $state("");
  importing = $state(false);
  importError = $state("");
  importMessage = $state("");
  async importContent(kind: "document" | "video" | "text") {
    if (this.busy || (kind === "text" && !this.text.trim())) return;
    this.importing = true;
    this.importError = this.importMessage = "";
    try {
      let reply;
      if (kind === "text") reply = await addDocument(this.title, this.text);
      else {
        const picked =
          kind === "video"
            ? await openVideoPicker()
            : await platform.invoke<string | null>("dialog:openDocument");
        if (!this.active) return;
        if (!picked.ok) {
          this.importError = picked.error;
          return;
        }
        if (!picked.data) return;
        reply = kind === "video" ? await importVideo(picked.data) : await importDocument(picked.data);
      }
      if (!this.active) return;
      if (!reply.ok) this.importError = reply.error;
      else {
        this.documentOpen = false;
        this.title = this.text = "";
        this.importMessage =
          kind === "video" ? "Video added to Library." : "Document added to Library.";
      }
    } catch (cause) {
      if (this.active) this.importError = cause instanceof Error ? cause.message : String(cause);
    } finally {
      this.importing = false;
    }
  }
  private active = true;
  constructor(discovery: Discovery) {
    this.subscriptions = new Subscriptions(discovery);
  }
  get busy() {
    return this.importing || this.subscriptions.changingSubscriptions;
  }
  dispose() {
    this.active = false;
    this.subscriptions.dispose();
  }
}
