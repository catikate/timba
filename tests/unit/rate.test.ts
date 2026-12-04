// Message limits (docs/architecture.md "Safety and privacy", adr/0016-chat.md). Time is passed in.
import { describe, expect, it } from "vitest";
import { RateLimit } from "../../worker/rate.ts";

const take = (limit: RateLimit, times: number, now: number) => Array.from({ length: times }, () => limit.take(now));

describe("RateLimit", () => {
  it("allows the limit within 5 s and refuses the next", () => {
    expect(take(new RateLimit(5), 6, 1000)).toEqual(["ok", "ok", "ok", "ok", "ok", "refused"]);
  });

  it("allows again 5 s after an accepted message, counting each one separately", () => {
    const limit = new RateLimit(2);
    limit.take(0);
    limit.take(3000);

    expect(limit.take(4999)).toBe("refused");
    expect(limit.take(5000)).toBe("ok");
    expect(limit.take(5001)).toBe("refused");
    expect(limit.take(8000)).toBe("ok");
  });

  it("calls the 20th refusal within a minute abuse", () => {
    const limit = new RateLimit(1);
    limit.take(0);

    expect(take(limit, 19, 1)).not.toContain("abuse");
    expect(limit.take(2)).toBe("abuse");
  });

  it("forgets refusals older than a minute", () => {
    const limit = new RateLimit(1);
    take(limit, 20, 0); // one accepted, 19 refused
    limit.take(60_000);

    expect(limit.take(60_000)).toBe("refused");
  });
});
