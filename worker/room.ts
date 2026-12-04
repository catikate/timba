// One Durable Object per room (docs/architecture.md, "Room lifecycle" and "Storage").
import { DurableObject } from "cloudflare:workers";
import { type Game, type RoomSummary, roomSummary } from "../shared/protocol.ts";

const CAPACITY = 12;

export class Room extends DurableObject<Env> {
  // Returns false if the code is taken. Tables are created here and nowhere else.
  init(game: Game, hostKeyHash: string): boolean {
    if (this.exists()) return false;
    const { sql } = this.ctx.storage;
    sql.exec("CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
    const meta = { game, phase: "waiting", locked: "0", hostKeyHash };
    for (const [key, value] of Object.entries(meta)) {
      sql.exec("INSERT INTO meta (key, value) VALUES (?, ?)", key, value);
    }
    return true;
  }

  // Read only: looking up an unknown code must write nothing.
  summary(): RoomSummary | null {
    if (!this.exists()) return null;
    const rows = this.ctx.storage.sql.exec<{ key: string; value: string }>("SELECT key, value FROM meta").toArray();
    const meta = new Map(rows.map((row) => [row.key, row.value]));
    // Nobody can join yet; the join task replaces the player count.
    return roomSummary.parse({
      game: meta.get("game"),
      phase: meta.get("phase"),
      players: 0,
      max: CAPACITY,
      locked: meta.get("locked") === "1",
    });
  }

  private exists(): boolean {
    return (
      this.ctx.storage.sql.exec("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'meta'").toArray().length >
      0
    );
  }
}
