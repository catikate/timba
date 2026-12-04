// A per-connection message limit (docs/architecture.md "Safety and privacy", adr/0016-chat.md).
const WINDOW_MS = 5 * 1000;
const REFUSAL_WINDOW_MS = 60 * 1000;
const ABUSE_REFUSALS = 20;

export class RateLimit {
  private readonly limit: number;
  private accepted: number[] = [];
  private refused: number[] = [];

  constructor(limit: number) {
    this.limit = limit;
  }

  // "abuse" means the connection kept sending after being refused many times.
  take(now: number): "ok" | "refused" | "abuse" {
    this.accepted = this.accepted.filter((at) => now - at < WINDOW_MS);
    if (this.accepted.length < this.limit) {
      this.accepted.push(now);
      return "ok";
    }
    this.refused = this.refused.filter((at) => now - at < REFUSAL_WINDOW_MS);
    this.refused.push(now);
    return this.refused.length >= ABUSE_REFUSALS ? "abuse" : "refused";
  }
}
