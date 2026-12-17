import { reviewOverview, type ReviewOverview } from "$lib/library/commands";

export class ReviewOverviewModel {
  overview = $state<ReviewOverview | null>(null);
  loading = $state(true);
  refreshing = $state(false);
  error = $state("");
  private active = true;
  private generation = 0;

  dispose() {
    this.active = false;
    this.generation++;
  }

  async load(): Promise<ReviewOverview | null> {
    const generation = ++this.generation;
    this.refreshing = true;
    const reply = await reviewOverview();
    if (!this.active || generation !== this.generation) return null;
    this.loading = false;
    this.refreshing = false;
    if (!reply.ok || !reply.data) {
      this.error = reply.error || "Could not load review decks.";
      return null;
    }
    this.error = "";
    this.overview = reply.data;
    return reply.data;
  }
}
