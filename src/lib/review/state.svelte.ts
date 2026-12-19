import {
  reviewGrade,
  reviewSession,
  reviewSummary,
  reviewUndo,
  type ReviewGrade,
  type ReviewSummary,
} from "$lib/library/commands";
import { buildCards, type ReviewCard } from "./cards";
import type { ReviewIntervals } from "./intervals";

export class ReviewModel {
  summary = $state<ReviewSummary | null>(null);
  cards = $state<ReviewCard[]>([]);
  intervals = $state<Record<number, ReviewIntervals>>({});
  index = $state(0);
  revealed = $state(false);
  loading = $state(true);
  grading = $state(false);
  error = $state("");
  gradeError = $state("");
  lastGrade = $state<{ entryId: number; requeued: boolean } | null>(null);
  gradedCount = $state(0);
  sessionDue = $state(0);
  sessionNew = $state(0);
  private active = true;
  get current(): ReviewCard | null {
    return this.cards[this.index] ?? null;
  }
  get remaining() {
    return this.cards.length - this.index;
  }
  get done() {
    return this.cards.length > 0 && this.index >= this.cards.length;
  }
  get canUndo() {
    return this.lastGrade !== null && !this.grading;
  }
  dispose() {
    this.active = false;
  }
  async loadSummary() {
    const reply = await reviewSummary();
    if (!this.active) return;
    if (reply.ok && reply.data) this.summary = reply.data;
  }
  async loadSession(deck: string | null = null) {
    this.loading = true;
    this.error = "";
    const reply = await reviewSession(deck);
    if (!this.active) return;
    if (!reply.ok) {
      this.loading = false;
      this.error = reply.error || "Could not load review cards.";
      return;
    }
    const entries = reply.data ?? [];
    this.cards = buildCards(entries);
    this.sessionNew = entries.filter((entry) => entry.isNew).length;
    this.sessionDue = entries.length - this.sessionNew;
    const intervals: Record<number, ReviewIntervals> = {};
    for (const entry of entries) {
      if (entry.intervals) intervals[entry.id] = entry.intervals;
    }
    this.intervals = intervals;
    this.index = 0;
    this.revealed = false;
    this.lastGrade = null;
    this.gradedCount = 0;
    this.gradeError = "";
    await this.loadSummary();
    this.loading = false;
  }
  reveal() {
    if (this.current && !this.revealed) this.revealed = true;
  }
  async grade(grade: ReviewGrade) {
    const current = this.current;
    if (!current || this.grading || !this.revealed) return false;
    this.grading = true;
    this.gradeError = "";
    const reply = await reviewGrade(current.entry.id, grade);
    if (!this.active) return false;
    this.grading = false;
    if (!reply.ok) {
      this.gradeError = reply.error || "Could not save grade.";
      return false;
    }
    this.gradedCount++;
    if (grade === "again") this.cards.push(current);
    this.lastGrade = { entryId: current.entry.id, requeued: grade === "again" };
    this.index++;
    this.revealed = false;
    void this.loadSummary();
    return true;
  }
  async undo() {
    if (!this.canUndo || !this.lastGrade) return false;
    const target = this.lastGrade;
    this.grading = true;
    this.gradeError = "";
    const reply = await reviewUndo();
    if (!this.active) return false;
    this.grading = false;
    if (!reply.ok) {
      this.gradeError = reply.error || "Could not undo grade.";
      return false;
    }
    if (reply.data !== target.entryId) {
      this.lastGrade = null;
      return false;
    }
    if (target.requeued) {
      const at = this.cards.length - 1;
      if (at >= this.index && this.cards[at]?.entry.id === target.entryId) {
        this.cards.splice(at, 1);
      }
    }
    this.index--;
    this.gradedCount = Math.max(0, this.gradedCount - 1);
    this.revealed = false;
    this.lastGrade = null;
    void this.loadSummary();
    return true;
  }
}
