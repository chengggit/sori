import {
  exportVocabulary,
  importVocabulary,
  loadLibraryState,
  openVocabularyBackup,
  reviewSettings,
  saveReviewSettings,
  type ReviewSettings,
} from "$lib/library/commands";
import { vocabularyExport, type VocabularyExportFormat } from "$lib/vocabulary/export";

const LIMIT = 999;

export class ReviewSettingsModel {
  limits = $state<ReviewSettings>({ newCardsPerDay: 10, sessionLimit: 0 });
  limitsLoading = $state(true);
  limitsSaving = $state(false);
  limitsReady = $state(false);
  limitsError = $state("");
  limitsMessage = $state("");
  savedWords = $state(0);
  backupBusy = $state(false);
  backupMessage = $state("");
  backupError = $state("");
  private active = true;

  dispose() {
    this.active = false;
  }

  async loadLimits() {
    this.limitsLoading = true;
    this.limitsError = "";
    try {
      const reply = await reviewSettings();
      if (!this.active) return;
      if (!reply.ok || !reply.data) {
        this.limitsReady = false;
        this.limitsError = reply.error || "Could not read review limits.";
        return;
      }
      this.limits = reply.data;
      this.limitsReady = true;
    } catch (error) {
      if (!this.active) return;
      this.limitsReady = false;
      this.limitsError = error instanceof Error ? error.message : String(error);
    } finally {
      if (this.active) this.limitsLoading = false;
    }
  }

  async saveLimits(next: ReviewSettings) {
    if (this.limitsSaving) return false;
    if (
      !Number.isInteger(next.newCardsPerDay) ||
      next.newCardsPerDay < 0 ||
      next.newCardsPerDay > LIMIT
    ) {
      this.limitsError = "Enter a new-card limit between 0 and 999.";
      return false;
    }
    if (!Number.isInteger(next.sessionLimit) || next.sessionLimit < 0 || next.sessionLimit > LIMIT) {
      this.limitsError = "Enter a session limit between 0 and 999.";
      return false;
    }
    this.limitsSaving = true;
    this.limitsError = "";
    this.limitsMessage = "";
    try {
      const reply = await saveReviewSettings(next);
      if (!this.active) return false;
      if (!reply.ok || !reply.data) {
        this.limitsError = reply.error || "Could not save review limits.";
        return false;
      }
      this.limits = reply.data;
      this.limitsReady = true;
      this.limitsMessage = "Review limits saved.";
      return true;
    } catch (error) {
      if (this.active) {
        this.limitsError = error instanceof Error ? error.message : String(error);
      }
      return false;
    } finally {
      if (this.active) this.limitsSaving = false;
    }
  }

  async loadVocabularyCount() {
    try {
      const reply = await loadLibraryState();
      if (this.active && reply.ok && reply.data) {
        this.savedWords = reply.data.vocabulary?.length ?? 0;
      }
    } catch {
      // The export action surfaces load failures when it needs the vocabulary.
    }
  }

  async export(format: VocabularyExportFormat) {
    if (this.backupBusy) return false;
    this.backupBusy = true;
    this.backupMessage = "";
    this.backupError = "";
    try {
      const state = await loadLibraryState();
      if (!this.active) return false;
      if (!state.ok || !state.data) {
        this.backupError = state.error || "Could not load saved words.";
        return false;
      }
      const entries = state.data.vocabulary ?? [];
      this.savedWords = entries.length;
      if (!entries.length) {
        this.backupError = "There are no saved words to export.";
        return false;
      }
      const reply = await exportVocabulary(format, vocabularyExport(entries, format));
      if (!this.active) return false;
      if (!reply.ok) {
        this.backupError = reply.error || "Could not export vocabulary.";
        return false;
      }
      if (reply.data) {
        this.backupMessage = `Exported ${entries.length} ${entries.length === 1 ? "word" : "words"} as ${format === "json" ? "JSON" : "CSV"}.`;
        return true;
      }
      return false;
    } catch (error) {
      if (this.active) {
        this.backupError = error instanceof Error ? error.message : String(error);
      }
      return false;
    } finally {
      if (this.active) this.backupBusy = false;
    }
  }

  async importBackup() {
    if (this.backupBusy) return false;
    this.backupMessage = "";
    this.backupError = "";
    try {
      const picked = await openVocabularyBackup();
      if (!this.active) return false;
      if (!picked.ok) {
        this.backupError = picked.error || "Could not open vocabulary backup.";
        return false;
      }
      if (!picked.data) return false;
      const path = picked.data;
      this.backupBusy = true;
      const reply = await importVocabulary(path);
      if (!this.active) return false;
      if (!reply.ok || !reply.data) {
        this.backupError = reply.error || "Could not import vocabulary.";
        return false;
      }
      const { imported, skipped } = reply.data;
      const words = (count: number) => `${count} ${count === 1 ? "word" : "words"}`;
      this.backupMessage =
        imported === 0 && skipped > 0
          ? `No new words imported; skipped ${words(skipped)} already saved.`
          : `Imported ${words(imported)}.${skipped ? ` Skipped ${words(skipped)} already saved.` : ""}`;
      await this.loadVocabularyCount();
      return true;
    } catch (error) {
      if (this.active) {
        this.backupError = error instanceof Error ? error.message : String(error);
      }
      return false;
    } finally {
      if (this.active) this.backupBusy = false;
    }
  }
}
